import { afterEach, describe, expect, it, vi } from "vitest";
import {
  exchangeFirebasePasswordSession,
  getFirebasePasswordAuth,
  getFirebasePasswordWebConfig,
  isFirebasePasswordClientMode,
  type FirebasePasswordWebConfig,
} from "./firebasePassword";
import { appPath } from "./appPath";
import type { User } from "firebase/auth";

const firebaseSdk = vi.hoisted(() => {
  const auth = { currentUser: null as unknown };
  return {
    auth,
    getApps: vi.fn(() => [] as Array<{ name: string }>),
    initializeApp: vi.fn((config: unknown, name?: string) => ({
      name,
      config,
    })),
    inMemoryPersistence: { persistenceMode: "memory-only" },
    initializeAuth: vi.fn(() => auth),
    signInWithEmailAndPassword: vi.fn(),
    sendEmailVerification: vi.fn(),
    sendPasswordResetEmail: vi.fn(),
    signOut: vi.fn(),
  };
});

vi.mock("firebase/app", () => ({
  getApps: firebaseSdk.getApps,
  initializeApp: firebaseSdk.initializeApp,
}));

vi.mock("firebase/auth", () => ({
  inMemoryPersistence: firebaseSdk.inMemoryPersistence,
  initializeAuth: firebaseSdk.initializeAuth,
  signInWithEmailAndPassword: firebaseSdk.signInWithEmailAndPassword,
  sendEmailVerification: firebaseSdk.sendEmailVerification,
  sendPasswordResetEmail: firebaseSdk.sendPasswordResetEmail,
  signOut: firebaseSdk.signOut,
}));

const webConfig: FirebasePasswordWebConfig = {
  apiKey: "test-api-key",
  authDomain: "test.example.firebaseapp.com",
  projectId: "marketmate-test",
  appId: "1:123:web:test",
};

function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: vi.fn().mockResolvedValue(body),
  } as unknown as Response;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Firebase password staging client", () => {
  it("enables the provider only for the explicit auth config and exact staging base path", () => {
    const config = { authProvider: "firebase-password" as const };
    expect(isFirebasePasswordClientMode(config, "/marketmate-stage2/")).toBe(
      true
    );
    expect(isFirebasePasswordClientMode(config, "/")).toBe(false);
    expect(isFirebasePasswordClientMode(config, "/marketmate-stage2")).toBe(
      false
    );
    expect(
      isFirebasePasswordClientMode(
        { authProvider: "manus" },
        "/marketmate-stage2/"
      )
    ).toBe(false);
    expect(isFirebasePasswordClientMode(undefined, "/marketmate-stage2/")).toBe(
      false
    );
  });

  it("treats absent, null, or incomplete browser config as not ready", () => {
    expect(getFirebasePasswordWebConfig(undefined)).toBeNull();
    expect(getFirebasePasswordWebConfig({ firebase: null })).toBeNull();
    expect(
      getFirebasePasswordWebConfig({ firebase: { ...webConfig, apiKey: " " } })
    ).toBeNull();
    expect(getFirebasePasswordWebConfig({ firebase: webConfig })).toEqual(
      webConfig
    );
  });

  it("initializes Firebase Auth with in-memory persistence only", () => {
    const auth = getFirebasePasswordAuth(webConfig);
    expect(firebaseSdk.initializeApp).toHaveBeenCalledWith(
      webConfig,
      "marketmate-firebase-password-staging"
    );
    expect(firebaseSdk.initializeAuth).toHaveBeenCalledWith(
      expect.objectContaining({ name: "marketmate-firebase-password-staging" }),
      { persistence: firebaseSdk.inMemoryPersistence }
    );
    expect(auth).toBe(firebaseSdk.auth);
  });

  it("exchanges only a verified Firebase identity using the CSRF/session routes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ csrfToken: "csrf-value" }))
      .mockResolvedValueOnce(jsonResponse({ ok: true }));
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const user = {
      emailVerified: true,
      getIdToken: vi.fn().mockResolvedValue("firebase-id-token"),
    } as unknown as User;

    await exchangeFirebasePasswordSession(user);

    expect(fetchMock).toHaveBeenNthCalledWith(
      1,
      appPath("/api/auth/firebase/csrf"),
      expect.objectContaining({
        method: "GET",
        credentials: "include",
        cache: "no-store",
      })
    );
    const [sessionUrl, sessionOptions] = fetchMock.mock.calls[1] as [
      string,
      RequestInit,
    ];
    expect(sessionUrl).toBe(appPath("/api/auth/firebase/session"));
    expect(sessionOptions).toMatchObject({
      method: "POST",
      credentials: "include",
      cache: "no-store",
      headers: {
        "Content-Type": "application/json",
        "X-MarketMate-Auth": "1",
      },
      body: JSON.stringify({
        idToken: "firebase-id-token",
        csrfToken: "csrf-value",
      }),
    });
    expect(user.getIdToken).toHaveBeenCalledOnce();
  });

  it("never requests a server session for an unverified email", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const user = {
      emailVerified: false,
      getIdToken: vi.fn(),
    } as unknown as User;

    await expect(exchangeFirebasePasswordSession(user)).rejects.toMatchObject({
      reason: "verificationRequired",
    });
    expect(user.getIdToken).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("accepts only an explicit successful server response", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ csrfToken: "csrf-value" }))
      .mockResolvedValueOnce(jsonResponse({ ok: false }));
    vi.stubGlobal("fetch", fetchMock as unknown as typeof fetch);
    const user = {
      emailVerified: true,
      getIdToken: vi.fn().mockResolvedValue("firebase-id-token"),
    } as unknown as User;

    await expect(exchangeFirebasePasswordSession(user)).rejects.toMatchObject({
      reason: "unavailable",
    });
  });
});
