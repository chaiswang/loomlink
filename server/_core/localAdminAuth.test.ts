import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const repositoryMocks = vi.hoisted(() => {
  class MockLocalAdminError extends Error {
    constructor(public status: number, public code: string) {
      super(code);
    }
  }
  return {
    MockLocalAdminError,
    getActiveLocalAdminByOpenId: vi.fn(),
    revokeLocalAdminSession: vi.fn(),
  };
});

vi.mock("../localAdminRepository", () => ({
  LocalAdminError: repositoryMocks.MockLocalAdminError,
  getActiveLocalAdminByOpenId: repositoryMocks.getActiveLocalAdminByOpenId,
  revokeLocalAdminSession: repositoryMocks.revokeLocalAdminSession,
}));

import {
  LOCAL_ADMIN_SESSION_COOKIE,
  authenticateLocalAdminRequest,
  clearLocalAdminSessionCookie,
  getLocalAdminRuntimeConfig,
  getLocalAdminSessionClaims,
  isLocalAdminMode,
  logoutLocalAdminSession,
  setLocalAdminSessionCookie,
  signLocalAdminSession,
} from "./localAdminAuth";

const ENV_KEYS = [
  "MARKETMATE_AUTH_PROVIDER",
  "MARKETMATE_BASE_PATH",
  "MARKETMATE_PUBLIC_ORIGIN",
  "MARKETMATE_DEPLOYMENT_TARGET",
  "MARKETMATE_ENV",
  "DATABASE_URL",
  "DRIZZLE_DATABASE_URL",
  "MANUS_JWT_SECRET",
  "APP_ADMIN_SESSION_SECRET",
  "APP_ADMIN_SETUP_TOKEN",
] as const;
const previous = new Map<string, string | undefined>();

function setValidEnvironment() {
  delete process.env.MARKETMATE_DEPLOYMENT_TARGET;
  delete process.env.MARKETMATE_ENV;
  delete process.env.DRIZZLE_DATABASE_URL;
  delete process.env.MANUS_JWT_SECRET;
  process.env.MARKETMATE_AUTH_PROVIDER = "username-password";
  process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";
  process.env.MARKETMATE_PUBLIC_ORIGIN = "https://marketmate.example";
  process.env.DATABASE_URL =
    "mysql://stage_user:db-password-that-is-never-used-by-app-123456@db.invalid/ztcpszw1_marketmate_stage";
  process.env.APP_ADMIN_SESSION_SECRET = "session-secret-not-database-password-123456";
  process.env.APP_ADMIN_SETUP_TOKEN = "one-time-setup-token-never-published-123456";
}

beforeEach(() => {
  for (const key of ENV_KEYS) previous.set(key, process.env[key]);
  setValidEnvironment();
  vi.clearAllMocks();
});

afterEach(() => {
  for (const [key, value] of previous) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  previous.clear();
});

describe("Stage2 local administrator runtime gate", () => {
  it("activates only username-password on the exact Stage2 base path", () => {
    expect(isLocalAdminMode()).toBe(true);
    expect(getLocalAdminRuntimeConfig()).toMatchObject({
      publicOrigin: "https://marketmate.example",
    });
    process.env.MARKETMATE_AUTH_PROVIDER = "manus";
    expect(isLocalAdminMode()).toBe(false);
  });

  it("fails closed when the local provider is mounted outside Stage2", () => {
    process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2/other";
    expect(() => isLocalAdminMode()).toThrow(/only permitted at \/marketmate-stage2/);
    expect(() => getLocalAdminRuntimeConfig()).toThrow(/only permitted at \/marketmate-stage2/);
  });

  it.each([
    ["wrong database name", "DATABASE_URL", "mysql://stage_user:pw@db.invalid/production"],
    ["production-like database name", "DATABASE_URL", "mysql://stage_user:pw@db.invalid/ztcpszw1_marketmate_prod"],
    ["insecure origin", "MARKETMATE_PUBLIC_ORIGIN", "http://marketmate.example"],
    ["short session secret", "APP_ADMIN_SESSION_SECRET", "short"],
    ["short setup token", "APP_ADMIN_SETUP_TOKEN", "short"],
    ["reused database password", "APP_ADMIN_SESSION_SECRET", "db-password-that-is-never-used-by-app-123456"],
    ["production marker", "MARKETMATE_DEPLOYMENT_TARGET", "live"],
  ])("returns unavailable configuration for %s", (_label, key, value) => {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
    expect(getLocalAdminRuntimeConfig()).toBeNull();
  });

  it("does not accept identical session and setup secrets", () => {
    process.env.APP_ADMIN_SETUP_TOKEN = process.env.APP_ADMIN_SESSION_SECRET;
    expect(getLocalAdminRuntimeConfig()).toBeNull();
  });

  it("does not reuse the legacy Manus session secret", () => {
    process.env.MANUS_JWT_SECRET = process.env.APP_ADMIN_SESSION_SECRET;
    expect(getLocalAdminRuntimeConfig()).toBeNull();
  });
});

