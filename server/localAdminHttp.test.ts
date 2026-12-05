import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
const repo = vi.hoisted(() => ({
  authenticateLocalAdmin: vi.fn(),
  changeLocalAdminPassword: vi.fn(),
  createInitialLocalAdmin: vi.fn(),
  createLocalAdminAccount: vi.fn(),
  disableLocalAdminAccount: vi.fn(),
  getLocalAdminSetupStatus: vi.fn(),
  listLocalAdminAccounts: vi.fn(),
  patchLocalAdminAccount: vi.fn(),
  revokeLocalAdminSession: vi.fn(),
  getActiveLocalAdminByOpenId: vi.fn(),
}));
vi.mock("./localAdminRepository", () => ({
  ...repo,
  LocalAdminError: class extends Error {
    constructor(
      public status: number,
      public code: string
    ) {
      super(code);
    }
  },
}));
import {
  registerLocalAdminRoutes,
  resetLocalAdminRateLimitsForTests,
} from "./localAdminRoutes";
import {
  LOCAL_ADMIN_SESSION_COOKIE,
  LOCAL_ADMIN_CSRF_COOKIE,
} from "./_core/localAdminAuth";
let server: Server;
let base: string;
beforeEach(async () => {
  vi.clearAllMocks();
  resetLocalAdminRateLimitsForTests();
  for (const [key, value] of Object.entries({
    MARKETMATE_AUTH_PROVIDER: "username-password",
    MARKETMATE_BASE_PATH: "/marketmate-stage2",
    DATABASE_URL:
      "mysql://unit:fake-db-password@127.0.0.1:1/ztcpszw1_marketmate_stage",
    DRIZZLE_DATABASE_URL: "",
    APP_ADMIN_SESSION_SECRET: "test-session-" + "x".repeat(40),
    APP_ADMIN_SETUP_TOKEN: "test-setup-" + "y".repeat(40),
    MARKETMATE_PUBLIC_ORIGIN: "https://marketmate.la",
    MARKETMATE_DEPLOYMENT_TARGET: "",
    MARKETMATE_ENV: "",
  }))
    vi.stubEnv(key, value);
  repo.getLocalAdminSetupStatus.mockResolvedValue({
    setupRequired: true,
    username: "ztcpszw1_mangostorelao",
  });
  repo.authenticateLocalAdmin.mockResolvedValue({
    user: { openId: "local-admin:unit" },
    account: {
      sessionVersion: 3,
      mustChangePassword: false,
      passwordHash: "PRIVATE_HASH_DO_NOT_RETURN",
    },
  });
  const app = express();
  registerLocalAdminRoutes(app);
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
});
afterEach(async () => {
  vi.unstubAllEnvs();
  server.closeAllConnections();
  await new Promise<void>(r => server.close(() => r()));
});
async function csrf() {
  const response = await fetch(base + "/api/auth/local/csrf");
  const { csrfToken } = await response.json();
  return {
    "Content-Type": "application/json",
    "X-MarketMate-Auth": "1",
    "X-CSRF-Token": csrfToken,
    Origin: "https://marketmate.la",
    Cookie: `${LOCAL_ADMIN_CSRF_COOKIE}=${csrfToken}`,
  };
}
describe("local auth HTTP boundaries (mock persistence only)", () => {
  it("rejects CSRF before parsing or invoking credentials and hides runtime secrets", async () => {
    const response = await fetch(base + "/api/auth/local/login", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{malformed",
    });
    expect(response.status).toBe(403);
    expect(await response.json()).toEqual({ error: "CSRF_REQUIRED" });
    expect(repo.authenticateLocalAdmin).not.toHaveBeenCalled();
    const status = await fetch(base + "/api/auth/local/status");
    const text = await status.text();
    expect(text).not.toContain("test-session");
    expect(text).not.toContain("test-setup");
    expect(status.headers.get("cache-control")).toBe("no-store");
  });
  it("issues a scoped HttpOnly Secure cookie and never returns a token/hash in JSON", async () => {
    const headers = await csrf();
    const response = await fetch(base + "/api/auth/local/login", {
      method: "POST",
      headers,
      body: JSON.stringify({
        username: "unit-user",
        password: "fake-test-password-123",
      }),
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({
      ok: true,
      mustChangePassword: false,
    });
    const cookie = response.headers.get("set-cookie")!;
    expect(cookie).toContain(LOCAL_ADMIN_SESSION_COOKIE + "=");
    expect(cookie).toContain("Path=/marketmate-stage2/");
    expect(cookie).toContain("HttpOnly");
    expect(cookie).toContain("Secure");
    expect(cookie).toContain("SameSite=None");
    expect(repo.authenticateLocalAdmin).toHaveBeenCalledWith(
      "unit-user",
      "fake-test-password-123"
    );
  });
  it("does not use read/CSRF requests to exhaust the credential-attempt bucket", async () => {
    for (let i = 0; i < 35; i++)
      expect((await fetch(base + "/api/auth/local/status")).status).toBe(200);
    const headers = await csrf();
    repo.authenticateLocalAdmin.mockResolvedValue(null);
    for (let i = 0; i < 30; i++)
      expect(
        (
          await fetch(base + "/api/auth/local/login", {
            method: "POST",
            headers,
            body: JSON.stringify({
              username: "unit-user",
              password: "wrong-test-password",
            }),
          })
        ).status
      ).toBe(401);
    expect(
      (
        await fetch(base + "/api/auth/local/login", {
          method: "POST",
          headers,
          body: JSON.stringify({
            username: "unit-user",
            password: "wrong-test-password",
          }),
        })
      ).status
    ).toBe(429);
    expect(repo.authenticateLocalAdmin).toHaveBeenCalledTimes(30);
  });
  it("fails closed on missing runtime secret without reaching the repository", async () => {
    vi.stubEnv("APP_ADMIN_SESSION_SECRET", "");
    const response = await fetch(base + "/api/auth/local/status");
    expect(response.status).toBe(503);
    expect(repo.getLocalAdminSetupStatus).not.toHaveBeenCalled();
  });
});
