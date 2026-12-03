import { once } from "node:events";
import type { AddressInfo } from "node:net";
import express, { type Express } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const routeMocks = vi.hoisted(() => {
  class MockFirebaseAuthUnavailableError extends Error {}
  return {
    MockFirebaseAuthUnavailableError,
    getFirebaseAdminAuth: vi.fn(),
    firebaseUserOpenId: vi.fn(() => "firebase:stable-open-id"),
    firebaseSessionCookieName: vi.fn(
      () => "__Secure-marketmate_firebase_session_marketmate_stage2"
    ),
    getUserByOpenId: vi.fn(),
    verifyIdToken: vi.fn(),
    createSessionCookie: vi.fn(),
  };
});

vi.mock("./_core/firebaseAuth", () => ({
  FirebaseAuthUnavailableError: routeMocks.MockFirebaseAuthUnavailableError,
  getFirebaseAdminAuth: routeMocks.getFirebaseAdminAuth,
  firebaseUserOpenId: routeMocks.firebaseUserOpenId,
  firebaseSessionCookieName: routeMocks.firebaseSessionCookieName,
  isFirebasePasswordMode: () => {
    if (process.env.MARKETMATE_AUTH_PROVIDER !== "firebase-password")
      return false;
    if (process.env.MARKETMATE_BASE_PATH !== "/marketmate-stage2") {
      throw new Error(
        "firebase-password authentication is only permitted at /marketmate-stage2"
      );
    }
    return true;
  },
}));
vi.mock("./db", () => ({ getUserByOpenId: routeMocks.getUserByOpenId }));

const ENV_KEYS = [
  "MARKETMATE_AUTH_PROVIDER",
  "MARKETMATE_BASE_PATH",
  "MARKETMATE_PUBLIC_ORIGIN",
  "FIREBASE_PROJECT_ID",
] as const;
const originalEnvironment = new Map<string, string | undefined>();

function setActiveConfig() {
  process.env.MARKETMATE_AUTH_PROVIDER = "firebase-password";
  process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";
  process.env.MARKETMATE_PUBLIC_ORIGIN = "https://marketmate.la";
  process.env.FIREBASE_PROJECT_ID = "marketmate-stage2-project";
}

function makeProvisionedUser(overrides: Record<string, unknown> = {}) {
  const now = new Date();
  return {
    id: 12,
    openId: "firebase:stable-open-id",
    name: "Provisioned User",
    email: "verified@example.com",
    loginMethod: "firebase-password",
    role: "staff",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    ...overrides,
  };
}

function tokenClaims(overrides: Record<string, unknown> = {}) {
  return {
    uid: "immutable-uid-7",
    email: "verified@example.com",
    email_verified: true,
    firebase: { sign_in_provider: "password" },
    auth_time: Math.floor(Date.now() / 1000),
    ...overrides,
  };
}

async function registerRoutes(app: Express) {
  vi.resetModules();
  const routes = await import("./firebaseAuthRoutes");
  routes.registerFirebaseAuthRoutes(app);
}

async function withServer<T>(
  app: Express,
  operation: (baseUrl: string) => Promise<T>
): Promise<T> {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address() as AddressInfo;
  try {
    return await operation(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close(error => (error ? reject(error) : resolve()))
    );
  }
}

function cookiePair(response: Response, prefix: string) {
  const header = response.headers.get("set-cookie") ?? "";
  const pair = header
    .split(/,(?=[^;,]+=)/)
    .map(cookie => cookie.trim().split(";", 1)[0] ?? "")
    .find(cookie => cookie.startsWith(`${prefix}=`));
  if (!pair) throw new Error(`Expected Set-Cookie for ${prefix}`);
  return pair;
}

async function getCsrf(baseUrl: string) {
  const response = await fetch(`${baseUrl}/api/auth/firebase/csrf`);
  const payload = (await response.json()) as { csrfToken: string };
  return {
    response,
    csrfToken: payload.csrfToken,
    csrfCookie: cookiePair(
      response,
      "__Secure-marketmate_firebase_csrf_marketmate_stage2"
    ),
  };
}

