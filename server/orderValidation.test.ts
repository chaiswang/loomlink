import { describe, expect, it } from "vitest";
import {
  OrderApiError,
  parseCreateOrder,
  parseFulfillment,
  parseReportPayment,
  parseShipping,
} from "./orderValidation";

const productA = "00000000-0000-4000-8000-000000000001";
const productB = "00000000-0000-4000-8000-000000000002";
const baseOrder = {
  idempotencyKey: "00000000-0000-4000-8000-000000000099",
  language: "lo",
  customerName: "  Kham  ",
  contact: " +856 20 123 ",
  deliveryAddress: " Vientiane ",
  items: [
    { productId: productB, quantity: 5 },
    { productId: productA, quantity: 2 },
  ],
};

function expectApiError(operation: () => unknown, code: string) {
  try {
    operation();
    throw new Error("expected OrderApiError");
  } catch (error) {
    expect(error).toBeInstanceOf(OrderApiError);
    expect(error).toMatchObject({ code });
  }
}

describe("manual order request validation", () => {
  it("trims text, normalizes UUID casing, sorts items, and defaults an omitted note", () => {
    expect(parseCreateOrder(baseOrder)).toEqual({
      ...baseOrder,
      idempotencyKey: baseOrder.idempotencyKey,
      customerName: "Kham",
      contact: "+856 20 123",
      deliveryAddress: "Vientiane",
      customerNote: "",
      items: [
        { productId: productA, quantity: 2 },
        { productId: productB, quantity: 5 },
      ],
    });
  });

  it("strictly bounds quantities, lines, keys, and duplicate products", () => {
    expectApiError(
      () =>
        parseCreateOrder({
          ...baseOrder,
          items: [{ productId: productA, quantity: 0 }],
        }),
      "INVALID_QUANTITY"
    );
    expectApiError(
      () =>
        parseCreateOrder({
          ...baseOrder,
          items: [{ productId: productA, quantity: 10000 }],
        }),
      "INVALID_QUANTITY"
    );
    expectApiError(
      () =>
        parseCreateOrder({
          ...baseOrder,
          items: [
            { productId: productA, quantity: 1 },
            { productId: productA, quantity: 2 },
          ],
        }),
      "DUPLICATE_PRODUCT"
    );
    const upperId = "0000000A-0000-4000-8000-000000000001";
    expectApiError(
      () =>
        parseCreateOrder({
          ...baseOrder,
          items: [
            { productId: upperId, quantity: 1 },
            { productId: upperId.toLowerCase(), quantity: 2 },
          ],
        }),
      "DUPLICATE_PRODUCT"
    );
    expectApiError(
      () => parseCreateOrder({ ...baseOrder, idempotencyKey: "not-a-uuid" }),
      "INVALID_IDEMPOTENCY_KEY"
    );
    expectApiError(
      () => parseCreateOrder({ ...baseOrder, customerNote: null }),
      "INVALID_CUSTOMER_NOTE"
    );
    expectApiError(
      () =>
        parseCreateOrder({
          ...baseOrder,
          items: Array.from({ length: 21 }, (_, i) => ({
            productId: `00000000-0000-4000-8000-${String(i + 10).padStart(12, "0")}`,
            quantity: 1,
          })),
        }),
      "INVALID_ITEMS"
    );
  });

  it("validates payment amount/date/reference and rejects future dates", () => {
    expect(
      parseReportPayment({
        amountLak: 150000,
        transferredAt: "2026-01-02",
        reference: " TX-43 ",
      })
    ).toMatchObject({
      amountLak: 150000,
      transferredAt: "2026-01-02T00:00:00.000Z",
      reference: "TX-43",
      note: "",
    });
    expect(
      parseReportPayment({
        amountLak: 1,
        transferredAt: "2026-01-02T12:00:00+07:00",
        reference: "a",
      }).transferredAt
    ).toBe("2026-01-02T05:00:00.000Z");
    const tomorrow = new Date(Date.now() + 86_400_000).toISOString();
    expectApiError(
      () =>
        parseReportPayment({
          amountLak: 1,
          transferredAt: tomorrow,
          reference: "a",
        }),
      "TRANSFER_DATE_IN_FUTURE"
    );
    expectApiError(
      () =>
        parseReportPayment({
          amountLak: 0,
          transferredAt: "2026-01-02",
          reference: "a",
        }),
      "INVALID_AMOUNT_LAK"
    );
    expectApiError(
      () =>
        parseReportPayment({
          amountLak: 1,
          transferredAt: "2026-02-31",
          reference: "a",
        }),
      "INVALID_TRANSFERRED_AT"
    );
    expectApiError(
      () =>
        parseReportPayment({
          amountLak: 1,
          transferredAt: "2026-01-02",
          reference: "a",
          note: null,
        }),
      "INVALID_PAYMENT_NOTE"
    );
  });

  it("allows a slip without inventing a bank reference and rejects malformed slip fields", () => {
    const report = parseReportPayment({
      amountLak: 150000,
      transferredAt: "2026-01-02",
      reference: "   ",
      slip: { mimeType: "image/png", base64: "aGVsbG8=" },
    });
    expect(report).toEqual({
      amountLak: 150000,
      transferredAt: "2026-01-02T00:00:00.000Z",
      note: "",
      slip: { mimeType: "image/png", base64: "aGVsbG8=" },
    });
    expectApiError(
      () => parseReportPayment({ amountLak: 1, transferredAt: "2026-01-02" }),
      "PAYMENT_REFERENCE_OR_SLIP_REQUIRED"
    );
    expectApiError(
      () =>
        parseReportPayment({
          amountLak: 1,
          transferredAt: "2026-01-02",
          reference: "BANK-1",
          slip: { mimeType: "image/png; charset=utf-8", base64: "aGVsbG8=" },
        }),
      "UNSUPPORTED_SLIP_TYPE"
    );
    expectApiError(
      () =>
        parseReportPayment({
          amountLak: 1,
          transferredAt: "2026-01-02",
          reference: "BANK-1",
          slip: {
            mimeType: "image/png",
            base64: "aGVsbG8=",
            key: "private/forged.bin",
          },
        }),
      "INVALID_FIELDS"
    );
  });

  it("accepts only valid sequential-state tokens and safe shipping amounts", () => {
    expect(parseFulfillment({ state: "supplier_ordered", note: "ok" })).toEqual(
      { state: "supplier_ordered", note: "ok" }
    );
    expectApiError(
      () => parseFulfillment({ state: "delivered;drop table" }),
      "INVALID_FULFILLMENT_STATE"
    );
    expect(parseShipping({ shippingLak: null })).toEqual({ shippingLak: null });
    expectApiError(
      () => parseShipping({ shippingLak: -1 }),
      "INVALID_SHIPPING_LAK"
    );
    expectApiError(
      () => parseShipping({ shippingLak: Number.MAX_SAFE_INTEGER + 1 }),
      "INVALID_SHIPPING_LAK"
    );
  });
});
