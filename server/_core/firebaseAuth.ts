import { createHash } from "node:crypto";
import type { Auth, DecodedIdToken } from "firebase-admin/auth";
import { parse as parseCookieHeader } from "cookie";
import type { Request, Response } from "express";
import { ForbiddenError } from "@shared/_core/errors";
import * as db from "../db";
import type { AuthenticatedUser } from "./sdk";
import { getServerBasePath } from "./basePath";
import { getSessionCookieOptions } from "./cookies";

const STAGING_BASE_PATH = "/marketmate-stage2";
const ADMIN_APP_NAME = "marketmate-firebase-password-marketmate-stage2";
const FIREBASE_SESSION_COOKIE =
  "__Secure-marketmate_firebase_session_marketmate_stage2";

/** Generic, non-secret error for missing or unusable Firebase server config. */
export class FirebaseAuthUnavailableError extends Error {
  constructor() {
    super("Firebase authentication is unavailable");
    this.name = "FirebaseAuthUnavailableError";
  }
}

let adminAuth: Auth | undefined;

export function isFirebasePasswordMode(): boolean {
  if (process.env.MARKETMATE_AUTH_PROVIDER !== "firebase-password")
    return false;
  if (getServerBasePath() !== STAGING_BASE_PATH) {
    throw new Error(
      "firebase-password authentication is only permitted at /marketmate-stage2"
    );
  }
  return true;
}

export function firebaseSessionCookieName(): string {
  return FIREBASE_SESSION_COOKIE;
}

/** A stable, domain-separated Firebase UID mapping that fits users.openId. */
export function firebaseUserOpenId(projectId: string, uid: string): string {
  const digest = createHash("sha256")
    .update("marketmate/firebase-user-openid/v1\0", "utf8")
    .update(projectId, "utf8")
    .update("\0", "utf8")
    .update(uid, "utf8")
    .digest("hex")
    .slice(0, 48);
  return `firebase:${digest}`;
}

function requiredFirebaseConfig() {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (
    !projectId ||
    !clientEmail ||
    !privateKey?.trim() ||
    !clientEmail.includes("@")
  ) {
    throw new FirebaseAuthUnavailableError();
  }
  return { projectId, clientEmail, privateKey };
}

/**
 * Initialize only from the explicit service-account variables, never ADC,
 * GOOGLE_APPLICATION_CREDENTIALS, an emulator, or the default Firebase app.
 */
export async function getFirebaseAdminAuth(): Promise<Auth> {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new FirebaseAuthUnavailableError();
  }
  if (!isFirebasePasswordMode()) throw new FirebaseAuthUnavailableError();
  if (adminAuth) return adminAuth;

  const serviceAccount = requiredFirebaseConfig();
  try {
    const [{ cert, initializeApp }, { getAuth }] = await Promise.all([
      import("firebase-admin/app"),
      import("firebase-admin/auth"),
    ]);
    const app = initializeApp(
      {
        credential: cert(serviceAccount),
        projectId: serviceAccount.projectId,
      },
      ADMIN_APP_NAME
    );
    adminAuth = getAuth(app);
    return adminAuth;
  } catch {
    // Do not expose Firebase SDK errors, account details, or credential text.
    throw new FirebaseAuthUnavailableError();
  }
}

export function clearFirebaseSessionCookie(req: Request, res: Response): void {
  res.clearCookie(firebaseSessionCookieName(), {
    ...getSessionCookieOptions(req),
    maxAge: -1,
  });
}

function isVerifiedPasswordIdentity(decoded: DecodedIdToken): boolean {
  const claims = decoded as DecodedIdToken & {
    email_verified?: unknown;
    firebase?: { sign_in_provider?: unknown };
    uid?: unknown;
  };
  return (
    claims.email_verified === true &&
    claims.firebase?.sign_in_provider === "password" &&
    typeof claims.uid === "string" &&
    claims.uid.length > 0
  );
}

function isInvalidFirebaseCredential(error: unknown): boolean {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code)
      : "";
  return new Set([
    "auth/argument-error",
    "auth/invalid-id-token",
    "auth/invalid-session-cookie",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/session-cookie-expired",
    "auth/session-cookie-revoked",
    "auth/user-disabled",
    "auth/user-not-found",
  ]).has(code);
}

/** Validate only the dedicated staging Firebase cookie and return the live DB row. */
export async function authenticateFirebaseRequest(
  req: Request
): Promise<AuthenticatedUser> {
  if (!isFirebasePasswordMode()) {
    throw ForbiddenError("Invalid session cookie");
  }

  const cookies = parseCookieHeader(req.headers.cookie ?? "");
  const sessionCookie = cookies[firebaseSessionCookieName()];
  if (!sessionCookie) throw ForbiddenError("Invalid session cookie");

  const auth = await getFirebaseAdminAuth();
  let decoded: DecodedIdToken;
  try {
    decoded = await auth.verifySessionCookie(sessionCookie, true);
  } catch (error) {
    if (isInvalidFirebaseCredential(error)) {
      throw ForbiddenError("Invalid session cookie");
    }
    throw new FirebaseAuthUnavailableError();
  }

  if (!isVerifiedPasswordIdentity(decoded)) {
    throw ForbiddenError("Invalid session cookie");
  }

  const claims = decoded as DecodedIdToken & {
    email?: unknown;
    uid: string;
  };
  const projectId = requiredFirebaseConfig().projectId;
  const openId = firebaseUserOpenId(projectId, claims.uid);
  const user = await db.getUserByOpenId(openId);
  if (!user) throw ForbiddenError("User not found");

  if (user.loginMethod !== "firebase-password") {
    throw ForbiddenError("Invalid session cookie");
  }
  if (
    typeof claims.email === "string" &&
    typeof user.email === "string" &&
    claims.email.trim().toLowerCase() !== user.email.trim().toLowerCase()
  ) {
    throw ForbiddenError("Invalid session cookie");
  }

  // Do not sync, create, update, link by email, or grant roles here. The role
  // comes from this request's MySQL lookup and therefore reflects current DB state.
  return user as AuthenticatedUser;
}