function postSession(
  baseUrl: string,
  options: {
    body?: unknown;
    contentType?: string;
    origin?: string;
    mutationHeader?: string;
    cookie?: string;
  } = {}
) {
  return fetch(`${baseUrl}/api/auth/firebase/session`, {
    method: "POST",
    headers: {
      ...(options.contentType === undefined
        ? { "Content-Type": "application/json" }
        : { "Content-Type": options.contentType }),
      ...(options.origin === undefined
        ? { Origin: "https://marketmate.la" }
        : { Origin: options.origin }),
      ...(options.mutationHeader === undefined
        ? { "X-MarketMate-Auth": "1" }
        : { "X-MarketMate-Auth": options.mutationHeader }),
      ...(options.cookie ? { Cookie: options.cookie } : {}),
    },
    body:
      typeof options.body === "string"
        ? options.body
        : JSON.stringify(
            options.body ?? {
              idToken: "mock-firebase-id-token",
              csrfToken: "nonce",
            }
          ),
  });
}

beforeEach(() => {
  for (const key of ENV_KEYS) originalEnvironment.set(key, process.env[key]);
  setActiveConfig();
  vi.clearAllMocks();
  routeMocks.firebaseSessionCookieName.mockReturnValue(
    "__Secure-marketmate_firebase_session_marketmate_stage2"
  );
  routeMocks.firebaseUserOpenId.mockReturnValue("firebase:stable-open-id");
  routeMocks.verifyIdToken.mockResolvedValue(tokenClaims());
  routeMocks.createSessionCookie.mockResolvedValue(
    "opaque-server-session-cookie"
  );
  routeMocks.getUserByOpenId.mockResolvedValue(makeProvisionedUser());
  routeMocks.getFirebaseAdminAuth.mockReturnValue({
    verifyIdToken: routeMocks.verifyIdToken,
    createSessionCookie: routeMocks.createSessionCookie,
  });
});

