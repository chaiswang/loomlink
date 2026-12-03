import type {
  CreateOrderInput,
  OrderItemSnapshot,
  PaymentSlipUpload,
  PublicOrder,
  ReportPaymentInput,
} from "@shared/orders";
import type { Language } from "@shared/i18n";
import { paymentStates, fulfillmentStates } from "@shared/orders";
import { appPath } from "./appPath";

export const pendingOrderStorageKey = "loomlink-pending-order";
export const savedOrderReferenceStorageKey = "loomlink-last-order-reference";
export const maxPaymentSlipBytes = 5 * 1024 * 1024;
/** Visible-page review updates only; never schedules or retries a mutation. */
export function paymentReviewRefreshInterval(
  state?: PublicOrder["paymentState"]
): 15000 | false {
  return state === "reported" ? 15000 : false;
}
const customerOrderContextKey = "loomlink-order-context:";
const orderMutationHeader = "X-LoomLink-Order";
const orderReferencePattern = /^LL-[0-9A-F]{32}$/;
const slipMimeTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
// A completed/definitively rejected request must not become pending again if
// sessionStorage removal fails. This page-only guard contains keys, never PII.
const discardedPendingKeys = new Set<string>();

type PublicOrderEnvelope = { order: PublicOrder };
type Fetcher = (
  input: RequestInfo | URL,
  init?: RequestInit
) => Promise<Response>;
type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type CreateOrderPayload = Omit<CreateOrderInput, "idempotencyKey">;
export type CustomerOrderContext = Pick<
  CreateOrderInput,
  "customerName" | "contact" | "deliveryAddress"
>;

export class PaymentSlipFileError extends Error {
  constructor(public code: "slipInvalid" | "slipTooLarge") {
    super(code);
    this.name = "PaymentSlipFileError";
  }
}

export class OrderApiError extends Error {
  constructor(
    public status: number,
    public code: string
  ) {
    super(code);
    this.name = "OrderApiError";
  }
}

/** Only structured, definitive client rejections allow the customer to edit a request. */
export function isDefinitiveOrderRejection(error: unknown): boolean {
  return (
    error instanceof OrderApiError &&
    error.status >= 400 &&
    error.status < 500 &&
    error.status !== 408 &&
    error.status !== 429 &&
    error.code !== "REQUEST_FAILED"
  );
}

function browserSessionStorage(): StorageLike {
  return window.sessionStorage;
}

/** Best-effort private context for this tab/device; never writes customer PII to localStorage. */
export function saveCustomerOrderContext(
  reference: string,
  context: CustomerOrderContext,
  storage?: StorageLike
): void {
  if (!orderReferencePattern.test(reference)) return;
  try {
    const target = storage ?? browserSessionStorage();
    target.setItem(
      `${customerOrderContextKey}${reference}`,
      JSON.stringify({
        customerName: context.customerName,
        contact: context.contact,
        deliveryAddress: context.deliveryAddress,
      })
    );
  } catch {
    // Order success must not depend on best-effort private context storage.
  }
}

export function loadCustomerOrderContext(
  reference: string,
  storage?: StorageLike
): CustomerOrderContext | null {
  if (!orderReferencePattern.test(reference)) return null;
  try {
    const raw = (storage ?? browserSessionStorage()).getItem(
      `${customerOrderContextKey}${reference}`
    );
    if (!raw) return null;
    const value: unknown = JSON.parse(raw);
    if (!value || typeof value !== "object") return null;
    const context = value as Partial<CustomerOrderContext>;
    return typeof context.customerName === "string" &&
      context.customerName.length <= 120 &&
      typeof context.contact === "string" &&
      context.contact.length <= 120 &&
      typeof context.deliveryAddress === "string" &&
      context.deliveryAddress.length <= 1000
      ? {
          customerName: context.customerName,
          contact: context.contact,
          deliveryAddress: context.deliveryAddress,
        }
      : null;
  } catch {
    return null;
  }
}

/** Encode a single already-selected image after validating its declared type and bounded size. */
export async function encodePaymentSlip(
  file: Pick<File, "type" | "size" | "arrayBuffer">
): Promise<PaymentSlipUpload> {
  if (!slipMimeTypes.has(file.type))
    throw new PaymentSlipFileError("slipInvalid");
  if (!Number.isSafeInteger(file.size) || file.size <= 0)
    throw new PaymentSlipFileError("slipInvalid");
  if (file.size > maxPaymentSlipBytes)
    throw new PaymentSlipFileError("slipTooLarge");

  let buffer: ArrayBuffer;
  try {
    buffer = await file.arrayBuffer();
  } catch {
    throw new PaymentSlipFileError("slipInvalid");
  }
  if (
    buffer.byteLength !== file.size ||
    buffer.byteLength > maxPaymentSlipBytes
  )
    throw new PaymentSlipFileError(
      buffer.byteLength > maxPaymentSlipBytes ? "slipTooLarge" : "slipInvalid"
    );

  const bytes = new Uint8Array(buffer);
  const chunks: string[] = [];
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    const end = Math.min(offset + chunkSize, bytes.length);
    let binary = "";
    for (let index = offset; index < end; index += 1)
      binary += String.fromCharCode(bytes[index]);
    chunks.push(binary);
  }
  return {
    mimeType: file.type as PaymentSlipUpload["mimeType"],
    base64: btoa(chunks.join("")),
  };
}

