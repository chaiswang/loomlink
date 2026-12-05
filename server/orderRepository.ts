import { createHash, randomBytes, randomUUID } from "node:crypto";
import {
  and,
  asc,
  count,
  desc,
  eq,
  inArray,
  isNull,
  like,
  or,
  sql,
} from "drizzle-orm";
import {
  orderEvents,
  orderItems,
  orders,
  products,
  users,
  type Order,
  type OrderEventRow,
  type OrderItem,
} from "../drizzle/schema";
import {
  fulfillmentStates,
  nextFulfillmentState,
  type AdminOrder,
  type AccountRole,
  type CreateOrderInput,
  type OrderEvent,
  type OrderItemSnapshot,
  type OrderSales,
  type PaymentSlip,
  type PaymentReport,
  type PaymentState,
  type PublicOrder,
  type ReportPaymentInput,
  type StaffAccount,
} from "../shared/orders";
import { getDb, retryRead } from "./db";
import { OrderApiError, parseCreateOrder } from "./orderValidation";
import {
  assertLocalPermissionInTransaction,
  LocalAdminError,
} from "./localAdminRepository";
import { isLocalAdminMode } from "./_core/localAdminAuth";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];

function asIso(value: Date | string) {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}

function safeLak(value: unknown): number {
  const number = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new OrderApiError(503, "DATABASE_VALUE_OUT_OF_RANGE");
  }
  return number;
}

function safeNullableLak(value: number | null) {
  return value === null ? null : safeLak(value);
}

function toPublicEvent(event: OrderEventRow) {
  if (
    event.kind !== "created" &&
    event.kind !== "payment" &&
    event.kind !== "fulfillment"
  )
    return null;
  return {
    kind: event.kind,
    fromState: event.fromState,
    toState: event.toState,
    createdAt: asIso(event.createdAt),
  } as const;
}

function toItemSnapshots(items: OrderItem[]): OrderItemSnapshot[] {
  return items.map(item => ({
    productId: item.productId,
    names: {
      lo: item.names.lo,
      th: item.names.th,
      en: item.names.en,
      vi: item.names.vi,
    },
    quantity: item.quantity,
    unitPriceLak: safeLak(item.unitPriceLak),
    lineTotalLak: safeLak(item.lineTotalLak),
  }));
}

function toPublicOrder(
  order: Order,
  events: OrderEventRow[],
  items: OrderItem[] = []
): PublicOrder {
  return {
    reference: order.reference,
    paymentState: order.paymentState,
    fulfillmentState: order.fulfillmentState,
    subtotalLak: safeLak(order.subtotalLak),
    shippingLak: safeNullableLak(order.shippingLak),
    itemCount: order.itemCount,
    createdAt: asIso(order.createdAt),
    updatedAt: asIso(order.updatedAt),
    ...(items.length ? { items: toItemSnapshots(items) } : {}),
    events: events
      .map(toPublicEvent)
      .filter((event): event is NonNullable<typeof event> => event !== null),
  };
}

function toAdminEvent(event: OrderEventRow): OrderEvent {
  return {
    id: String(event.id),
    kind: event.kind,
    fromState: event.fromState,
    toState: event.toState,
    actorOpenId: event.actorOpenId,
    actorRole: event.actorRole,
    note: event.note,
    createdAt: asIso(event.createdAt),
  };
}

function toAdminOrder(
  order: Order,
  items: OrderItem[],
  events: OrderEventRow[]
): AdminOrder {
  const report = order.paymentReport as PaymentReport | null;
  const snapshots = toItemSnapshots(items);
  return {
    ...toPublicOrder(order, events),
    id: order.id,
    language: order.language,
    customerName: order.customerName,
    contact: order.contact,
    deliveryAddress: order.deliveryAddress,
    customerNote: order.customerNote,
    paymentReport: report ? { ...report } : null,
    items: snapshots,
    events: events.map(toAdminEvent),
  };
}

