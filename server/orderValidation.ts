import type { Language } from "../shared/i18n";
import {
  fulfillmentStates,
  paymentStates,
  type CreateOrderInput,
  type FulfillmentState,
  type ReportPaymentInput,
} from "../shared/orders";

export class OrderApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string
  ) {
    super(code);
    this.name = "OrderApiError";
  }
}

const LANGUAGES: readonly Language[] = ["lo", "th", "en", "vi"];
const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const PRODUCT_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_LINES = 20;
const MAX_PAYMENT_SLIP_BASE64_LENGTH = Math.ceil((5 * 1024 * 1024) / 3) * 4;
const PAYMENT_SLIP_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function invalid(field: string): never {
  throw new OrderApiError(400, `INVALID_${field.toUpperCase()}`);
}

function onlyKeys(value: Record<string, unknown>, allowed: readonly string[]) {
  if (Object.keys(value).some(key => !allowed.includes(key))) invalid("fields");
}

function boundedText(
  value: unknown,
  field: string,
  max: number,
  required = true
) {
  if (typeof value !== "string") invalid(field);
  const normalized = value.trim();
  if ((required && !normalized) || normalized.length > max) invalid(field);
  return normalized;
}

export function parseCreateOrder(value: unknown): CreateOrderInput {
  if (!isRecord(value)) invalid("order");
  onlyKeys(value, [
    "idempotencyKey",
    "language",
    "customerName",
    "contact",
    "deliveryAddress",
    "customerNote",
    "items",
  ]);

  const idempotencyKey = value.idempotencyKey;
  if (
    typeof idempotencyKey !== "string" ||
    !UUID_PATTERN.test(idempotencyKey)
  ) {
    invalid("idempotency_key");
  }
  const language = value.language;
  if (
    typeof language !== "string" ||
    !LANGUAGES.includes(language as Language)
  ) {
    invalid("language");
  }
  if (
    !Array.isArray(value.items) ||
    value.items.length < 1 ||
    value.items.length > MAX_LINES
  ) {
    invalid("items");
  }
  if (
    value.customerNote !== undefined &&
    typeof value.customerNote !== "string"
  ) {
    invalid("customer_note");
  }

  const seen = new Set<string>();
  const items = value.items.map(raw => {
    if (!isRecord(raw)) invalid("items");
    onlyKeys(raw, ["productId", "quantity"]);
    const productId = raw.productId;
    const quantity = raw.quantity;
    if (typeof productId !== "string" || !PRODUCT_ID_PATTERN.test(productId)) {
      invalid("product_id");
    }
    const canonicalProductId = productId.toLowerCase();
    if (seen.has(canonicalProductId)) {
      throw new OrderApiError(400, "DUPLICATE_PRODUCT");
    }
    seen.add(canonicalProductId);
    if (
      !Number.isSafeInteger(quantity) ||
      (quantity as number) < 1 ||
      (quantity as number) > 9999
    ) {
      invalid("quantity");
    }
    return { productId: canonicalProductId, quantity: quantity as number };
  });

  return {
    idempotencyKey: idempotencyKey.toLowerCase(),
    language: language as Language,
    customerName: boundedText(value.customerName, "customer_name", 200),
    contact: boundedText(value.contact, "contact", 200),
    deliveryAddress: boundedText(
      value.deliveryAddress,
      "delivery_address",
      2000
    ),
    customerNote: boundedText(
      value.customerNote ?? "",
      "customer_note",
      2000,
      false
    ),
    // Deterministic ordering means semantically identical carts hash identically.
    items: items.sort((a, b) => a.productId.localeCompare(b.productId)),
  };
}

export function parseReportPayment(value: unknown): ReportPaymentInput {
  if (!isRecord(value)) invalid("payment_report");
  onlyKeys(value, ["amountLak", "transferredAt", "reference", "note", "slip"]);
  if (
    !Number.isSafeInteger(value.amountLak) ||
    (value.amountLak as number) <= 0
  ) {
    invalid("amount_lak");
  }
  if (value.note !== undefined && typeof value.note !== "string") {
    invalid("payment_note");
  }
  if (typeof value.transferredAt !== "string") invalid("transferred_at");
  const rawDate = value.transferredAt.trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(rawDate);
  const isDateTime =
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
      rawDate
    );
  if (!isDateOnly && !isDateTime) invalid("transferred_at");
  const [year, month, day] = rawDate.slice(0, 10).split("-").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (
    calendarDate.getUTCFullYear() !== year ||
    calendarDate.getUTCMonth() !== month - 1 ||
    calendarDate.getUTCDate() !== day
  ) {
    invalid("transferred_at");
  }
  const date = new Date(isDateOnly ? `${rawDate}T00:00:00.000Z` : rawDate);
  if (!Number.isFinite(date.getTime())) {
    invalid("transferred_at");
  }
  if (date.getTime() > Date.now())
    throw new OrderApiError(400, "TRANSFER_DATE_IN_FUTURE");
  let reference: string | undefined;
  if (value.reference !== undefined) {
    reference = boundedText(value.reference, "transfer_reference", 160, false);
    if (!reference) reference = undefined;
  }
  let slip: ReportPaymentInput["slip"];
  if (value.slip !== undefined) {
    if (!isRecord(value.slip)) invalid("payment_slip");
    onlyKeys(value.slip, ["mimeType", "base64"]);
    if (
      typeof value.slip.mimeType !== "string" ||
      !PAYMENT_SLIP_MIME_TYPES.includes(
        value.slip.mimeType as (typeof PAYMENT_SLIP_MIME_TYPES)[number]
      )
    ) {
      throw new OrderApiError(415, "UNSUPPORTED_SLIP_TYPE");
    }
    if (typeof value.slip.base64 !== "string" || !value.slip.base64) {
      invalid("payment_slip_data");
    }
    if (value.slip.base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH) {
      throw new OrderApiError(413, "SLIP_TOO_LARGE");
    }
    slip = {
      mimeType: value.slip.mimeType as (typeof PAYMENT_SLIP_MIME_TYPES)[number],
      base64: value.slip.base64,
    };
  }
  if (!reference && !slip) {
    throw new OrderApiError(400, "PAYMENT_REFERENCE_OR_SLIP_REQUIRED");
  }
  return {
    amountLak: value.amountLak as number,
    transferredAt: date.toISOString(),
    ...(reference ? { reference } : {}),
    note: boundedText(value.note ?? "", "payment_note", 1000, false),
    ...(slip ? { slip } : {}),
  };
}