afterEach(() => {
  for (const [key, value] of originalEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  originalEnvironment.clear();
  vi.resetModules();
});

describe("Firebase auth routes", () => {
  it("registers no auth endpoints when Firebase password mode is inactive", async () => {
    process.env.MARKETMATE_AUTH_PROVIDER = "manus";
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const response = await fetch(`${baseUrl}/api/auth/firebase/csrf`);
      expect(response.status).toBe(404);
    });
    expect(routeMocks.getFirebaseAdminAuth).not.toHaveBeenCalled();
  });

  it("fails route registration if Firebase mode is configured outside staging", async () => {
    process.env.MARKETMATE_BASE_PATH = "/production";
    const app = express();
    await expect(registerRoutes(app)).rejects.toThrow(
      "firebase-password authentication is only permitted at /marketmate-stage2"
    );
  });

  it("issues a random CSRF nonce in a secure, HttpOnly, same-site-none staging cookie", async () => {
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const { response, csrfToken } = await getCsrf(baseUrl);
      const setCookie = response.headers.get("set-cookie") ?? "";
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(csrfToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(setCookie).toContain(
        "__Secure-marketmate_firebase_csrf_marketmate_stage2="
      );
      expect(setCookie).toContain("Path=/marketmate-stage2/");
      expect(setCookie).toContain("HttpOnly");
      expect(setCookie).toContain("Secure");
      expect(setCookie).toContain("SameSite=None");
      expect(setCookie).toContain("Max-Age=600");
    });
  });

  it("creates only an opaque Firebase session cookie after CSRF and provision checks", async () => {
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      const response = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      const payload = await response.json();
      const setCookie = response.headers.get("set-cookie") ?? "";

      expect(response.status).toBe(200);
      expect(payload).toEqual({ ok: true });
      expect(JSON.stringify(payload)).not.toContain(
        "opaque-server-session-cookie"
      );
      expect(JSON.stringify(payload)).not.toContain("verified@example.com");
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(routeMocks.verifyIdToken).toHaveBeenCalledWith(
        "mock-firebase-id-token",
        true
      );
      expect(routeMocks.firebaseUserOpenId).toHaveBeenCalledWith(
        "marketmate-stage2-project",
        "immutable-uid-7"
      );
      expect(routeMocks.getUserByOpenId).toHaveBeenCalledWith(
        "firebase:stable-open-id"
      );
      expect(routeMocks.createSessionCookie).toHaveBeenCalledWith(
        "mock-firebase-id-token",
        { expiresIn: 8 * 60 * 60 * 1000 }
      );
      expect(setCookie).toContain(
        "__Secure-marketmate_firebase_session_marketmate_stage2=opaque-server-session-cookie"
      );
      expect(setCookie).toContain("Path=/marketmate-stage2/");
      expect(setCookie).toContain("HttpOnly");
      expect(setCookie).toContain("Secure");
      expect(setCookie).toContain("SameSite=None");
      expect(setCookie).toContain("Max-Age=28800");
      expect(setCookie).toContain(
        "__Secure-marketmate_firebase_csrf_marketmate_stage2=;"
      );
    });
  });

  it("requires the explicit mutation header, exact configured HTTPS Origin, and matching CSRF nonce", async () => {
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      const validBody = { idToken: "mock-firebase-id-token", csrfToken };
      const cases = [
        { mutationHeader: "0", expected: "CSRF_REQUIRED" },
        { origin: "https://evil.example", expected: "CSRF_REQUIRED" },
        {
          body: { ...validBody, csrfToken: "different-nonce" },
          cookie: csrfCookie,
          expected: "CSRF_REQUIRED",
        },
        {
          body: validBody,
          cookie:
            "__Secure-marketmate_firebase_csrf_marketmate_stage2=bad-cookie",
          expected: "CSRF_REQUIRED",
        },
      ];

      for (const testCase of cases) {
        const response = await postSession(baseUrl, {
          ...testCase,
          body: testCase.body ?? validBody,
          cookie: testCase.cookie ?? csrfCookie,
        });
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({ error: testCase.expected });
        expect(response.headers.get("cache-control")).toBe("no-store");
      }
      expect(routeMocks.verifyIdToken).not.toHaveBeenCalled();
    });
  });

  it("rejects malformed, oversized, non-JSON, and extra-field bodies before token validation", async () => {
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      const cases = [
        { contentType: "text/plain", body: "{}" },
        { contentType: "application/json", body: "{bad json" },
        {
          contentType: "application/json",
          body: JSON.stringify({
            idToken: "mock-firebase-id-token",
            csrfToken,
            password: "must-never-be-accepted",
          }),
        },
        {
          contentType: "application/json",
          body: JSON.stringify({ idToken: "x".repeat(20_000), csrfToken }),
        },
      ];
      for (const testCase of cases) {
        const response = await postSession(baseUrl, {
          ...testCase,
          cookie: csrfCookie,
        });
        expect(response.status).toBe(401);
        expect(await response.json()).toEqual({
          error: "AUTHENTICATION_REQUIRED",
        });
        expect(response.headers.get("cache-control")).toBe("no-store");
      }
      expect(routeMocks.verifyIdToken).not.toHaveBeenCalled();
    });
  });

  it.each([
    "auth/argument-error", // Firebase SDK rejects a token from another project.
    "auth/invalid-id-token",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/user-disabled",
  ])("returns generic 401 for a rejected ID token (%s)", async code => {
    const app = express();
    await registerRoutes(app);
    routeMocks.verifyIdToken.mockRejectedValue({
      code,
      message: "never disclose",
    });

    await withServer(app, async baseUrl => {
      const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      const response = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        error: "AUTHENTICATION_REQUIRED",
      });
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(routeMocks.getUserByOpenId).not.toHaveBeenCalled();
    });
  });

  it("returns 403 for an unverified email and 401 for a non-password provider", async () => {
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      routeMocks.verifyIdToken.mockResolvedValueOnce(
        tokenClaims({ email_verified: false })
      );
      const unverified = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(unverified.status).toBe(403);
      expect(await unverified.json()).toEqual({
        error: "EMAIL_VERIFICATION_REQUIRED",
      });

      routeMocks.verifyIdToken.mockResolvedValueOnce(
        tokenClaims({ firebase: { sign_in_provider: "google.com" } })
      );
      const wrongProvider = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(wrongProvider.status).toBe(401);
      expect(await wrongProvider.json()).toEqual({
        error: "AUTHENTICATION_REQUIRED",
      });
      expect(routeMocks.getUserByOpenId).not.toHaveBeenCalled();
    });
  });

  it.each([
    { label: "stale", authTime: () => Math.floor(Date.now() / 1000) - 301 },
    {
      label: "too far in the future",
      authTime: () => Math.floor(Date.now() / 1000) + 61,
    },
  ])("requires recent auth_time ($label)", async ({ authTime }) => {
    const app = express();
    await registerRoutes(app);
    routeMocks.verifyIdToken.mockResolvedValue(
      tokenClaims({ auth_time: authTime() })
    );

    await withServer(app, async baseUrl => {
      const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      const response = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(response.status).toBe(401);
      expect(await response.json()).toEqual({
        error: "AUTHENTICATION_REQUIRED",
      });
      expect(routeMocks.getUserByOpenId).not.toHaveBeenCalled();
    });
  });

  it("requires an immutable UID-preprovisioned Firebase account and never links by email", async () => {
    const app = express();
    await registerRoutes(app);
    routeMocks.getUserByOpenId.mockResolvedValueOnce(undefined);
    routeMocks.getUserByOpenId.mockResolvedValueOnce(
      makeProvisionedUser({ openId: "another-identity", loginMethod: "manus" })
    );
    routeMocks.getUserByOpenId.mockResolvedValueOnce(
      makeProvisionedUser({ email: "different@example.com" })
    );

    await withServer(app, async baseUrl => {
      for (let i = 0; i < 3; i++) {
        const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
        const response = await postSession(baseUrl, {
          body: { idToken: "mock-firebase-id-token", csrfToken },
          cookie: csrfCookie,
        });
        expect(response.status).toBe(403);
        expect(await response.json()).toEqual({
          error: "ACCOUNT_NOT_PROVISIONED",
        });
      }
      expect(routeMocks.createSessionCookie).not.toHaveBeenCalled();
      expect(routeMocks.getUserByOpenId).toHaveBeenCalledTimes(3);
    });
  });

  it("returns generic 503 on Firebase or database provider failures", async () => {
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      routeMocks.getFirebaseAdminAuth.mockImplementationOnce(() => {
        throw new routeMocks.MockFirebaseAuthUnavailableError(
          "private details"
        );
      });
      let { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      let response = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "AUTHENTICATION_UNAVAILABLE",
      });

      routeMocks.verifyIdToken.mockRejectedValueOnce({
        code: "app/network-error",
        message: "network details",
      });
      ({ csrfToken, csrfCookie } = await getCsrf(baseUrl));
      response = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "AUTHENTICATION_UNAVAILABLE",
      });

      routeMocks.getUserByOpenId.mockRejectedValueOnce(
        new Error("database connection details")
      );
      ({ csrfToken, csrfCookie } = await getCsrf(baseUrl));
      response = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "AUTHENTICATION_UNAVAILABLE",
      });
    });
  });

  it("requires a valid configured HTTPS origin", async () => {
    process.env.MARKETMATE_PUBLIC_ORIGIN = "http://marketmate.la";
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const { csrfToken, csrfCookie } = await getCsrf(baseUrl);
      const response = await postSession(baseUrl, {
        body: { idToken: "mock-firebase-id-token", csrfToken },
        cookie: csrfCookie,
      });
      expect(response.status).toBe(503);
      expect(await response.json()).toEqual({
        error: "AUTHENTICATION_UNAVAILABLE",
      });
      expect(routeMocks.verifyIdToken).not.toHaveBeenCalled();
    });
  });

  it("bounds the combined endpoint rate to 30 requests per 15 minutes by socket address", async () => {
    const app = express();
    await registerRoutes(app);

    await withServer(app, async baseUrl => {
      const responses: Response[] = [];
      for (let i = 0; i < 31; i++) {
        responses.push(
          await fetch(`${baseUrl}/api/auth/firebase/csrf`, {
            headers: { "X-Forwarded-For": `198.51.100.${i}` },
          })
        );
      }
      expect(
        responses.slice(0, 30).every(response => response.status === 200)
      ).toBe(true);
      expect(responses[30]?.status).toBe(429);
      expect(await responses[30]?.json()).toEqual({ error: "RATE_LIMITED" });
      expect(responses[30]?.headers.get("cache-control")).toBe("no-store");
    });
  });
});
