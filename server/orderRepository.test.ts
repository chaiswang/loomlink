import { beforeEach, describe, expect, it } from "vitest";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { MySqlDialect } from "drizzle-orm/mysql-core";
import {
  orderEvents,
  orderItems,
  orders,
  products,
  users,
  type Order,
  type Product,
  type User,
} from "../drizzle/schema";
import {
  fulfillmentStates,
  type CreateOrderInput,
  type PaymentReport,
} from "../shared/orders";
import { createOrderRepository } from "./orderRepository";
import { OrderApiError } from "./orderValidation";

const productId = "00000000-0000-4000-8000-000000000001";
const orderId = "00000000-0000-4000-8000-000000000002";
const key = "00000000-0000-4000-8000-000000000003";
const now = new Date("2026-01-01T00:00:00.000Z");

function productRow(): Product {
  return {
    id: productId,
    names: { lo: "ເສື້ອ", th: "เสื้อ", en: "Shirt", vi: "Áo" },
    descriptions: { lo: "A", th: "A", en: "A", vi: "A" },
    category: "women",
    prices: [1200, 1100, 1000, 900],
    imageKey: "photo.webp",
    color: "#ded6c6",
    bestSeller: false,
    newArrival: false,
    published: true,
    isSample: false,
    deletedAt: null,
    createdAt: now,
    updatedAt: now,
  };
}

