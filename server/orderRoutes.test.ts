import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import express from "express";
import { sdk, type AuthenticatedUser } from "./_core/sdk";
import {
  resetOrderRateLimitsForTests,
  registerOrderRoutes,
} from "./orderRoutes";

const repo = vi.hoisted(() => ({
  createOrder: vi.fn(),
  getPublicOrder: vi.fn(),
  reportPayment: vi.fn(),
  listAdminOrders: vi.fn(),
  getAdminOrder: vi.fn(),
  decidePayment: vi.fn(),
  advanceFulfillment: vi.fn(),
  updateShipping: vi.fn(),
  listStaff: vi.fn(),
  changeStaffRole: vi.fn(),
}));
vi.mock("./orderRepository", () => repo);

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
  repo.reportPayment.mockResolvedValue({ order: fakePublicOrder });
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
