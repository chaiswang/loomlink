import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createServer, type Server } from "node:http";
import express from "express";
import { sdk, type AuthenticatedUser } from "./_core/sdk";
import type { AdminPermission } from "../shared/adminPermissions";
import { LocalAdminError } from "./localAdminRepository";
const repo = vi.hoisted(() => ({
  listAdminProducts: vi.fn(),
  createProduct: vi.fn(),
  updateProduct: vi.fn(),
  softDeleteProduct: vi.fn(),
  listAdminOrders: vi.fn(),
  listStaff: vi.fn(),
  changeStaffRole: vi.fn(),
  getAdminOrder: vi.fn(),
  getPaymentSlipMetadata: vi.fn(),
  decidePayment: vi.fn(),
  advanceFulfillment: vi.fn(),
  updateShipping: vi.fn(),
  createOrder: vi.fn(),
  getPublicOrder: vi.fn(),
  assertPaymentReportable: vi.fn(),
  reportPayment: vi.fn(),
}));
vi.mock("./productRepository", () => repo);
vi.mock("./orderRepository", () => repo);
import { registerProductRoutes } from "./productRoutes";
import { registerOrderRoutes } from "./orderRoutes";
let server: Server;
let base: string;
function identity(permissions: AdminPermission[], extra = {}) {
  vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({
    id: 1,
    role: "admin",
    openId: "test-only-local",
    localAdmin: {
      username: "unit-only",
      isSuperAdmin: false,
      mustChangePassword: false,
      permissions,
      ...extra,
    },
  } as AuthenticatedUser);
}
beforeEach(async () => {
  vi.stubEnv("MARKETMATE_AUTH_PROVIDER", "username-password");
  vi.stubEnv("MARKETMATE_BASE_PATH", "/marketmate-stage2");
  vi.stubEnv("MARKETMATE_PUBLIC_ORIGIN", "https://marketmate.la");
  vi.clearAllMocks();
  repo.listAdminProducts.mockResolvedValue([]);
  repo.listAdminOrders.mockResolvedValue({ orders: [] });
  const app = express();
  registerProductRoutes(app);
  registerOrderRoutes(app);
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise<void>(r => server.close(() => r()));
});
describe("backend local permission matrix without live data", () => {
  it("preserves local session-expiry versus unavailable status codes", async () => {
    const authenticate = vi.spyOn(sdk, "authenticateRequest");
    for (const [status, code] of [
      [401, "AUTHENTICATION_REQUIRED"],
      [503, "AUTHENTICATION_UNAVAILABLE"],
    ] as const) {
      authenticate.mockRejectedValue(new LocalAdminError(status, code));
      for (const path of ["/api/admin/products", "/api/admin/orders"]) {
        const response = await fetch(base + path);
        expect(response.status).toBe(status);
        expect(await response.json()).toEqual({ error: code });
      }
    }
    expect(repo.listAdminProducts).not.toHaveBeenCalled();
    expect(repo.listAdminOrders).not.toHaveBeenCalled();
  });
  it("allows product view but denies every mutation before parsing or storage", async () => {
    identity(["products.view"]);
    expect((await fetch(base + "/api/admin/products")).status).toBe(200);
    for (const [path, method] of [
      ["/api/admin/products", "POST"],
      ["/api/admin/products/00000000-0000-4000-8000-000000000001", "PATCH"],
      ["/api/admin/products/00000000-0000-4000-8000-000000000001", "DELETE"],
      ["/api/admin/product-images", "POST"],
    ]) {
      const response = await fetch(base + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-LoomLink-Admin": "1",
          Origin: "https://marketmate.la",
        },
        body: method === "DELETE" ? undefined : "{bad",
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "PERMISSION_DENIED" });
    }
    expect(repo.createProduct).not.toHaveBeenCalled();
    expect(repo.softDeleteProduct).not.toHaveBeenCalled();
  });
  it("allows order reads but denies manage and legacy staff role-management bypass", async () => {
    identity(["orders.view", "users.view", "users.edit"]);
    expect((await fetch(base + "/api/admin/orders")).status).toBe(200);
    for (const [path, method] of [
      [
        "/api/admin/orders/00000000-0000-4000-8000-000000000001/payment",
        "POST",
      ],
      [
        "/api/admin/orders/00000000-0000-4000-8000-000000000001/fulfillment",
        "POST",
      ],
      [
        "/api/admin/orders/00000000-0000-4000-8000-000000000001/shipping",
        "PATCH",
      ],
      ["/api/admin/staff", "GET"],
      ["/api/admin/staff/2", "PATCH"],
    ]) {
      expect((await fetch(base + path, { method })).status).toBe(403);
    }
    expect(repo.decidePayment).not.toHaveBeenCalled();
    expect(repo.changeStaffRole).not.toHaveBeenCalled();
  });
  it("does not trust legacy admin role or temporary-password Super Admin in local mode", async () => {
    vi.spyOn(sdk, "authenticateRequest").mockResolvedValue({
      role: "admin",
    } as AuthenticatedUser);
    expect((await fetch(base + "/api/admin/products")).status).toBe(403);
    identity([], { isSuperAdmin: true, mustChangePassword: true });
    expect((await fetch(base + "/api/admin/products")).status).toBe(403);
    expect((await fetch(base + "/api/admin/orders")).status).toBe(403);
  });
  it("requires exact HTTPS origin in addition to custom mutation header", async () => {
    identity([
      "products.view",
      "products.create",
      "orders.view",
      "orders.manage",
    ]);
    for (const origin of ["https://evil.example", "null", ""]) {
      const response = await fetch(base + "/api/admin/products", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-LoomLink-Admin": "1",
          Origin: origin,
        },
        body: "{bad",
      });
      expect(response.status).toBe(403);
      expect(await response.json()).toEqual({ error: "CSRF_REQUIRED" });
    }
    const good = await fetch(base + "/api/admin/products", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-LoomLink-Admin": "1",
        Origin: "https://marketmate.la",
      },
      body: "{bad",
    });
    expect(good.status).toBe(400);
    expect(repo.createProduct).not.toHaveBeenCalled();
  });
});