function canonicalHash(input: CreateOrderInput) {
  const canonical = {
    idempotencyKey: input.idempotencyKey.toLowerCase(),
    language: input.language,
    customerName: input.customerName.trim(),
    contact: input.contact.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    customerNote: (input.customerNote ?? "").trim(),
    items: [...input.items]
      .map(item => ({
        productId: item.productId.toLowerCase(),
        quantity: item.quantity,
      }))
      .sort((a, b) => a.productId.localeCompare(b.productId)),
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

function duplicateKey(error: unknown) {
  // Drizzle wraps mysql2 errors in DrizzleQueryError.cause. Inspect only a
  // bounded cause chain, never log the query or its customer-bearing params.
  let current = error;
  for (
    let depth = 0;
    depth < 5 && current && typeof current === "object";
    depth++
  ) {
    const detail = current as { code?: unknown; cause?: unknown };
    if (detail.code === "ER_DUP_ENTRY") return true;
    current = detail.cause;
  }
  return false;
}

async function requireActor(
  tx: Transaction,
  openId: string,
  roles: AccountRole[]
) {
  try {
    await assertLocalPermissionInTransaction(tx, openId, "orders.manage");
  } catch (error) {
    if (error instanceof LocalAdminError)
      throw new OrderApiError(error.status, error.code);
    throw error;
  }
  const [actor] = await tx
    .select({ id: users.id, openId: users.openId, role: users.role })
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1)
    .for("update");
  if (!actor || !roles.includes(actor.role)) {
    throw new OrderApiError(
      403,
      roles.includes("admin") && roles.length === 1
        ? "ADMIN_REQUIRED"
        : "STAFF_REQUIRED"
    );
  }
  return actor;
}

async function selectOrderForUpdate(tx: Transaction, id: string) {
  const [order] = await tx
    .select()
    .from(orders)
    .where(eq(orders.id, id))
    .limit(1)
    .for("update");
  if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
  return order;
}

async function adminOrder(
  tx: Pick<Transaction, "select">,
  order: Order
): Promise<AdminOrder> {
  const [items, events] = await Promise.all([
    tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.productId)),
    tx
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, order.id))
      .orderBy(asc(orderEvents.id)),
  ]);
  return toAdminOrder(order, items, events);
}

async function publicOrder(
  tx: Pick<Transaction, "select">,
  order: Order
): Promise<PublicOrder> {
  const [events, items] = await Promise.all([
    tx
      .select()
      .from(orderEvents)
      .where(eq(orderEvents.orderId, order.id))
      .orderBy(asc(orderEvents.id)),
    tx
      .select()
      .from(orderItems)
      .where(eq(orderItems.orderId, order.id))
      .orderBy(asc(orderItems.productId)),
  ]);
  return toPublicOrder(order, events, items);
}

function ensurePaymentReportableState(order: Order) {
  if (order.paymentState === "verified")
    throw new OrderApiError(409, "PAYMENT_ALREADY_VERIFIED");
  if (order.paymentState === "reported")
    throw new OrderApiError(409, "PAYMENT_ALREADY_REPORTED");
  if (order.paymentState !== "unpaid" && order.paymentState !== "rejected")
    throw new OrderApiError(409, "INVALID_PAYMENT_TRANSITION");
}

