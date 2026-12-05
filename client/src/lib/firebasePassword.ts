import { getApps, initializeApp } from "firebase/app";
import {
  inMemoryPersistence,
  initializeAuth,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type Auth,
  type User,
  type UserCredential,
} from "firebase/auth";
import { appPath, APP_BASE_PATH } from "./appPath";

export interface FirebasePasswordWebConfig {
  apiKey: string;
  authDomain: string;
  projectId: string;
  appId: string;
}

export interface FirebasePasswordRuntimeConfig {
  authProvider?: "manus" | "firebase-password" | "username-password";
  firebase?: FirebasePasswordWebConfig | null;
}

type RuntimeWindow = Window & {
  __MANUS_CONFIG__?: FirebasePasswordRuntimeConfig;
};

const STAGING_BASE_PATH = "/marketmate-stage2/";
const FIREBASE_APP_NAME = "marketmate-firebase-password-staging";
let authInstance: Auth | undefined;

function runtimeConfig(): FirebasePasswordRuntimeConfig | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as RuntimeWindow).__MANUS_CONFIG__;
}

/**
 * Firebase password login is deliberately restricted to the explicitly
 * configured staging deployment. The default arguments make it usable by the
 * app while allowing the path/config contract to be unit tested directly.
 */
export function isFirebasePasswordClientMode(
  config: FirebasePasswordRuntimeConfig | undefined = runtimeConfig(),
  basePath: string = APP_BASE_PATH
): boolean {
  return (
    basePath === STAGING_BASE_PATH &&
    config?.authProvider === "firebase-password"
  );
}

export function getFirebasePasswordWebConfig(
  config: FirebasePasswordRuntimeConfig | undefined = runtimeConfig()
): FirebasePasswordWebConfig | null {
  const candidate = config?.firebase;
  if (!candidate || typeof candidate !== "object") return null;
  const values = [
    candidate.apiKey,
    candidate.authDomain,
    candidate.projectId,
    candidate.appId,
  ];
  if (values.some(value => typeof value !== "string" || !value.trim())) {
    return null;
  }
  return candidate;
}

export type FirebasePasswordFlowReason =
  | "unavailable"
  | "tooManyRequests"
  | "notProvisioned"
  | "verificationRequired"
  | "missingEmail";

export class FirebasePasswordFlowError extends Error {
  constructor(readonly reason: FirebasePasswordFlowReason) {
    super(reason);
    this.name = "FirebasePasswordFlowError";
  }
}

function requiredWebConfig(): FirebasePasswordWebConfig {
  const config = getFirebasePasswordWebConfig();
  if (!config) throw new FirebasePasswordFlowError("unavailable");
  return config;
}

/** Initialize Firebase Auth once, without IndexedDB, localStorage, or sessionStorage persistence. */
export function getFirebasePasswordAuth(
  config: FirebasePasswordWebConfig = requiredWebConfig()
): Auth {
  if (authInstance) return authInstance;
  const app =
    getApps().find(existing => existing.name === FIREBASE_APP_NAME) ??
    initializeApp(config, FIREBASE_APP_NAME);
  // Do not fall back to getAuth(): its default persistence can outlive this page.
  authInstance = initializeAuth(app, { persistence: inMemoryPersistence });
  return authInstance;
}

export function signInWithFirebasePassword(
  email: string,
  password: string
): Promise<UserCredential> {
  return signInWithEmailAndPassword(getFirebasePasswordAuth(), email, password);
}

export async function sendFirebasePasswordVerification(): Promise<void> {
  const user = authInstance?.currentUser;
  if (!user) throw new FirebasePasswordFlowError("verificationRequired");
  await sendEmailVerification(user);
}

export async function sendFirebasePasswordReset(email: string): Promise<void> {
  if (!email.trim()) throw new FirebasePasswordFlowError("missingEmail");
  await sendPasswordResetEmail(getFirebasePasswordAuth(), email.trim());
}

export async function signOutFirebasePassword(): Promise<void> {
  if (authInstance?.currentUser) await signOut(authInstance);
}

function requestError(status: number, sessionExchange: boolean): never {
  if (status === 429) throw new FirebasePasswordFlowError("tooManyRequests");
  if (sessionExchange && (status === 401 || status === 403))
    throw new FirebasePasswordFlowError("notProvisioned");
  throw new FirebasePasswordFlowError("unavailable");
}

async function responseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

/** Exchange a verified Firebase identity for the app's own server session. */
export async function exchangeFirebasePasswordSession(
  user: User
): Promise<void> {
  if (!user.emailVerified)
    throw new FirebasePasswordFlowError("verificationRequired");

  const csrfResponse = await fetch(appPath("/api/auth/firebase/csrf"), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "application/json" },
  });
  if (!csrfResponse.ok) requestError(csrfResponse.status, false);
  const csrfBody = await responseJson(csrfResponse);
  const csrfToken =
    csrfBody &&
    typeof csrfBody === "object" &&
    "csrfToken" in csrfBody &&
    typeof csrfBody.csrfToken === "string"
      ? csrfBody.csrfToken
      : "";
  if (!csrfToken) throw new FirebasePasswordFlowError("unavailable");

  const idToken = await user.getIdToken();
  const sessionResponse = await fetch(appPath("/api/auth/firebase/session"), {
    method: "POST",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      "X-MarketMate-Auth": "1",
    },
    body: JSON.stringify({ idToken, csrfToken }),
  });
  if (!sessionResponse.ok) requestError(sessionResponse.status, true);
  const sessionBody = await responseJson(sessionResponse);
  if (
    !sessionBody ||
    typeof sessionBody !== "object" ||
    !("ok" in sessionBody) ||
    sessionBody.ok !== true
  ) {
    throw new FirebasePasswordFlowError("unavailable");
  }
}