export function parsePaymentDecision(value: unknown): {
  decision: "verified" | "rejected";
  note: string;
} {
  if (!isRecord(value)) invalid("payment_decision");
  onlyKeys(value, ["decision", "note"]);
  if (value.decision !== "verified" && value.decision !== "rejected")
    invalid("decision");
  return {
    decision: value.decision,
    note: boundedText(value.note, "note", 1000, false),
  };
}

export function parseFulfillment(value: unknown): {
  state: FulfillmentState;
  note?: string;
} {
  if (!isRecord(value)) invalid("fulfillment");
  onlyKeys(value, ["state", "note"]);
  if (
    typeof value.state !== "string" ||
    !fulfillmentStates.includes(value.state as FulfillmentState)
  ) {
    invalid("fulfillment_state");
  }
  return {
    state: value.state as FulfillmentState,
    ...(value.note === undefined
      ? {}
      : { note: boundedText(value.note, "note", 1000, false) }),
  };
}

export function parseShipping(value: unknown): {
  shippingLak: number | null;
  note?: string;
} {
  if (!isRecord(value)) invalid("shipping");
  onlyKeys(value, ["shippingLak", "note"]);
  if (
    value.shippingLak !== null &&
    (!Number.isSafeInteger(value.shippingLak) ||
      (value.shippingLak as number) < 0)
  ) {
    invalid("shipping_lak");
  }
  return {
    shippingLak: value.shippingLak as number | null,
    ...(value.note === undefined
      ? {}
      : { note: boundedText(value.note, "note", 1000, false) }),
  };
}

export function parseStaffRole(value: unknown): "user" | "staff" | "admin" {
  if (!isRecord(value)) invalid("staff_role");
  onlyKeys(value, ["role"]);
  if (value.role !== "user" && value.role !== "staff" && value.role !== "admin")
    invalid("role");
  return value.role;
}

export function parseOrderId(value: string): string {
  if (!UUID_PATTERN.test(value))
    throw new OrderApiError(400, "INVALID_ORDER_ID");
  return value.toLowerCase();
}

export function parseOrderReference(value: string): string {
  if (!/^LL-[A-F0-9]{32}$/.test(value))
    throw new OrderApiError(400, "INVALID_ORDER_REFERENCE");
  return value;
}

export function parseAdminOrderQuery(query: Record<string, unknown>) {
  const allowed = new Set(["search", "payment", "fulfillment", "page"]);
  if (Object.keys(query).some(key => !allowed.has(key))) invalid("query");
  if (query.search !== undefined && typeof query.search !== "string") {
    invalid("search");
  }
  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search.length > 200) invalid("search");
  const payment =
    query.payment === undefined || query.payment === ""
      ? undefined
      : query.payment;
  if (
    payment !== undefined &&
    (typeof payment !== "string" ||
      !paymentStates.includes(payment as (typeof paymentStates)[number]))
  ) {
    invalid("payment_filter");
  }
  const fulfillment =
    query.fulfillment === undefined || query.fulfillment === ""
      ? undefined
      : query.fulfillment;
  if (
    fulfillment !== undefined &&
    (typeof fulfillment !== "string" ||
      !fulfillmentStates.includes(fulfillment as FulfillmentState))
  ) {
    invalid("fulfillment_filter");
  }
  const rawPage = query.page === undefined ? "1" : query.page;
  if (typeof rawPage !== "string" || !/^[1-9]\d{0,5}$/.test(rawPage))
    invalid("page");
  return {
    search,
    payment: payment as (typeof paymentStates)[number] | undefined,
    fulfillment: fulfillment as FulfillmentState | undefined,
    page: Number(rawPage),
  };
}