export function createOrderRepository(
  databaseProvider: () => Promise<Db | null> = getDb
) {
  async function database() {
    const db = await databaseProvider();
    if (!db) throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    return db;
  }

  async function createOrder(rawInput: CreateOrderInput) {
    const input = parseCreateOrder(rawInput);
    const requestHash = canonicalHash(input);
    const db = await database();
    try {
      const result = await db.transaction(async tx => {
        const [existing] = await tx
          .select()
          .from(orders)
          .where(eq(orders.idempotencyKey, input.idempotencyKey))
          .limit(1);
        if (existing) {
          if (existing.requestHash !== requestHash)
            throw new OrderApiError(409, "IDEMPOTENCY_KEY_REUSED");
          return { order: await publicOrder(tx, existing), created: false };
        }

        const productIds = input.items.map(item => item.productId);
        const published = await tx
          .select()
          .from(products)
          .where(
            and(
              eq(products.published, true),
              isNull(products.deletedAt),
              inArray(products.id, productIds)
            )
          )
          .for("update");
        const byId = new Map(published.map(product => [product.id, product]));
        if (byId.size !== productIds.length)
          throw new OrderApiError(400, "PRODUCT_UNAVAILABLE");

        let subtotalLak = 0;
        let itemCount = 0;
        const snapshots = input.items.map(item => {
          const product = byId.get(item.productId);
          if (!product) throw new OrderApiError(400, "PRODUCT_UNAVAILABLE");
          const tierIndex =
            item.quantity >= 10
              ? 3
              : item.quantity >= 5
                ? 2
                : item.quantity >= 3
                  ? 1
                  : 0;
          const unitPriceLak = product.prices[tierIndex];
          const lineTotalLak = unitPriceLak * item.quantity;
          subtotalLak += lineTotalLak;
          itemCount += item.quantity;
          if (
            !Number.isSafeInteger(lineTotalLak) ||
            !Number.isSafeInteger(subtotalLak)
          ) {
            throw new OrderApiError(400, "ORDER_TOTAL_OUT_OF_RANGE");
          }
          return {
            id: randomUUID(),
            productId: product.id,
            names: JSON.parse(
              JSON.stringify(product.names)
            ) as typeof product.names,
            quantity: item.quantity,
            unitPriceLak,
            lineTotalLak,
          };
        });
        const now = new Date();
        const id = randomUUID();
        const reference = `LL-${randomBytes(16).toString("hex").toUpperCase()}`;
        const row: typeof orders.$inferInsert = {
          id,
          reference,
          idempotencyKey: input.idempotencyKey,
          requestHash,
          language: input.language,
          customerName: input.customerName,
          contact: input.contact,
          deliveryAddress: input.deliveryAddress,
          customerNote: input.customerNote ?? "",
          itemCount,
          subtotalLak,
          shippingLak: null,
          paymentState: "unpaid",
          fulfillmentState: "pending",
          paymentReport: null,
          createdAt: now,
          updatedAt: now,
        };
        await tx.insert(orders).values(row);
        await tx
          .insert(orderItems)
          .values(snapshots.map(item => ({ ...item, orderId: id })));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "created",
          fromState: null,
          toState: "unpaid",
          actorOpenId: null,
          actorRole: "customer",
          note: null,
          createdAt: now,
        });
        const createdOrder = {
          ...row,
          createdAt: now,
          updatedAt: now,
        } as Order;
        return { order: await publicOrder(tx, createdOrder), created: true };
      });
      return result;
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      if (duplicateKey(error)) {
        // Unique idempotency constraints serialize concurrent submissions. Only
        // read after duplicate failure; never retry the uncertain write.
        try {
          const [existing] = await retryRead(() =>
            db
              .select()
              .from(orders)
              .where(eq(orders.idempotencyKey, input.idempotencyKey))
              .limit(1)
          );
          if (existing) {
            if (existing.requestHash !== requestHash)
              throw new OrderApiError(409, "IDEMPOTENCY_KEY_REUSED");
            return { order: await publicOrder(db, existing), created: false };
          }
        } catch (lookupError) {
          if (lookupError instanceof OrderApiError) throw lookupError;
        }
      }
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function getPublicOrder(reference: string) {
    try {
      const db = await database();
      const [order] = await retryRead(() =>
        db.select().from(orders).where(eq(orders.reference, reference)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      return await publicOrder(db, order);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function assertPaymentReportableByReference(reference: string) {
    try {
      const db = await database();
      const [order] = await retryRead(() =>
        db.select().from(orders).where(eq(orders.reference, reference)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      ensurePaymentReportableState(order);
      return order.id;
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function reportPayment(
    reference: string,
    report: Omit<ReportPaymentInput, "slip">,
    slip?: PaymentSlip
  ) {
    const bankReference = report.reference?.trim() ?? "";
    if (!bankReference && !slip)
      throw new OrderApiError(400, "PAYMENT_REFERENCE_OR_SLIP_REQUIRED");
    const db = await database();
    try {
      return await db
        .transaction(async tx => {
          const [order] = await tx
            .select()
            .from(orders)
            .where(eq(orders.reference, reference))
            .limit(1)
            .for("update");
          if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
          ensurePaymentReportableState(order);
          const now = new Date();
          const paymentReport: PaymentReport = {
            ...report,
            reference: bankReference,
            note: report.note ?? "",
            reportedAt: now.toISOString(),
            ...(slip ? { slip } : {}),
          };
          await tx
            .update(orders)
            .set({ paymentState: "reported", paymentReport, updatedAt: now })
            .where(eq(orders.id, order.id));
          await tx.insert(orderEvents).values({
            orderId: order.id,
            kind: "payment",
            fromState: order.paymentState,
            toState: "reported",
            actorOpenId: null,
            actorRole: "customer",
            // Report history is deliberately private and remains available after re-reporting.
            note: JSON.stringify({
              report: {
                amountLak: paymentReport.amountLak,
                transferredAt: paymentReport.transferredAt,
                reference: paymentReport.reference,
                note: paymentReport.note,
                reportedAt: paymentReport.reportedAt,
              },
            }),
            createdAt: now,
          });
          return {
            ...order,
            paymentState: "reported" as const,
            paymentReport,
            updatedAt: now,
          };
        })
        .then(async updated => ({
          order: await publicOrder(db, updated),
          created: false,
        }));
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function getPaymentSlipMetadata(
    id: string
  ): Promise<{ orderId: string; slip: PaymentSlip }> {
    try {
      const db = await database();
      const [order] = await retryRead(() =>
        db.select().from(orders).where(eq(orders.id, id)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      const report = order.paymentReport as PaymentReport | null;
      if (!report?.slip) throw new OrderApiError(404, "PAYMENT_SLIP_NOT_FOUND");
      return {
        orderId: order.id,
        slip: {
          key: report.slip.key,
          mimeType: report.slip.mimeType,
          sizeBytes: report.slip.sizeBytes,
        },
      };
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function listAdminOrders(input: {
    search: string;
    payment?: PaymentState;
    fulfillment?: Order["fulfillmentState"];
    page: number;
  }) {
    try {
      const db = await database();
      const pageSize = 25;
      const conditions = [];
      if (input.payment)
        conditions.push(eq(orders.paymentState, input.payment));
      if (input.fulfillment)
        conditions.push(eq(orders.fulfillmentState, input.fulfillment));
      if (input.search) {
        const term = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
        conditions.push(
          or(
            like(orders.reference, term),
            like(orders.customerName, term),
            like(orders.contact, term)
          )!
        );
      }
      const where = conditions.length ? and(...conditions) : undefined;
      const [rows, countRow, salesRow] = await Promise.all([
        retryRead(() =>
          db
            .select()
            .from(orders)
            .where(where)
            .orderBy(desc(orders.createdAt), desc(orders.id))
            .limit(pageSize + 1)
            .offset((input.page - 1) * pageSize)
        ),
        retryRead(() => db.select({ total: count() }).from(orders)),
        retryRead(() =>
          db
            .select({
              verifiedOrders: sql<number>`COALESCE(SUM(CASE WHEN ${orders.paymentState} = 'verified' THEN 1 ELSE 0 END), 0)`,
              verifiedProductSalesLak: sql<number>`COALESCE(SUM(CASE WHEN ${orders.paymentState} = 'verified' THEN ${orders.subtotalLak} ELSE 0 END), 0)`,
              quotedShippingLak: sql<number>`COALESCE(SUM(COALESCE(${orders.shippingLak}, 0)), 0)`,
            })
            .from(orders)
        ),
      ]);
      const hasMore = rows.length > pageSize;
      const pageRows = rows.slice(0, pageSize);
      const adminOrders = await Promise.all(
        pageRows.map(order => adminOrder(db, order))
      );
      const aggregate = salesRow[0] ?? {
        verifiedOrders: 0,
        verifiedProductSalesLak: 0,
        quotedShippingLak: 0,
      };
      const sales: OrderSales = {
        totalOrders: Number(countRow[0]?.total ?? 0),
        verifiedOrders: safeLak(aggregate.verifiedOrders),
        verifiedProductSalesLak: safeLak(aggregate.verifiedProductSalesLak),
        quotedShippingLak: safeLak(aggregate.quotedShippingLak),
      };
      return { orders: adminOrders, sales, page: input.page, hasMore };
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function getAdminOrder(id: string) {
    try {
      const db = await database();
      const [order] = await retryRead(() =>
        db.select().from(orders).where(eq(orders.id, id)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      return await adminOrder(db, order);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function decidePayment(
    id: string,
    decision: "verified" | "rejected",
    note: string,
    actorOpenId: string
  ) {
    const db = await database();
    try {
      await db.transaction(async tx => {
        const actor = await requireActor(tx, actorOpenId, ["staff", "admin"]);
        const order = await selectOrderForUpdate(tx, id);
        if (order.paymentState !== "reported")
          throw new OrderApiError(
            409,
            order.paymentState === "verified"
              ? "PAYMENT_ALREADY_VERIFIED"
              : "PAYMENT_NOT_REPORTED"
          );
        if (decision === "verified") {
          const report = order.paymentReport as PaymentReport | null;
          if (!report || report.amountLak !== safeLak(order.subtotalLak))
            throw new OrderApiError(409, "PAYMENT_AMOUNT_MISMATCH");
        }
        const now = new Date();
        await tx
          .update(orders)
          .set({ paymentState: decision, updatedAt: now })
          .where(eq(orders.id, id));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "payment",
          fromState: "reported",
          toState: decision,
          actorOpenId: actor.openId,
          actorRole: actor.role,
          note,
          createdAt: now,
        });
      });
      return await getAdminOrder(id);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function advanceFulfillment(
    id: string,
    state: Order["fulfillmentState"],
    note: string | undefined,
    actorOpenId: string
  ) {
    const db = await database();
    try {
      await db.transaction(async tx => {
        const actor = await requireActor(tx, actorOpenId, ["staff", "admin"]);
        const order = await selectOrderForUpdate(tx, id);
        if (order.paymentState !== "verified")
          throw new OrderApiError(409, "PAYMENT_NOT_VERIFIED");
        const expected = nextFulfillmentState(order.fulfillmentState);
        if (!expected || state !== expected)
          throw new OrderApiError(409, "INVALID_FULFILLMENT_TRANSITION");
        const now = new Date();
        await tx
          .update(orders)
          .set({ fulfillmentState: state, updatedAt: now })
          .where(eq(orders.id, id));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "fulfillment",
          fromState: order.fulfillmentState,
          toState: state,
          actorOpenId: actor.openId,
          actorRole: actor.role,
          note: note ?? null,
          createdAt: now,
        });
      });
      return await getAdminOrder(id);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function updateShipping(
    id: string,
    shippingLak: number | null,
    note: string | undefined,
    actorOpenId: string
  ) {
    const db = await database();
    try {
      await db.transaction(async tx => {
        const actor = await requireActor(tx, actorOpenId, ["staff", "admin"]);
        const order = await selectOrderForUpdate(tx, id);
        const now = new Date();
        await tx
          .update(orders)
          .set({ shippingLak, updatedAt: now })
          .where(eq(orders.id, id));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "shipping",
          fromState:
            order.shippingLak === null ? null : String(order.shippingLak),
          toState: shippingLak === null ? "cleared" : String(shippingLak),
          actorOpenId: actor.openId,
          actorRole: actor.role,
          note: note ?? null,
          createdAt: now,
        });
      });
      return await getAdminOrder(id);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function listStaff(search: string): Promise<StaffAccount[]> {
    try {
      const db = await database();
      const where = search
        ? or(
            like(users.name, `%${search.replace(/[\\%_]/g, "\\$&")}%`),
            like(users.email, `%${search.replace(/[\\%_]/g, "\\$&")}%`)
          )
        : undefined;
      const rows = await retryRead(() =>
        db
          .select({
            id: users.id,
            name: users.name,
            email: users.email,
            role: users.role,
            lastSignedIn: users.lastSignedIn,
          })
          .from(users)
          .where(where)
          .orderBy(asc(users.id))
          .limit(1000)
      );
      return rows.map(row => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        lastSignedIn: asIso(row.lastSignedIn),
      }));
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  async function changeStaffRole(
    id: number,
    role: AccountRole,
    actorOpenId: string
  ) {
    if (isLocalAdminMode()) throw new OrderApiError(403, "PERMISSION_DENIED");
    const db = await database();
    try {
      await db.transaction(async tx => {
        // Lock the account set in stable order to serialize simultaneous admin
        // demotions/promotions and prevent two requests removing the last admin.
        const lockedUsers = await tx
          .select({ id: users.id, openId: users.openId, role: users.role })
          .from(users)
          .orderBy(asc(users.id))
          .for("update");
        const actor = lockedUsers.find(user => user.openId === actorOpenId);
        if (!actor || actor.role !== "admin")
          throw new OrderApiError(403, "ADMIN_REQUIRED");
        const target = lockedUsers.find(user => user.id === id);
        if (!target) throw new OrderApiError(404, "ACCOUNT_NOT_FOUND");
        if (
          target.role === "admin" &&
          role !== "admin" &&
          lockedUsers.filter(user => user.role === "admin").length <= 1
        ) {
          throw new OrderApiError(409, "LAST_ADMIN_REQUIRED");
        }
        if (target.role !== role)
          await tx.update(users).set({ role }).where(eq(users.id, id));
      });
      const dbAgain = await database();
      const [row] = await dbAgain
        .select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          lastSignedIn: users.lastSignedIn,
        })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      if (!row) throw new OrderApiError(404, "ACCOUNT_NOT_FOUND");
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        lastSignedIn: asIso(row.lastSignedIn),
      } satisfies StaffAccount;
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }

  return {
    createOrder,
    getPublicOrder,
    assertPaymentReportable: assertPaymentReportableByReference,
    reportPayment,
    getPaymentSlipMetadata,
    listAdminOrders,
    getAdminOrder,
    decidePayment,
    advanceFulfillment,
    updateShipping,
    listStaff,
    changeStaffRole,
  };
}

const repository = createOrderRepository();
export const createOrder = repository.createOrder;
export const getPublicOrder = repository.getPublicOrder;
export const assertPaymentReportable = repository.assertPaymentReportable;
export const reportPayment = repository.reportPayment;
export const getPaymentSlipMetadata = repository.getPaymentSlipMetadata;
export const listAdminOrders = repository.listAdminOrders;
export const getAdminOrder = repository.getAdminOrder;
export const decidePayment = repository.decidePayment;
export const advanceFulfillment = repository.advanceFulfillment;
export const updateShipping = repository.updateShipping;
export const listStaff = repository.listStaff;
export const changeStaffRole = repository.changeStaffRole;
