import { afterEach, describe, expect, it, vi } from "vitest";
import { COOKIE_NAME } from "../../../shared/const";
import {
  adminApi,
  fetchAdminOrders,
  reviewAdminPayment,
  updateAdminShipping,
  updateAdminStaffRole,
} from "./adminApi";

afterEach(() => vi.unstubAllGlobals());
describe("Admin API client", () => {
  it("forwards an existing Preview token and custom CSRF header for mutations", async () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => `${COOKIE_NAME}=unit-test-token; Path=/`,
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(JSON.stringify({ product: { id: "p1" } }), { status: 201 })
      );
    vi.stubGlobal("fetch", fetchMock);
    await adminApi("/api/admin/products", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{}",
    });
    const [, options] = fetchMock.mock.calls[0];
    expect(options.credentials).toBe("include");
    expect(options.headers.get("Authorization")).toBe("Bearer unit-test-token");
    expect(options.headers.get("X-LoomLink-Admin")).toBe("1");
  });
  it("keeps cookie authentication when sessionStorage is blocked and does not invent a token", async () => {
    vi.stubGlobal("sessionStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ products: [] })));
    vi.stubGlobal("fetch", fetchMock);
    await adminApi("/api/admin/products");
    const [, options] = fetchMock.mock.calls[0];
    expect(options.credentials).toBe("include");
    expect(options.headers.has("Authorization")).toBe(false);
  });
  it("does not forward a Manus bearer token in local username/password mode", async () => {
    vi.stubGlobal("window", {
      __MANUS_CONFIG__: { authProvider: "username-password" },
    });
    const storage = vi.fn(() => `${COOKIE_NAME}=not-local-token`);
    vi.stubGlobal("sessionStorage", { getItem: storage });
    const request = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ products: [] })));
    vi.stubGlobal("fetch", request);
    await adminApi("/api/admin/products");
    expect(storage).not.toHaveBeenCalled();
    expect(request.mock.calls[0][1].headers.has("Authorization")).toBe(false);
    expect(request.mock.calls[0][1].cache).toBe("no-store");
  });
  it("handles 204 deletion responses without parsing an empty body", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(null, { status: 204 }))
    );
    await expect(
      adminApi("/api/admin/products/p1", { method: "DELETE" })
    ).resolves.toBeUndefined();
  });
  it("exposes status/code rather than pretending forbidden operations succeeded", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ error: "FORBIDDEN" }), { status: 403 })
        )
    );
    await expect(adminApi("/api/admin/products")).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });
  it("serializes order queue search, filters, and pagination as query parameters", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ orders: [], sales: {}, page: 2, hasMore: false })
        )
      );
    vi.stubGlobal("fetch", fetchMock);
    await fetchAdminOrders({
      search: "LL-ABC 123",
      payment: "reported",
      fulfillment: "in_transit_vietnam",
      page: 2,
    });
    const url = new URL(
      fetchMock.mock.calls[0][0] as string,
      "http://localhost"
    );
    expect(url.pathname).toBe("/api/admin/orders");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      search: "LL-ABC 123",
      payment: "reported",
      fulfillment: "in_transit_vietnam",
      page: "2",
    });
  });
  it("sends JSON bodies and the admin CSRF header for guarded mutations", async () => {
    const fetchMock = vi
      .fn()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify({ order: {} })))
      );
    vi.stubGlobal("fetch", fetchMock);
    await reviewAdminPayment("order/a", "rejected", "Amount mismatch");
    await updateAdminShipping("order/a", null, "Clear old quote");
    await updateAdminStaffRole(7, "staff");
    const [paymentCall, shippingCall, staffCall] = fetchMock.mock.calls;
    expect(paymentCall[0]).toBe("/api/admin/orders/order%2Fa/payment");
    expect(paymentCall[1].headers.get("Content-Type")).toBe("application/json");
    expect(paymentCall[1].headers.get("X-LoomLink-Admin")).toBe("1");
    expect(JSON.parse(paymentCall[1].body)).toEqual({
      decision: "rejected",
      note: "Amount mismatch",
    });
    expect(JSON.parse(shippingCall[1].body)).toEqual({
      shippingLak: null,
      note: "Clear old quote",
    });
    expect(staffCall[0]).toBe("/api/admin/staff/7");
    expect(JSON.parse(staffCall[1].body)).toEqual({ role: "staff" });
  });
});
