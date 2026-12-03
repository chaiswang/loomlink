import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request } from "express";

const adminMocks = vi.hoisted(() => ({
  cert: vi.fn((account: unknown) => ({ credential: account })),
  initializeApp: vi.fn(() => ({ name: "mock-firebase-app" })),
  getAuth: vi.fn(),
  verifySessionCookie: vi.fn(),
  getUserByOpenId: vi.fn(),
  upsertUser: vi.fn(),
}));

vi.mock("firebase-admin/app", () => ({
  cert: adminMocks.cert,
  initializeApp: adminMocks.initializeApp,
}));
vi.mock("firebase-admin/auth", () => ({ getAuth: adminMocks.getAuth }));
vi.mock("../db", () => ({
  getUserByOpenId: adminMocks.getUserByOpenId,
  upsertUser: adminMocks.upsertUser,
}));

const ENV_KEYS = [
  "MARKETMATE_AUTH_PROVIDER",
  "MARKETMATE_BASE_PATH",
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
  "FIREBASE_AUTH_EMULATOR_HOST",
  "GOOGLE_APPLICATION_CREDENTIALS",
] as const;
const originalEnvironment = new Map<string, string | undefined>();

async function loadModule() {
  vi.resetModules();
  return import("./firebaseAuth");
}

function setActiveConfig() {
  process.env.MARKETMATE_AUTH_PROVIDER = "firebase-password";
  process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";
  process.env.FIREBASE_PROJECT_ID = "marketmate-stage2-project";
  process.env.FIREBASE_CLIENT_EMAIL =
    "firebase-admin@marketmate-stage2-project.iam.gserviceaccount.com";
  process.env.FIREBASE_PRIVATE_KEY = "first-line\\nsecond-line";
  delete process.env.FIREBASE_AUTH_EMULATOR_HOST;
  delete process.env.GOOGLE_APPLICATION_CREDENTIALS;
}

function makeUser(role: "user" | "staff" | "admin" = "user") {
  const now = new Date();
  return {
    id: 41,
    openId: "firebase:database-key",
    email: "verified@example.com",
    name: "Provisioned Firebase User",
    loginMethod: "firebase-password",
    role,
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
  };
}

function requestWithSessionCookie(cookieName: string): Request {
  return {
    headers: {
      cookie: `${cookieName}=valid-firebase-session; marketmate_session=manus-session`,
      authorization: "Bearer manus-session",
    },
  } as Request;
}

beforeEach(() => {
  for (const key of ENV_KEYS) originalEnvironment.set(key, process.env[key]);
  setActiveConfig();
  vi.clearAllMocks();
  adminMocks.initializeApp.mockReturnValue({ name: "mock-firebase-app" });
  adminMocks.verifySessionCookie.mockResolvedValue({
    uid: "immutable-firebase-uid",
    email: "verified@example.com",
    email_verified: true,
    firebase: { sign_in_provider: "password" },
  });
  adminMocks.getAuth.mockReturnValue({
    verifySessionCookie: adminMocks.verifySessionCookie,
  });
  adminMocks.getUserByOpenId.mockResolvedValue(makeUser());
});

afterEach(() => {
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originalEnvironment.clear();
  vi.resetModules();
});

