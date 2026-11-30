import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import express from "express";
import { HttpError } from "../shared/_core/errors";
import { sdk, type AuthenticatedUser } from "./_core/sdk";
import { OrderApiError } from "./orderValidation";
import {
  resetOrderRateLimitsForTests,
  registerOrderRoutes,
} from "./orderRoutes";

const repo = vi.hoisted(() => ({
  createOrder: vi.fn(),
  getPublicOrder: vi.fn(),
  assertPaymentReportable: vi.fn(),
  reportPayment: vi.fn(),
  listAdminOrders: vi.fn(),
  getAdminOrder: vi.fn(),
  getPaymentSlipMetadata: vi.fn(),
  decidePayment: vi.fn(),
  advanceFulfillment: vi.fn(),
  updateShipping: vi.fn(),
  listStaff: vi.fn(),
  changeStaffRole: vi.fn(),
}));
vi.mock("./orderRepository", () => repo);
const slipService = vi.hoisted(() => ({
  uploadPaymentSlip: vi.fn(),
  getPaymentSlipImage: vi.fn(),
}));
vi.mock("./paymentSlips", () => slipService);

let server: Server;
let baseUrl: string;
const fakePublicOrder = {
  reference: `LL-${"A".repeat(32)}`,
  paymentState: "unpaid",
  fulfillmentState: "pending",
  subtotalLak: 1200,
  shippingLak: null,
  itemCount: 1,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
  events: [],
};