function orderRow(overrides: Partial<Order> = {}): Order {
  return {
    id: orderId,
    reference: `LL-${"A".repeat(32)}`,
    idempotencyKey: key,
    requestHash: "0".repeat(64),
    language: "lo",
    customerName: "Private name",
    contact: "Private contact",
    deliveryAddress: "Private address",
    customerNote: "Private customer note",
    itemCount: 2,
    subtotalLak: 2400,
    shippingLak: null,
    paymentState: "unpaid",
    fulfillmentState: "pending",
    paymentReport: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function userRow(id: number, openId: string, role: User["role"]): User {
  return {
    id,
    openId,
    name: openId,
    email: `${openId}@example.test`,
    loginMethod: "test",
    role,
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
  };
}

type State = {
  orders: Order[];
  orderItems: any[];
  orderEvents: any[];
  products: Product[];
  users: User[];
  trace: string[];
};

function fakeDatabase(seed: Partial<State> = {}) {
  const state: State = {
    orders: seed.orders ?? [],
    orderItems: seed.orderItems ?? [],
    orderEvents: seed.orderEvents ?? [],
    products: seed.products ?? [productRow()],
    users: seed.users ?? [
      userRow(1, "staff-1", "staff"),
      userRow(2, "admin-1", "admin"),
    ],
    trace: [],
  };
  let transactionTail = Promise.resolve();
  const getRows = (table: unknown) => {
    if (table === orders) return state.orders;
    if (table === orderItems) return state.orderItems;
    if (table === orderEvents) return state.orderEvents;
    if (table === products) return state.products;
    if (table === users) return state.users;
    throw new Error("unexpected table");
  };
  const selectedRows = (table: unknown) => {
    const rows = getRows(table);
    const filtered =
      table === products
        ? rows.filter((row: Product) => row.published && row.deletedAt === null)
        : rows;
    return filtered.map((row: any) => ({ ...row }));
  };
  const select = () => ({
    from: (table: unknown) => {
      const builder: any = {
        where: () => builder,
        orderBy: () => builder,
        limit: () => builder,
        offset: () => builder,
        for: async (mode: string) => {
          state.trace.push(
            `lock:${mode}:${table === users ? "users" : table === orders ? "orders" : "other"}`
          );
          return selectedRows(table);
        },
        then: (
          resolve: (rows: any[]) => unknown,
          reject?: (error: unknown) => unknown
        ) => Promise.resolve(selectedRows(table)).then(resolve, reject),
      };
      return builder;
    },
  });
  const insert = (table: unknown) => ({
    values: async (input: any) => {
      const rows = Array.isArray(input) ? input : [input];
      const stored =
        table === orderEvents
          ? rows.map((row: any) => ({
              ...row,
              id: row.id ?? state.orderEvents.length + 1,
            }))
          : rows;
      getRows(table).push(...stored);
      state.trace.push(
        `insert:${table === orders ? "orders" : table === orderItems ? "items" : "events"}`
      );
    },
  });
  const update = (table: unknown) => ({
    set: (patch: Record<string, unknown>) => ({
      where: async () => {
        const [row] = getRows(table);
        if (row) Object.assign(row, patch);
        state.trace.push(`update:${table === orders ? "orders" : "users"}`);
      },
    }),
  });
  const base = { select, insert, update };
  const db: any = {
    ...base,
    transaction: async (operation: (tx: any) => Promise<unknown>) => {
      const previous = transactionTail;
      let release!: () => void;
      transactionTail = new Promise<void>(resolve => {
        release = resolve;
      });
      await previous;
      try {
        return await operation(base);
      } finally {
        release();
      }
    },
  };
  return { state, db };
}

function input(overrides: Partial<CreateOrderInput> = {}): CreateOrderInput {
  return {
    idempotencyKey: key,
    language: "lo",
    customerName: "Kham",
    contact: "+856 20 123",
    deliveryAddress: "Vientiane",
    customerNote: "",
    items: [{ productId, quantity: 2 }],
    ...overrides,
  };
}

function apiError(operation: Promise<unknown>, code: string) {
  return expect(operation).rejects.toMatchObject({
    name: "OrderApiError",
    code,
  });
}

describe("transaction-safe orders repository (mock database only)", () => {
  it("reprices from published catalog and freezes localized item snapshots", async () => {
    const { state, db } = fakeDatabase();
    const repository = createOrderRepository(async () => db);
    const result = await repository.createOrder(
      input({ items: [{ productId, quantity: 5 }] })
    );
    expect(result.created).toBe(true);
    expect(result.order.subtotalLak).toBe(5000); // 5+ tier, never a browser-supplied total
    expect(result.order.itemCount).toBe(5);
    expect(result.order.items).toEqual([
      {
        productId,
        names: { lo: "ເສື້ອ", th: "เสื้อ", en: "Shirt", vi: "Áo" },
        quantity: 5,
        unitPriceLak: 1000,
        lineTotalLak: 5000,
      },
    ]);
    expect(state.orderItems[0]).toMatchObject({
      quantity: 5,
      unitPriceLak: 1000,
      lineTotalLak: 5000,
      names: { en: "Shirt" },
    });
    expect(state.trace.indexOf("lock:update:other")).toBeLessThan(
      state.trace.indexOf("insert:orders")
    );
    state.products[0].names.en = "Changed after purchase";
    const admin = await repository.getAdminOrder(orderId);
    expect(admin.items[0].names.en).toBe("Shirt");
    expect(result.order.reference).toMatch(/^LL-[A-F0-9]{32}$/);
  });

  it("rejects unpublished products and keeps unique idempotency retries canonical", async () => {
    const { state, db } = fakeDatabase();
    const repository = createOrderRepository(async () => db);
    state.products[0].published = false;
    await apiError(repository.createOrder(input()), "PRODUCT_UNAVAILABLE");
    state.products[0].published = true;
    const first = await repository.createOrder(input());
    const retry = await repository.createOrder(
      input({ items: [...input().items].reverse() })
    );
    expect(first.created).toBe(true);
    expect(retry.created).toBe(false);
    expect(retry.order.reference).toBe(first.order.reference);
    expect(state.orders).toHaveLength(1);
    await apiError(
      repository.createOrder(input({ customerName: "Different input" })),
      "IDEMPOTENCY_KEY_REUSED"
    );
  });

  it("serializes concurrent duplicate creates and appends one created event", async () => {
    const { state, db } = fakeDatabase();
    const repository = createOrderRepository(async () => db);
    const results = await Promise.all([
      repository.createOrder(input()),
      repository.createOrder(input()),
    ]);
    expect(results.filter(result => result.created)).toHaveLength(1);
    expect(results[0].order.reference).toBe(results[1].order.reference);
    expect(state.orders).toHaveLength(1);
    expect(
      state.orderEvents.filter(event => event.kind === "created")
    ).toHaveLength(1);
  });

  it("resolves an ORM-wrapped concurrent duplicate with a read and never retries the write", async () => {
    const { state, db } = fakeDatabase();
    const repository = createOrderRepository(async () => db);
    const first = await repository.createOrder(input());
    let writes = 0;
    db.transaction = async () => {
      writes++;
      throw new DrizzleQueryError(
        "insert into orders",
        [],
        Object.assign(new Error("Duplicate entry"), { code: "ER_DUP_ENTRY" })
      );
    };
    const retry = await repository.createOrder(input());
    expect(retry.created).toBe(false);
    expect(retry.order.reference).toBe(first.order.reference);
    expect(state.orders).toHaveLength(1);
    expect(writes).toBe(1);
    await apiError(
      repository.createOrder(input({ customerName: "Changed payload" })),
      "IDEMPOTENCY_KEY_REUSED"
    );
  });

  it("keeps transfer details and customer fields out of public responses while preserving private report history", async () => {
    const { state, db } = fakeDatabase({ orders: [orderRow()] });
    const repository = createOrderRepository(async () => db);
    const report: PaymentReport = {
      amountLak: 2400,
      transferredAt: "2026-01-01T00:00:00.000Z",
      reference: "bank-transfer-778",
      note: "customer-private-note",
      reportedAt: "2026-01-01T00:00:00.000Z",
    };
    const result = await repository.reportPayment(
      `LL-${"A".repeat(32)}`,
      report
    );
    expect(result.order.paymentState).toBe("reported");
    expect(Object.keys(result.order).sort()).toEqual(
      [
        "createdAt",
        "events",
        "fulfillmentState",
        "itemCount",
        "paymentState",
        "reference",
        "shippingLak",
        "subtotalLak",
        "updatedAt",
      ].sort()
    );
    expect(JSON.stringify(result.order)).not.toContain("Private");
    expect(JSON.stringify(result.order)).not.toContain("bank-transfer-778");
    expect(JSON.stringify(state.orderEvents)).toContain("bank-transfer-778");
    expect(result.order.events[0]).toEqual({
      kind: "payment",
      fromState: "unpaid",
      toState: "reported",
      createdAt: expect.any(String),
    });
  });

  it("preflights report state before uploads can proceed and binds slip metadata to the current order", async () => {
    const slip = {
      key: "private/payment-slips/00000000-0000-4000-8000-000000000001_abcdef12.bin",
      mimeType: "image/png" as const,
      sizeBytes: 2048,
    };
    const { state, db } = fakeDatabase({
      orders: [orderRow()],
      orderItems: [
        {
          id: "00000000-0000-4000-8000-000000000004",
          orderId,
          productId,
          names: { lo: "ເສື້ອ", th: "เสื้อ", en: "Shirt", vi: "Áo" },
          quantity: 2,
          unitPriceLak: 1200,
          lineTotalLak: 2400,
          customerEmail: "must-not-escape@example.test",
        },
      ],
    });
    const repository = createOrderRepository(async () => db);
    await expect(
      repository.assertPaymentReportable(`LL-${"A".repeat(32)}`)
    ).resolves.toBe(orderId);
    const publicOrder = await repository.getPublicOrder(`LL-${"A".repeat(32)}`);
    expect(publicOrder.items).toEqual([
      {
        productId,
        names: { lo: "ເສື້ອ", th: "เสื้อ", en: "Shirt", vi: "Áo" },
        quantity: 2,
        unitPriceLak: 1200,
        lineTotalLak: 2400,
      },
    ]);
    expect(JSON.stringify(publicOrder)).not.toContain("Private");
    expect(JSON.stringify(publicOrder)).not.toContain("must-not-escape");
    expect(JSON.stringify(publicOrder)).not.toContain("private/payment-slips");

    const rawBytes = Buffer.from(
      "raw-image-base64-must-not-be-persisted"
    ).toString("base64");
    const reported = await repository.reportPayment(
      `LL-${"A".repeat(32)}`,
      {
        amountLak: 2400,
        transferredAt: "2026-01-01T00:00:00.000Z",
      },
      slip
    );
    expect(state.orders[0]?.paymentReport).toMatchObject({
      amountLak: 2400,
      reference: "",
      slip,
    });
    expect(JSON.stringify(state.orders[0]?.paymentReport)).not.toContain(
      rawBytes
    );
    expect(JSON.stringify(state.orderEvents)).not.toContain(slip.key);
    expect(JSON.stringify(reported.order)).not.toContain(slip.key);
    expect(await repository.getPaymentSlipMetadata(orderId)).toEqual({
      orderId,
      slip,
    });
  });

  it("refuses storage preflight for missing, reported, and verified orders", async () => {
    const missing = fakeDatabase();
    const missingRepository = createOrderRepository(async () => missing.db);
    await apiError(
      missingRepository.assertPaymentReportable(`LL-${"A".repeat(32)}`),
      "ORDER_NOT_FOUND"
    );

    for (const paymentState of ["reported", "verified"] as const) {
      const blocked = fakeDatabase({ orders: [orderRow({ paymentState })] });
      const blockedRepository = createOrderRepository(async () => blocked.db);
      await apiError(
        blockedRepository.assertPaymentReportable(`LL-${"A".repeat(32)}`),
        paymentState === "reported"
          ? "PAYMENT_ALREADY_REPORTED"
          : "PAYMENT_ALREADY_VERIFIED"
      );
    }
  });

  it("requires an exact reported product amount, refuses overwriting verified status, and allows re-report only after rejection", async () => {
    const report: PaymentReport = {
      amountLak: 12,
      transferredAt: "2026-01-01T00:00:00.000Z",
      reference: "tx",
      note: "",
      reportedAt: now.toISOString(),
    };
    const wrong = fakeDatabase({
      orders: [orderRow({ paymentState: "reported", paymentReport: report })],
    });
    const repoWrong = createOrderRepository(async () => wrong.db);
    await apiError(
      repoWrong.decidePayment(orderId, "verified", "checked", "staff-1"),
      "PAYMENT_AMOUNT_MISMATCH"
    );
    expect(wrong.state.orders[0].paymentState).toBe("reported");

    const ok = fakeDatabase({
      orders: [
        orderRow({
          paymentState: "reported",
          paymentReport: { ...report, amountLak: 2400 },
        }),
      ],
    });
    const repoOk = createOrderRepository(async () => ok.db);
    const verified = await repoOk.decidePayment(
      orderId,
      "verified",
      "checked",
      "staff-1"
    );
    expect(verified.paymentState).toBe("verified");
    await apiError(
      repoOk.decidePayment(orderId, "rejected", "overwrite", "staff-1"),
      "PAYMENT_ALREADY_VERIFIED"
    );

    const rejected = fakeDatabase({
      orders: [orderRow({ paymentState: "rejected" })],
    });
    const repoRejected = createOrderRepository(async () => rejected.db);
    const retried = await repoRejected.reportPayment(`LL-${"A".repeat(32)}`, {
      amountLak: 2400,
      transferredAt: "2026-01-01T00:00:00.000Z",
      reference: "new",
      note: "",
    });
    expect(retried.order.paymentState).toBe("reported");
  });

  it("audits manually quoted shipping privately without mixing it into product subtotal", async () => {
    const { state, db } = fakeDatabase({ orders: [orderRow()] });
    const repository = createOrderRepository(async () => db);
    const adminOrder = await repository.updateShipping(
      orderId,
      48000,
      "Quoted separately",
      "staff-1"
    );
    expect(adminOrder.subtotalLak).toBe(2400);
    expect(adminOrder.shippingLak).toBe(48000);
    expect(adminOrder.events.at(-1)).toMatchObject({
      kind: "shipping",
      fromState: null,
      toState: "48000",
      actorOpenId: "staff-1",
      actorRole: "staff",
      note: "Quoted separately",
    });
    const publicOrder = await repository.getPublicOrder(`LL-${"A".repeat(32)}`);
    expect(publicOrder.shippingLak).toBe(48000);
    expect(
      publicOrder.events.some(event => String(event.kind) === "shipping")
    ).toBe(false);
  });

  it("requires verified payment and enforces exactly the next fulfillment state with audit actor", async () => {
    const unpaid = fakeDatabase({ orders: [orderRow()] });
    const repoUnpaid = createOrderRepository(async () => unpaid.db);
    await apiError(
      repoUnpaid.advanceFulfillment(
        orderId,
        "supplier_ordered",
        undefined,
        "staff-1"
      ),
      "PAYMENT_NOT_VERIFIED"
    );

    const verified = fakeDatabase({
      orders: [orderRow({ paymentState: "verified" })],
    });
    const repository = createOrderRepository(async () => verified.db);
    await apiError(
      repository.advanceFulfillment(
        orderId,
        "in_transit_vietnam",
        undefined,
        "staff-1"
      ),
      "INVALID_FULFILLMENT_TRANSITION"
    );
    const updated = await repository.advanceFulfillment(
      orderId,
      "supplier_ordered",
      "sent",
      "staff-1"
    );
    expect(updated.fulfillmentState).toBe("supplier_ordered");
    expect(verified.state.orderEvents.at(-1)).toMatchObject({
      fromState: "pending",
      toState: "supplier_ordered",
      actorOpenId: "staff-1",
      actorRole: "staff",
    });
    expect(verified.state.trace.indexOf("lock:update:users")).toBeLessThan(
      verified.state.trace.indexOf("lock:update:orders")
    );
  });

  it("records all seven manual steps once and rejects simultaneous or terminal advances", async () => {
    const { state, db } = fakeDatabase({
      orders: [orderRow({ paymentState: "verified" })],
    });
    const repository = createOrderRepository(async () => db);
    const attempts = await Promise.allSettled([
      repository.advanceFulfillment(
        orderId,
        "supplier_ordered",
        undefined,
        "staff-1"
      ),
      repository.advanceFulfillment(
        orderId,
        "supplier_ordered",
        undefined,
        "staff-1"
      ),
    ]);
    expect(
      attempts.filter(result => result.status === "fulfilled")
    ).toHaveLength(1);
    for (const next of fulfillmentStates.slice(2)) {
      const order = await repository.advanceFulfillment(
        orderId,
        next,
        undefined,
        "staff-1"
      );
      expect(order.fulfillmentState).toBe(next);
    }
    expect(state.orderEvents.map(event => event.toState)).toEqual(
      fulfillmentStates.slice(1)
    );
    await apiError(
      repository.advanceFulfillment(orderId, "delivered", undefined, "staff-1"),
      "INVALID_FULFILLMENT_TRANSITION"
    );
  });

  it("projects verified-only product sales separately from shipping quotes and converts MySQL aggregate strings", async () => {
    const projections: Record<string, any>[] = [];
    const dialect = new MySqlDialect();
    const db: any = {
      select: (fields?: Record<string, any>) => {
        if (fields) projections.push(fields);
        const rows = !fields
          ? []
          : "total" in fields
            ? [{ total: 6 }]
            : [
                {
                  verifiedOrders: "2",
                  verifiedProductSalesLak: "4800",
                  quotedShippingLak: "9000",
                },
              ];
        const builder: any = {
          from: () => builder,
          where: () => builder,
          orderBy: () => builder,
          limit: () => builder,
          offset: () => builder,
          then: (resolve: (rows: unknown[]) => unknown) =>
            Promise.resolve(rows).then(resolve),
        };
        return builder;
      },
    };
    const repository = createOrderRepository(async () => db);
    const result = await repository.listAdminOrders({ search: "", page: 1 });
    expect(result.sales).toEqual({
      totalOrders: 6,
      verifiedOrders: 2,
      verifiedProductSalesLak: 4800,
      quotedShippingLak: 9000,
    });
    const aggregate = projections.find(
      fields => "verifiedProductSalesLak" in fields
    )!;
    const productSql = dialect.sqlToQuery(
      aggregate.verifiedProductSalesLak
    ).sql;
    expect(productSql).toContain("'verified'");
    expect(productSql).toContain("`orders`.`subtotalLak`");
    expect(productSql).not.toContain("shippingLak");
    expect(dialect.sqlToQuery(aggregate.quotedShippingLak).sql).toContain(
      "`orders`.`shippingLak`"
    );
  });

  it("revalidates actor roles under lock and serializes last-admin demotions", async () => {
    const stale = fakeDatabase({
      orders: [orderRow()],
      users: [userRow(1, "staff-1", "user")],
    });
    const staleRepo = createOrderRepository(async () => stale.db);
    await apiError(
      staleRepo.decidePayment(orderId, "verified", "checked", "staff-1"),
      "STAFF_REQUIRED"
    );

    const shared = fakeDatabase({
      users: [userRow(1, "admin-a", "admin"), userRow(2, "admin-b", "admin")],
    });
    const repository = createOrderRepository(async () => shared.db);
    const results = await Promise.allSettled([
      repository.changeStaffRole(1, "user", "admin-a"),
      repository.changeStaffRole(2, "user", "admin-b"),
    ]);
    expect(
      results.filter(result => result.status === "fulfilled")
    ).toHaveLength(1);
    expect(results.filter(result => result.status === "rejected")).toHaveLength(
      1
    );
    expect(
      shared.state.users.filter(user => user.role === "admin")
    ).toHaveLength(1);
    expect(
      shared.state.trace.filter(event => event === "lock:update:users")
    ).toHaveLength(2);
  });
});