describe("Firebase password staging authentication", () => {
  it("enables only the exact staging provider combination and fails closed elsewhere", async () => {
    const auth = await loadModule();
    expect(auth.isFirebasePasswordMode()).toBe(true);

    process.env.MARKETMATE_AUTH_PROVIDER = "manus";
    expect(auth.isFirebasePasswordMode()).toBe(false);
    process.env.MARKETMATE_AUTH_PROVIDER = "firebase-password";
    process.env.MARKETMATE_BASE_PATH = "/production";
    expect(() => auth.isFirebasePasswordMode()).toThrow(
      "firebase-password authentication is only permitted at /marketmate-stage2"
    );
  });

  it("uses a stable domain-separated Firebase UID hash that fits the users.openId column", async () => {
    const auth = await loadModule();
    const first = auth.firebaseUserOpenId("project-a", "uid-a");
    expect(first).toMatch(/^firebase:[a-f0-9]{48}$/);
    expect(auth.firebaseUserOpenId("project-a", "uid-a")).toBe(first);
    expect(auth.firebaseUserOpenId("project-b", "uid-a")).not.toBe(first);
    expect(auth.firebaseUserOpenId("project-a", "uid-b")).not.toBe(first);
  });

  it("initializes a named Admin app using only explicit service account config", async () => {
    const auth = await loadModule();
    process.env.GOOGLE_APPLICATION_CREDENTIALS = "/ignored/adc.json";

    await auth.getFirebaseAdminAuth();

    expect(adminMocks.cert).toHaveBeenCalledWith({
      projectId: "marketmate-stage2-project",
      clientEmail:
        "firebase-admin@marketmate-stage2-project.iam.gserviceaccount.com",
      privateKey: "first-line\nsecond-line",
    });
    expect(adminMocks.initializeApp).toHaveBeenCalledWith(
      expect.objectContaining({ projectId: "marketmate-stage2-project" }),
      "marketmate-firebase-password-marketmate-stage2"
    );
    expect(adminMocks.getAuth).toHaveBeenCalledTimes(1);
  });

  it("does not fall back to GOOGLE_APPLICATION_CREDENTIALS or an emulator", async () => {
    const auth = await loadModule();
    delete process.env.FIREBASE_PROJECT_ID;
    delete process.env.FIREBASE_CLIENT_EMAIL;
    delete process.env.FIREBASE_PRIVATE_KEY;
    process.env.GOOGLE_APPLICATION_CREDENTIALS = "/ignored/adc.json";
    await expect(auth.getFirebaseAdminAuth()).rejects.toThrow(
      "Firebase authentication is unavailable"
    );
    expect(adminMocks.initializeApp).not.toHaveBeenCalled();

    process.env.FIREBASE_PROJECT_ID = "marketmate-stage2-project";
    process.env.FIREBASE_CLIENT_EMAIL =
      "firebase-admin@marketmate-stage2-project.iam.gserviceaccount.com";
    process.env.FIREBASE_PRIVATE_KEY = "private-key";
    process.env.FIREBASE_AUTH_EMULATOR_HOST = "127.0.0.1:9099";
    await expect(auth.getFirebaseAdminAuth()).rejects.toThrow(
      "Firebase authentication is unavailable"
    );
    expect(adminMocks.initializeApp).not.toHaveBeenCalled();
  });

  it("accepts only the dedicated Firebase session cookie, never a bearer or Manus cookie", async () => {
    const auth = await loadModule();
    const req = {
      headers: {
        cookie: "marketmate_session=manus-session",
        authorization: "Bearer valid-looking-token",
      },
    } as Request;

    await expect(auth.authenticateFirebaseRequest(req)).rejects.toMatchObject({
      statusCode: 403,
      message: "Invalid session cookie",
    });
    expect(adminMocks.verifySessionCookie).not.toHaveBeenCalled();
    expect(auth.firebaseSessionCookieName()).toBe(
      "__Secure-marketmate_firebase_session_marketmate_stage2"
    );
  });

  it.each([
    "auth/invalid-session-cookie",
    "auth/session-cookie-expired",
    "auth/session-cookie-revoked",
    "auth/user-disabled",
    "auth/argument-error", // Includes a token issued for the wrong Firebase project.
  ])(
    "maps rejected Firebase sessions (%s) to a generic forbidden error",
    async code => {
      const auth = await loadModule();
      adminMocks.verifySessionCookie.mockRejectedValue({ code });

      await expect(
        auth.authenticateFirebaseRequest(
          requestWithSessionCookie(auth.firebaseSessionCookieName())
        )
      ).rejects.toMatchObject({
        statusCode: 403,
        message: "Invalid session cookie",
      });
      expect(adminMocks.verifySessionCookie).toHaveBeenCalledWith(
        "valid-firebase-session",
        true
      );
      expect(adminMocks.getUserByOpenId).not.toHaveBeenCalled();
    }
  );

  it.each([
    { email_verified: false, firebase: { sign_in_provider: "password" } },
    { email_verified: true, firebase: { sign_in_provider: "google.com" } },
  ])(
    "rejects unverified email and non-password identities without DB lookup",
    async claims => {
      const auth = await loadModule();
      adminMocks.verifySessionCookie.mockResolvedValue({
        uid: "immutable-firebase-uid",
        email: "verified@example.com",
        ...claims,
      });

      await expect(
        auth.authenticateFirebaseRequest(
          requestWithSessionCookie(auth.firebaseSessionCookieName())
        )
      ).rejects.toMatchObject({
        statusCode: 403,
        message: "Invalid session cookie",
      });
      expect(adminMocks.getUserByOpenId).not.toHaveBeenCalled();
    }
  );

  it("binds by immutable Firebase UID and returns the current database role on every request", async () => {
    const auth = await loadModule();
    const req = requestWithSessionCookie(auth.firebaseSessionCookieName());
    adminMocks.getUserByOpenId
      .mockResolvedValueOnce(makeUser("staff"))
      .mockResolvedValueOnce(makeUser("admin"));

    const staff = await auth.authenticateFirebaseRequest(req);
    const admin = await auth.authenticateFirebaseRequest(req);

    const expectedOpenId = auth.firebaseUserOpenId(
      "marketmate-stage2-project",
      "immutable-firebase-uid"
    );
    expect(adminMocks.getUserByOpenId).toHaveBeenNthCalledWith(
      1,
      expectedOpenId
    );
    expect(adminMocks.getUserByOpenId).toHaveBeenNthCalledWith(
      2,
      expectedOpenId
    );
    expect(staff.role).toBe("staff");
    expect(admin.role).toBe("admin");
    expect(adminMocks.upsertUser).not.toHaveBeenCalled();
  });

  it("does not link by email or accept a non-Firebase database login method", async () => {
    const auth = await loadModule();
    adminMocks.getUserByOpenId.mockResolvedValue({
      ...makeUser("admin"),
      openId: "manus-account-with-same-email",
      loginMethod: "manus",
    });

    await expect(
      auth.authenticateFirebaseRequest(
        requestWithSessionCookie(auth.firebaseSessionCookieName())
      )
    ).rejects.toMatchObject({
      statusCode: 403,
      message: "Invalid session cookie",
    });
    expect(adminMocks.getUserByOpenId).toHaveBeenCalledWith(
      auth.firebaseUserOpenId(
        "marketmate-stage2-project",
        "immutable-firebase-uid"
      )
    );
  });

  it("reports a missing pre-provisioned account without creating one", async () => {
    const auth = await loadModule();
    adminMocks.getUserByOpenId.mockResolvedValue(undefined);

    await expect(
      auth.authenticateFirebaseRequest(
        requestWithSessionCookie(auth.firebaseSessionCookieName())
      )
    ).rejects.toMatchObject({ statusCode: 403, message: "User not found" });
    expect(adminMocks.upsertUser).not.toHaveBeenCalled();
  });
});
