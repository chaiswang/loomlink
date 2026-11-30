import { afterEach, describe, expect, it, vi } from "vitest";
import type { CreateOrderInput } from "../../../shared/orders";
import {
  createOrder,
  getPublicOrder,
  isDefinitiveOrderRejection,
  loadLastOrderReference,
  loadPendingOrderRequest,
  OrderApiError,
  pendingOrderStorageKey,
  reportOrderPayment,
  saveLastOrderReference,
  savedOrderReferenceStorageKey,
  savePendingOrderRequest,
} from "./orderApi";

afterEach(() => vi.unstubAllGlobals());

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  };
}

const payload = {
  language: "en" as const,
  customerName: "Test Customer",
  contact: "+856 20 0000 0000",
  deliveryAddress: "Vientiane",
  customerNote: "Blue, medium",
  items: [{ productId: "product-a", quantity: 2 }],
};

const createdOrder = {
  reference: `LL-${"A".repeat(32)}`,
  paymentState: "unpaid" as const,
  fulfillmentState: "pending" as const,
  subtotalLak: 250000,
  shippingLak: null,
  itemCount: 2,
  createdAt: "2026-11-30T08:00:00.000Z",
  updatedAt: "2026-11-30T08:00:00.000Z",
  events: [],
};

describe("public order API client", () => {
  it("sends JSON and the required public order header on create and payment-report mutations", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(
        async () =>
          new Response(JSON.stringify({ order: createdOrder }), { status: 201 })
      );
    const request: CreateOrderInput = {
      ...payload,
      idempotencyKey: "stable-test-key",
    };
    await createOrder(request, fetchMock);
    const [createUrl, createOptions] = fetchMock.mock.calls[0];
    expect(createUrl).toBe("/api/orders");
    expect(createOptions.headers.get("Content-Type")).toBe("application/json");
    expect(createOptions.headers.get("X-LoomLink-Order")).toBe("1");
    expect(createOptions.headers.has("Authorization")).toBe(false);
    expect(JSON.parse(createOptions.body)).toEqual(request);

    await reportOrderPayment(
      createdOrder.reference,
      {
        amountLak: 250000,
        transferredAt: "2026-11-30T08:00:00.000Z",
        reference: "bank-ref-1",
      },
      fetchMock
    );
    const [, reportOptions] = fetchMock.mock.calls[1];
    expect(reportOptions.headers.get("Content-Type")).toBe("application/json");
    expect(reportOptions.headers.get("X-LoomLink-Order")).toBe("1");
  });

  it("uses a public GET lookup without mutation headers and encodes the reference", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ order: createdOrder }), { status: 200 })
      );
    await getPublicOrder("LL-AAAA/BBBB", fetchMock);
    const [url, options] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/orders/LL-AAAA%2FBBBB");
    expect(options.headers.has("X-LoomLink-Order")).toBe(false);
    expect(options.credentials).toBe("same-origin");
  });

  it("surfaces the backend error code and HTTP status", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: "ORDER_NOT_FOUND" }), {
        status: 404,
      })
    );
    await expect(
      getPublicOrder(createdOrder.reference, fetchMock)
    ).rejects.toMatchObject({
      status: 404,
      code: "ORDER_NOT_FOUND",
    });
  });

  it("reuses the same key and exact payload after a network failure, replacing the key for a changed payload", async () => {
    const storage = memoryStorage();
    const first = savePendingOrderRequest(payload, storage);
    const fetchMock = vi
      .fn()
      .mockRejectedValue(new TypeError("network failed"));
    await expect(createOrder(first, fetchMock)).rejects.toThrow(
      "network failed"
    );
    const retry = savePendingOrderRequest({ ...payload }, storage);
    expect(retry).toEqual(first);
    expect(loadPendingOrderRequest(storage)).toEqual(first);
    expect(storage.getItem(pendingOrderStorageKey)).toContain(
      first.idempotencyKey
    );

    const changed = savePendingOrderRequest(
      { ...payload, customerNote: "Red, large" },
      storage
    );
    expect(changed.idempotencyKey).not.toBe(first.idempotencyKey);
    expect(changed.customerNote).toBe("Red, large");
  });

  it("treats HTTP 200 HTML or incomplete JSON as uncertain and preserves the pending key", async () => {
    const storage = memoryStorage();
    const request = savePendingOrderRequest(payload, storage);
    for (const body of [
      "<html>proxy page</html>",
      JSON.stringify({ order: {} }),
    ]) {
      const fetchMock = vi
        .fn()
        .mockResolvedValue(new Response(body, { status: 200 }));
      await expect(createOrder(request, fetchMock)).rejects.toMatchObject({
        status: 0,
        code: "INVALID_RESPONSE",
      });
      expect(loadPendingOrderRequest(storage)).toEqual(request);
    }
    expect(
      isDefinitiveOrderRejection(new OrderApiError(0, "INVALID_RESPONSE"))
    ).toBe(false);
  });

  it("preserves a pending create request for network, service, timeout, rate-limit, or uncertain non-JSON failures", () => {
    const uncertainErrors: unknown[] = [
      new TypeError("network failed"),
      new OrderApiError(503, "SERVICE_UNAVAILABLE"),
      new OrderApiError(408, "REQUEST_TIMEOUT"),
      new OrderApiError(429, "RATE_LIMITED"),
      new OrderApiError(400, "REQUEST_FAILED"),
    ];

    expect(uncertainErrors.map(isDefinitiveOrderRejection)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });

  it("allows editing after a known 400 validation rejection", () => {
    expect(
      isDefinitiveOrderRejection(
        new OrderApiError(400, "ORDER_VALIDATION_FAILED")
      )
    ).toBe(true);
  });

  it("persists only a valid order reference for lookup after reload", () => {
    const storage = memoryStorage();
    saveLastOrderReference(createdOrder.reference, storage);

    expect(storage.getItem(savedOrderReferenceStorageKey)).toBe(
      createdOrder.reference
    );
    expect(loadLastOrderReference(storage)).toBe(createdOrder.reference);

    saveLastOrderReference("not-an-order-reference", storage);
    expect(loadLastOrderReference(storage)).toBe(createdOrder.reference);
  });
});