beforeEach(async () => {
  resetOrderRateLimitsForTests();
  vi.clearAllMocks();
  repo.createOrder.mockResolvedValue({ order: fakePublicOrder, created: true });
  repo.assertPaymentReportable.mockResolvedValue(
    "00000000-0000-4000-8000-000000000002"
  );
  repo.reportPayment.mockResolvedValue({ order: fakePublicOrder });
  repo.getPaymentSlipMetadata.mockResolvedValue({
    orderId: "00000000-0000-4000-8000-000000000002",
    slip: {
      key: "private/payment-slips/00000000-0000-4000-8000-000000000001_abcdef12.bin",
      mimeType: "image/png",
      sizeBytes: 4,
    },
  });
  slipService.uploadPaymentSlip.mockResolvedValue({
    key: "private/payment-slips/00000000-0000-4000-8000-000000000001_abcdef12.bin",
    mimeType: "image/png",
    sizeBytes: 4,
  });
  slipService.getPaymentSlipImage.mockResolvedValue({
    mimeType: "image/png",
    data: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
  });
  repo.listAdminOrders.mockResolvedValue({
    orders: [],
    sales: {
      totalOrders: 0,
      verifiedOrders: 0,
      verifiedProductSalesLak: 0,
      quotedShippingLak: 0,
    },
    page: 1,
    hasMore: false,
  });
  repo.listStaff.mockResolvedValue([]);
  repo.getPublicOrder.mockResolvedValue(fakePublicOrder);
  const app = express();
  registerOrderRoutes(app);
  server = createServer(app);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (!address || typeof address === "string")
    throw new Error("Test server did not bind a port");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterEach(async () => {
  vi.restoreAllMocks();
  server.closeAllConnections();
  await new Promise<void>(resolve => server.close(() => resolve()));
});

const validBody = JSON.stringify({
  idempotencyKey: "00000000-0000-4000-8000-000000000003",
  language: "lo",
  customerName: "Kham",
  contact: "123",
  deliveryAddress: "Vientiane",
  items: [{ productId: "00000000-0000-4000-8000-000000000001", quantity: 1 }],
});

function authenticated(role: "user" | "staff" | "admin") {
  vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({
    role,
    openId: `test-${role}`,
  } as AuthenticatedUser);
}

describe("manual order route guards", () => {
  it("requires the public mutation header before parsing malformed JSON", async () => {
    const response = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{invalid",
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "CSRF_HEADER_REQUIRED" });
    expect(repo.createOrder).not.toHaveBeenCalled();
  });

  it("accepts JSON mutations only with the existing order CSRF header", async () => {
    const form = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "X-LoomLink-Order": "1" },
      body: validBody,
    });
    expect(form.status).toBe(415);
    const malformed = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-LoomLink-Order": "1" },
      body: "{invalid",
    });
    expect(malformed.status).toBe(400);
    expect(await malformed.json()).toEqual({ error: "INVALID_JSON" });
  });

  it("requires Staff/Admin for order queues and Admin alone for staff accounts", async () => {
    authenticated("user");
    const deniedOrders = await fetch(`${baseUrl}/api/admin/orders`);
    expect(deniedOrders.status).toBe(403);
    expect(await deniedOrders.json()).toEqual({ error: "STAFF_REQUIRED" });
    const deniedStaff = await fetch(`${baseUrl}/api/admin/staff`);
    expect(deniedStaff.status).toBe(403);
    expect(await deniedStaff.json()).toEqual({ error: "ADMIN_REQUIRED" });

    authenticated("staff");
    expect((await fetch(`${baseUrl}/api/admin/orders`)).status).toBe(200);
    expect((await fetch(`${baseUrl}/api/admin/staff`)).status).toBe(403);
    authenticated("admin");
    expect((await fetch(`${baseUrl}/api/admin/staff`)).status).toBe(200);
    const invalidSearch = await fetch(`${baseUrl}/api/admin/staff?search[]=x`);
    expect(invalidSearch.status).toBe(400);
    expect(await invalidSearch.json()).toEqual({ error: "INVALID_SEARCH" });
  });

  it("enforces admin mutation CSRF before parsing a protected request body", async () => {
    authenticated("admin");
    const response = await fetch(
      `${baseUrl}/api/admin/orders/00000000-0000-4000-8000-000000000002/payment`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{invalid",
      }
    );
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "CSRF_HEADER_REQUIRED" });
  });

  it("checks order eligibility before decoding or storing an uploaded slip", async () => {
    const reference = `LL-${"A".repeat(32)}`;
    const response = await fetch(
      `${baseUrl}/api/orders/${reference}/payment-report`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LoomLink-Order": "1",
        },
        body: JSON.stringify({
          amountLak: 1200,
          transferredAt: "2026-01-01",
          slip: { mimeType: "image/png", base64: "eA==" },
        }),
      }
    );
    expect(response.status).toBe(200);
    expect(repo.assertPaymentReportable).toHaveBeenCalledWith(reference);
    expect(slipService.uploadPaymentSlip).toHaveBeenCalledWith(
      { mimeType: "image/png", base64: "eA==" },
      "00000000-0000-4000-8000-000000000002"
    );
    expect(
      repo.assertPaymentReportable.mock.invocationCallOrder[0]
    ).toBeLessThan(slipService.uploadPaymentSlip.mock.invocationCallOrder[0]);
    expect(
      slipService.uploadPaymentSlip.mock.invocationCallOrder[0]
    ).toBeLessThan(repo.reportPayment.mock.invocationCallOrder[0]);
    expect(repo.reportPayment).toHaveBeenCalledWith(
      reference,
      {
        amountLak: 1200,
        transferredAt: "2026-01-01T00:00:00.000Z",
        note: "",
      },
      expect.objectContaining({
        key: expect.stringContaining("private/payment-slips/"),
      })
    );
  });

  it("does not upload for reported, verified, or nonexistent orders", async () => {
    const reference = `LL-${"A".repeat(32)}`;
    const cases = [
      { status: 409, code: "PAYMENT_ALREADY_REPORTED" },
      { status: 409, code: "PAYMENT_ALREADY_VERIFIED" },
      { status: 404, code: "ORDER_NOT_FOUND" },
    ];
    for (const expected of cases) {
      repo.assertPaymentReportable.mockRejectedValueOnce(
        new OrderApiError(expected.status, expected.code)
      );
      const response = await fetch(
        `${baseUrl}/api/orders/${reference}/payment-report`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LoomLink-Order": "1",
          },
          body: JSON.stringify({
            amountLak: 1200,
            transferredAt: "2026-01-01",
            slip: { mimeType: "image/png", base64: "eA==" },
          }),
        }
      );
      expect(response.status).toBe(expected.status);
      expect(await response.json()).toEqual({ error: expected.code });
    }
    expect(slipService.uploadPaymentSlip).not.toHaveBeenCalled();
    expect(repo.reportPayment).not.toHaveBeenCalled();
  });

  it("uses the 8 MiB parser only for payment reports", async () => {
    const reference = `LL-${"A".repeat(32)}`;
    const report = await fetch(
      `${baseUrl}/api/orders/${reference}/payment-report`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LoomLink-Order": "1",
        },
        body: JSON.stringify({
          amountLak: 1200,
          transferredAt: "2026-01-01",
          slip: { mimeType: "image/png", base64: "A".repeat(300_000) },
        }),
      }
    );
    expect(report.status).toBe(200);
    const tooLargeCreate = await fetch(`${baseUrl}/api/orders`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-LoomLink-Order": "1",
      },
      body: "x".repeat(300_000),
    });
    expect(tooLargeCreate.status).toBe(413);
    expect(await tooLargeCreate.json()).toEqual({ error: "REQUEST_TOO_LARGE" });
  });

  it("authenticates before any slip lookup and denies non-staff sessions", async () => {
    vi.spyOn(sdk, "authenticateRequest").mockRejectedValue(
      new HttpError(403, "Invalid session cookie")
    );
    const url = `${baseUrl}/api/admin/orders/00000000-0000-4000-8000-000000000002/payment-slip`;
    const unauthenticated = await fetch(url);
    expect(unauthenticated.status).toBe(401);
    expect(await unauthenticated.json()).toEqual({
      error: "AUTHENTICATION_REQUIRED",
    });

    authenticated("user");
    const denied = await fetch(url);
    expect(denied.status).toBe(403);
    expect(await denied.json()).toEqual({ error: "STAFF_REQUIRED" });
    expect(repo.getPaymentSlipMetadata).not.toHaveBeenCalled();
    expect(slipService.getPaymentSlipImage).not.toHaveBeenCalled();
  });

  it("serves only the requested order’s authenticated image as a private binary response", async () => {
    authenticated("staff");
    const id = "00000000-0000-4000-8000-000000000002";
    const response = await fetch(
      `${baseUrl}/api/admin/orders/${id}/payment-slip`
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("image/png");
    expect(response.headers.get("cache-control")).toContain("private");
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-disposition")).toBe(
      'inline; filename="payment-slip.png"'
    );
    expect(Buffer.from(await response.arrayBuffer())).toEqual(
      Buffer.from([0x89, 0x50, 0x4e, 0x47])
    );
    expect(repo.getPaymentSlipMetadata).toHaveBeenCalledWith(id);
    expect(slipService.getPaymentSlipImage).toHaveBeenCalledWith(
      expect.objectContaining({
        key: expect.stringContaining("private/payment-slips/"),
      }),
      id
    );
  });

  it("applies a bounded per-IP create burst limit without trusting forwarded headers", async () => {
    const responses = [];
    for (let i = 0; i < 11; i++) {
      responses.push(
        await fetch(`${baseUrl}/api/orders`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-LoomLink-Order": "1",
            "X-Forwarded-For": `198.51.100.${i}`,
          },
          body: validBody,
        })
      );
    }
    expect(
      responses.slice(0, 10).every(response => response.status === 201)
    ).toBe(true);
    expect(responses[10].status).toBe(429);
    expect(repo.createOrder).toHaveBeenCalledTimes(10);
  });
});
