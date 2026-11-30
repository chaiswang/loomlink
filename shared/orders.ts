import type { Language } from "./i18n";

export const paymentStates = [
  "unpaid",
  "reported",
  "verified",
  "rejected",
] as const;
export type PaymentState = (typeof paymentStates)[number];
export const fulfillmentStates = [
  "pending",
  "supplier_ordered",
  "in_transit_vietnam",
  "halfway",
  "arrived_laos",
  "laos_warehouse",
  "local_delivery",
  "delivered",
] as const;
export type FulfillmentState = (typeof fulfillmentStates)[number];
export type AccountRole = "user" | "staff" | "admin";
export type OrderItemSnapshot = {
  productId: string;
  names: Record<Language, string>;
  quantity: number;
  unitPriceLak: number;
  lineTotalLak: number;
};
export type PublicOrderEvent = {
  kind: "created" | "payment" | "fulfillment";
  fromState: string | null;
  toState: string;
  createdAt: string;
};
/** Reference is a bearer capability. Never put private fields or staff notes here. */
export type PublicOrder = {
  reference: string;
  paymentState: PaymentState;
  fulfillmentState: FulfillmentState;
  subtotalLak: number;
  shippingLak: number | null;
  itemCount: number;
  createdAt: string;
  updatedAt: string;
  events: PublicOrderEvent[];
  /** Non-PII immutable item snapshots; optional for older stored receipts. */
  items?: OrderItemSnapshot[];
};
export type PaymentSlipUpload = {
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  base64: string;
};
/** Backend-only object reference, never included in public order responses. */
export type PaymentSlip = {
  key: string;
  mimeType: "image/jpeg" | "image/png" | "image/webp";
  sizeBytes: number;
};
export type PaymentReport = {
  amountLak: number;
  transferredAt: string;
  reference: string;
  note: string;
  reportedAt: string;
  slip?: PaymentSlip;
};
export type OrderEvent = {
  id: string;
  kind: "created" | "payment" | "fulfillment" | "shipping";
  fromState: string | null;
  toState: string;
  actorOpenId: string | null;
  actorRole: AccountRole | "customer";
  note: string | null;
  createdAt: string;
};
export type AdminOrder = Omit<PublicOrder, "events"> & {
  id: string;
  language: Language;
  customerName: string;
  contact: string;
  deliveryAddress: string;
  customerNote: string;
  paymentReport: PaymentReport | null;
  items: OrderItemSnapshot[];
  events: OrderEvent[];
};
export type CreateOrderInput = {
  idempotencyKey: string;
  language: Language;
  customerName: string;
  contact: string;
  deliveryAddress: string;
  customerNote?: string;
  items: { productId: string; quantity: number }[];
};
export type ReportPaymentInput = {
  amountLak: number;
  transferredAt: string;
  /** Actual bank transaction ID, optional when the customer supplies a slip. */
  reference?: string;
  note?: string;
  slip?: PaymentSlipUpload;
};
export type OrderSales = {
  totalOrders: number;
  verifiedOrders: number;
  verifiedProductSalesLak: number;
  quotedShippingLak: number;
};
export type StaffAccount = {
  id: number;
  name: string | null;
  email: string | null;
  role: AccountRole;
  lastSignedIn: string;
};
export function nextFulfillmentState(
  state: FulfillmentState
): FulfillmentState | null {
  return fulfillmentStates[fulfillmentStates.indexOf(state) + 1] ?? null;
}