/** Best-effort persistence of the private reference only; customer details never enter localStorage. */
export function saveLastOrderReference(
  reference: string,
  storage?: StorageLike
): void {
  if (!orderReferencePattern.test(reference)) return;
  try {
    (storage ?? window.localStorage).setItem(
      savedOrderReferenceStorageKey,
      reference
    );
  } catch {
    // The receipt remains usable if localStorage is unavailable.
  }
}

export function loadLastOrderReference(storage?: StorageLike): string | null {
  try {
    const reference = (storage ?? window.localStorage).getItem(
      savedOrderReferenceStorageKey
    );
    return reference && orderReferencePattern.test(reference)
      ? reference
      : null;
  } catch {
    return null;
  }
}

function isLanguage(value: unknown): value is Language {
  return value === "lo" || value === "th" || value === "en" || value === "vi";
}

function isCreateOrderInput(value: unknown): value is CreateOrderInput {
  if (!value || typeof value !== "object") return false;
  const input = value as Partial<CreateOrderInput>;
  return (
    typeof input.idempotencyKey === "string" &&
    input.idempotencyKey.length > 0 &&
    isLanguage(input.language) &&
    typeof input.customerName === "string" &&
    typeof input.contact === "string" &&
    typeof input.deliveryAddress === "string" &&
    (input.customerNote === undefined ||
      typeof input.customerNote === "string") &&
    Array.isArray(input.items) &&
    input.items.every(
      item =>
        !!item &&
        typeof item.productId === "string" &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0
    )
  );
}

function canonicalPayload(
  input: CreateOrderPayload | CreateOrderInput
): string {
  return JSON.stringify({
    language: input.language,
    customerName: input.customerName.trim(),
    contact: input.contact.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    customerNote: input.customerNote?.trim() || undefined,
    items: input.items.map(item => ({
      productId: item.productId,
      quantity: item.quantity,
    })),
  });
}

function isOrderItemSnapshot(value: unknown): value is OrderItemSnapshot {
  if (!value || typeof value !== "object") return false;
  const item = value as Partial<OrderItemSnapshot>;
  if (
    typeof item.productId !== "string" ||
    item.productId.length === 0 ||
    item.productId.length > 80 ||
    !Number.isSafeInteger(item.quantity) ||
    item.quantity! <= 0 ||
    !Number.isSafeInteger(item.unitPriceLak) ||
    item.unitPriceLak! <= 0 ||
    !Number.isSafeInteger(item.lineTotalLak) ||
    item.lineTotalLak! <= 0 ||
    !Number.isSafeInteger(item.unitPriceLak! * item.quantity!) ||
    item.unitPriceLak! * item.quantity! !== item.lineTotalLak ||
    !item.names ||
    typeof item.names !== "object"
  )
    return false;
  const names = item.names as Record<string, unknown>;
  return (["lo", "th", "en", "vi"] as const).every(
    language =>
      typeof names[language] === "string" &&
      names[language].length > 0 &&
      names[language].length <= 250
  );
}