describe("signed Stage2 admin session", () => {
  it("binds a signed token to issuer, audience, type version, subject, session version, and eight-hour expiry", async () => {
    const token = await signLocalAdminSession("local-admin:test-user", 7);
    const claims = await getLocalAdminSessionClaims({
      headers: { cookie: `${LOCAL_ADMIN_SESSION_COOKIE}=${token}` },
    } as Request);
    expect(claims).toEqual({ openId: "local-admin:test-user", sessionVersion: 7 });
    expect(token).not.toContain("session-secret-not-database-password");

    const changed = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
    expect(await getLocalAdminSessionClaims({
      headers: { cookie: `${LOCAL_ADMIN_SESSION_COOKIE}=${changed}` },
    } as Request)).toBeNull();
  });

  it("looks up the account live and rejects disabled or version-mismatched sessions", async () => {
    const token = await signLocalAdminSession("local-admin:live-user", 3);
    const req = { headers: { cookie: `${LOCAL_ADMIN_SESSION_COOKIE}=${token}` } } as Request;
    const user = {
      id: 12,
      openId: "local-admin:live-user",
      name: "Current Name",
      email: null,
      loginMethod: "local-password",
      role: "staff",
      createdAt: new Date(),
      updatedAt: new Date(),
      lastSignedIn: new Date(),
      localAdmin: {
        username: "operator_1",
        isSuperAdmin: false,
        permissions: ["orders.view"],
        mustChangePassword: false,
      },
    };
    repositoryMocks.getActiveLocalAdminByOpenId.mockResolvedValueOnce({
      user,
      account: { sessionVersion: 3 },
      localAdmin: user.localAdmin,
    });
    await expect(authenticateLocalAdminRequest(req)).resolves.toMatchObject({
      openId: "local-admin:live-user",
      localAdmin: { username: "operator_1" },
    });

    repositoryMocks.getActiveLocalAdminByOpenId.mockResolvedValueOnce({
      user,
      account: { sessionVersion: 4 },
      localAdmin: user.localAdmin,
    });
    await expect(authenticateLocalAdminRequest(req)).rejects.toMatchObject({
      status: 401,
      code: "AUTHENTICATION_REQUIRED",
    });
  });

  it("sets only the secure, HttpOnly, same-site-none, base-path-scoped session cookie and clears it on logout", async () => {
    let cookieName = "";
    let cookieValue = "";
    let cookieOptions: Record<string, unknown> = {};
    const res = {
      cookie(name: string, value: string, options: Record<string, unknown>) {
        cookieName = name;
        cookieValue = value;
        cookieOptions = options;
      },
      clearCookie: vi.fn(),
    } as unknown as Response;
    await setLocalAdminSessionCookie(res, "local-admin:cookie-test", 1);
    expect(cookieName).toBe(LOCAL_ADMIN_SESSION_COOKIE);
    expect(cookieValue).toContain(".");
    expect(cookieOptions).toMatchObject({
      httpOnly: true,
      secure: true,
      sameSite: "none",
      path: "/marketmate-stage2/",
      maxAge: 8 * 60 * 60 * 1000,
    });
    clearLocalAdminSessionCookie({} as Request, res);
    expect(res.clearCookie).toHaveBeenCalledWith(
      LOCAL_ADMIN_SESSION_COOKIE,
      expect.objectContaining({ path: "/marketmate-stage2/", maxAge: -1 }),
    );
  });

  it("revokes before clearing the presented session on the dedicated logout path", async () => {
    const token = await signLocalAdminSession("local-admin:logout-test", 11);
    const req = { headers: { cookie: `${LOCAL_ADMIN_SESSION_COOKIE}=${token}` } } as Request;
    const res = { clearCookie: vi.fn() } as unknown as Response;
    await logoutLocalAdminSession(req, res);
    expect(repositoryMocks.revokeLocalAdminSession).toHaveBeenCalledWith(
      "local-admin:logout-test",
      11,
    );
    expect(res.clearCookie).toHaveBeenCalledTimes(2);
  });
});