function newIdempotencyKey(): string {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  if (!globalThis.crypto?.getRandomValues)
    throw new OrderApiError(0, "SESSION_STORAGE_CRYPTO_UNAVAILABLE");
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = Array.from(bytes, byte =>
    byte.toString(16).padStart(2, "0")
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function storageError(error: unknown): OrderApiError {
  return new OrderApiError(
    0,
    error instanceof Error
      ? `SESSION_STORAGE_${error.name}`
      : "SESSION_STORAGE_UNAVAILABLE"
  );
}

/** Load a pending create request from this tab's session only. */
export function loadPendingOrderRequest(
  storage?: StorageLike
): CreateOrderInput | null {
  try {
    const raw = (storage ?? browserSessionStorage()).getItem(
      pendingOrderStorageKey
    );
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isCreateOrderInput(parsed) &&
      !discardedPendingKeys.has(parsed.idempotencyKey)
      ? parsed
      : null;
  } catch (error) {
    throw storageError(error);
  }
}

/** Persist PII only in sessionStorage and reuse the key for an identical retry payload. */
export function savePendingOrderRequest(
  payload: CreateOrderPayload,
  storage?: StorageLike
): CreateOrderInput {
  try {
    const target = storage ?? browserSessionStorage();
    const raw = target.getItem(pendingOrderStorageKey);
    if (raw) {
      try {
        const previous: unknown = JSON.parse(raw);
        if (
          isCreateOrderInput(previous) &&
          !discardedPendingKeys.has(previous.idempotencyKey) &&
          canonicalPayload(previous) === canonicalPayload(payload)
        ) {
          return previous;
        }
      } catch {
        // Replace malformed session data with a fresh request rather than trusting it.
      }
    }
    const request: CreateOrderInput = {
      ...payload,
      idempotencyKey: newIdempotencyKey(),
    };
    target.setItem(pendingOrderStorageKey, JSON.stringify(request));
    return request;
  } catch (error) {
    throw storageError(error);
  }
}

/** Clear only the request that just succeeded; never erase a newer pending request. */
export function clearPendingOrderRequest(
  idempotencyKey: string,
  storage?: StorageLike
): void {
  // Callers clear only after an authoritative success or definitive rejection,
  // never for network/5xx/malformed-success outcomes that still need reconciliation.
  discardedPendingKeys.add(idempotencyKey);
  try {
    const target = storage ?? browserSessionStorage();
    const raw = target.getItem(pendingOrderStorageKey);
    if (!raw) return;
    try {
      const pending: unknown = JSON.parse(raw);
      if (
        isCreateOrderInput(pending) &&
        pending.idempotencyKey !== idempotencyKey
      )
        return;
    } catch {
      // The malformed value cannot be a request that should be preserved.
    }
    target.removeItem(pendingOrderStorageKey);
  } catch (error) {
    throw storageError(error);
  }
}

function isPublicOrderEnvelope(value: unknown): value is PublicOrderEnvelope {
  if (!value || typeof value !== "object" || !("order" in value)) return false;
  const order = value.order as Partial<PublicOrder> | null;
  if (!order || typeof order !== "object") return false;
  const baseIsValid =
    typeof order.reference === "string" &&
    orderReferencePattern.test(order.reference) &&
    paymentStates.includes(order.paymentState!) &&
    fulfillmentStates.includes(order.fulfillmentState!) &&
    Number.isSafeInteger(order.subtotalLak) &&
    order.subtotalLak! > 0 &&
    Number.isSafeInteger(order.itemCount) &&
    order.itemCount! > 0 &&
    (order.shippingLak === null ||
      (Number.isSafeInteger(order.shippingLak) && order.shippingLak! >= 0)) &&
    typeof order.createdAt === "string" &&
    Number.isFinite(Date.parse(order.createdAt)) &&
    typeof order.updatedAt === "string" &&
    Number.isFinite(Date.parse(order.updatedAt)) &&
    Array.isArray(order.events);
  if (!baseIsValid) return false;
  if (order.items === undefined) return true;
  if (!Array.isArray(order.items) || !order.items.every(isOrderItemSnapshot))
    return false;
  const snapshots = order.items as OrderItemSnapshot[];
  const snapshotCount = snapshots.reduce((sum, item) => sum + item.quantity, 0);
  const snapshotSubtotal = snapshots.reduce(
    (sum, item) => sum + item.lineTotalLak,
    0
  );
  return (
    Number.isSafeInteger(snapshotCount) &&
    Number.isSafeInteger(snapshotSubtotal) &&
    snapshotCount === order.itemCount &&
    snapshotSubtotal === order.subtotalLak
  );
}

async function orderRequest<T>(
  url: string,
  init: RequestInit = {},
  fetcher: Fetcher = fetch
): Promise<T> {
  const headers = new Headers(init.headers);
  if ((init.method ?? "GET").toUpperCase() === "POST") {
    headers.set("Content-Type", "application/json");
    headers.set(orderMutationHeader, "1");
  }
  const response = await fetcher(appPath(url), {
    ...init,
    headers,
    credentials: "same-origin",
  });
  const body: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const code =
      body &&
      typeof body === "object" &&
      "error" in body &&
      typeof body.error === "string"
        ? body.error
        : "REQUEST_FAILED";
    throw new OrderApiError(response.status, code);
  }
  // A proxy may return HTML or incomplete JSON with HTTP 200. Treat that as
  // uncertain, not a receipt, so checkout never clears its idempotency key.
  if (!isPublicOrderEnvelope(body))
    throw new OrderApiError(0, "INVALID_RESPONSE");
  return body as T;
}

export async function createOrder(
  input: CreateOrderInput,
  fetcher?: Fetcher
): Promise<PublicOrderEnvelope> {
  return orderRequest<PublicOrderEnvelope>(
    "/api/orders",
    { method: "POST", body: JSON.stringify(input) },
    fetcher
  );
}

export async function getPublicOrder(
  reference: string,
  fetcher?: Fetcher
): Promise<PublicOrderEnvelope> {
  return orderRequest<PublicOrderEnvelope>(
    `/api/orders/${encodeURIComponent(reference)}`,
    {},
    fetcher
  );
}

export async function reportOrderPayment(
  reference: string,
  input: ReportPaymentInput,
  fetcher?: Fetcher
): Promise<PublicOrderEnvelope> {
  return orderRequest<PublicOrderEnvelope>(
    `/api/orders/${encodeURIComponent(reference)}/payment-report`,
    { method: "POST", body: JSON.stringify(input) },
    fetcher
  );
}
