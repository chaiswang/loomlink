import { randomBytes, timingSafeEqual } from "node:crypto";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { parse as parseCookieHeader } from "cookie";
import type { DecodedIdToken } from "firebase-admin/auth";
import { ForbiddenError } from "@shared/_core/errors";
import * as db from "./db";
import {
  FirebaseAuthUnavailableError,
  firebaseSessionCookieName,
  firebaseUserOpenId,
  getFirebaseAdminAuth,
  isFirebasePasswordMode,
} from "./_core/firebaseAuth";
import { getServerBasePath } from "./_core/basePath";
import { getSessionCookieOptions } from "./_core/cookies";

const CSRF_COOKIE_NAME = "__Secure-marketmate_firebase_csrf_marketmate_stage2";
const CSRF_TTL_MS = 10 * 60 * 1000;
const SESSION_TTL_MS = 8 * 60 * 60 * 1000;
const SESSION_TTL_SECONDS = SESSION_TTL_MS / 1000;
const RATE_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT = 30;
const MAX_RATE_KEYS = 4096;
const JSON_BODY_LIMIT = "16kb";
const ROUTE_NOT_FOUND = 401;

type RateWindow = { startedAt: number; count: number };

type FirebaseRequestBody = {
  idToken: string;
  csrfToken: string;
};

function sendError(res: Response, status: number, error: string) {
  res.set("Cache-Control", "no-store").status(status).json({ error });
}

function noStore(_req: Request, res: Response, next: NextFunction) {
  res.set("Cache-Control", "no-store");
  next();
}

function routeRateLimiter() {
  const windows = new Map<string, RateWindow>();
  let requests = 0;

  return (req: Request, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "no-store");
    const address = req.socket.remoteAddress ?? "unknown";
    const now = Date.now();

    // Both the address map and each cleanup scan have a strict finite bound.
    if ((++requests & 63) === 0) {
      for (const [key, window] of windows) {
        if (now - window.startedAt >= RATE_WINDOW_MS) windows.delete(key);
      }
    }

    let window = windows.get(address);
    if (!window || now - window.startedAt >= RATE_WINDOW_MS) {
      if (!window && windows.size >= MAX_RATE_KEYS) {
        for (const [key, candidate] of windows) {
          if (now - candidate.startedAt >= RATE_WINDOW_MS) windows.delete(key);
        }
        if (windows.size >= MAX_RATE_KEYS) {
          sendError(res, 429, "RATE_LIMITED");
          return;
        }
      }
      window = { startedAt: now, count: 0 };
      windows.set(address, window);
    }

    if (window.count >= RATE_LIMIT) {
      sendError(res, 429, "RATE_LIMITED");
      return;
    }
    window.count += 1;
    next();
  };
}

function csrfCookieOptions() {
  const basePath = getServerBasePath();
  return {
    httpOnly: true as const,
    secure: true as const,
    sameSite: "none" as const,
    path: basePath ? `${basePath}/` : "/",
  };
}

function requireConfiguredOrigin(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const configuredOrigin = process.env.MARKETMATE_PUBLIC_ORIGIN;
  if (!configuredOrigin) {
    sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }

  let validOrigin = false;
  try {
    const parsed = new URL(configuredOrigin);
    validOrigin =
      parsed.protocol === "https:" &&
      parsed.origin === configuredOrigin &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname === "/" &&
      !parsed.search &&
      !parsed.hash;
  } catch {
    validOrigin = false;
  }
  if (!validOrigin) {
    sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }

  if (
    req.get("X-MarketMate-Auth") !== "1" ||
    req.get("Origin") !== configuredOrigin
  ) {
    sendError(res, 403, "CSRF_REQUIRED");
    return;
  }
  next();
}

function parseLimitedJson(req: Request, res: Response, next: NextFunction) {
  if (!req.is("application/json")) {
    sendError(res, ROUTE_NOT_FOUND, "AUTHENTICATION_REQUIRED");
    return;
  }

  express.json({ limit: JSON_BODY_LIMIT, type: "application/json" })(
    req,
    res,
    error => {
      if (error) {
        // Do not expose parser internals or let oversized/malformed input reach
        // Firebase token validation.
        sendError(res, ROUTE_NOT_FOUND, "AUTHENTICATION_REQUIRED");
        return;
      }
      next();
    }
  );
}

function isFirebaseRequestBody(value: unknown): value is FirebaseRequestBody {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const body = value as Record<string, unknown>;
  const keys = Object.keys(body);
  return (
    keys.length === 2 &&
    keys.includes("idToken") &&
    keys.includes("csrfToken") &&
    typeof body.idToken === "string" &&
    body.idToken.length > 0 &&
    typeof body.csrfToken === "string" &&
    body.csrfToken.length > 0
  );
}

function nonceMatches(bodyNonce: string, cookieNonce: string | undefined) {
  if (!cookieNonce) return false;
  const body = Buffer.from(bodyNonce, "utf8");
  const cookie = Buffer.from(cookieNonce, "utf8");
  return body.length === cookie.length && timingSafeEqual(body, cookie);
}

function isVerifiedPasswordToken(decoded: DecodedIdToken): boolean {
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

function hasVerifiedEmail(decoded: DecodedIdToken): boolean {
  return (
    (decoded as DecodedIdToken & { email_verified?: unknown })
      .email_verified === true
  );
}

function isInvalidFirebaseCredential(error: unknown) {
  const code =
    error && typeof error === "object" && "code" in error
      ? String((error as { code?: unknown }).code)
      : "";
  return new Set([
    "auth/argument-error",
    "auth/invalid-id-token",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/user-disabled",
    "auth/user-not-found",
  ]).has(code);
}

async function createFirebaseSession(
  req: Request,
  res: Response,
  body: FirebaseRequestBody
) {
  const cookies = parseCookieHeader(req.headers.cookie ?? "");
  if (!nonceMatches(body.csrfToken, cookies[CSRF_COOKIE_NAME])) {
    sendError(res, 403, "CSRF_REQUIRED");
    return;
  }

  let auth;
  try {
    auth = await getFirebaseAdminAuth();
  } catch {
    sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }

  let decoded: DecodedIdToken;
  try {
    decoded = await auth.verifyIdToken(body.idToken, true);
  } catch (error) {
    if (error instanceof FirebaseAuthUnavailableError) {
      sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    } else if (isInvalidFirebaseCredential(error)) {
      sendError(res, 401, "AUTHENTICATION_REQUIRED");
    } else {
      sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    }
    return;
  }

  if (!hasVerifiedEmail(decoded)) {
    sendError(res, 403, "EMAIL_VERIFICATION_REQUIRED");
    return;
  }
  if (!isVerifiedPasswordToken(decoded)) {
    sendError(res, 401, "AUTHENTICATION_REQUIRED");
    return;
  }

  const authTime = (decoded as DecodedIdToken & { auth_time?: unknown })
    .auth_time;
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (
    typeof authTime !== "number" ||
    !Number.isFinite(authTime) ||
    nowSeconds - authTime > 300 ||
    authTime - nowSeconds > 60
  ) {
    sendError(res, 401, "AUTHENTICATION_REQUIRED");
    return;
  }

  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) {
    sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  const claims = decoded as DecodedIdToken & {
    email?: unknown;
    uid: string;
  };
  const openId = firebaseUserOpenId(projectId, claims.uid);

  let user;
  try {
    user = await db.getUserByOpenId(openId);
  } catch {
    sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  if (
    !user ||
    user.loginMethod !== "firebase-password" ||
    (typeof user.email === "string" &&
      typeof claims.email === "string" &&
      user.email.trim().toLowerCase() !== claims.email.trim().toLowerCase())
  ) {
    sendError(res, 403, "ACCOUNT_NOT_PROVISIONED");
    return;
  }

  let sessionCookie: string;
  try {
    sessionCookie = await auth.createSessionCookie(body.idToken, {
      expiresIn: SESSION_TTL_MS,
    });
  } catch {
    sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }

  const sessionOptions = getSessionCookieOptions(req);
  res.cookie(firebaseSessionCookieName(), sessionCookie, {
    ...sessionOptions,
    maxAge: SESSION_TTL_MS,
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    ...csrfCookieOptions(),
    maxAge: -1,
  });
  res.set("Cache-Control", "no-store").json({ ok: true });
}

export function registerFirebaseAuthRoutes(app: Express): void {
  // Fail at registration time if an explicitly requested Firebase provider is
  // pointed anywhere except the dedicated staging mount. Other modes get no routes.
  if (!isFirebasePasswordMode()) return;

  const rateLimit = routeRateLimiter();

  app.get("/api/auth/firebase/csrf", noStore, rateLimit, (_req, res) => {
    const csrfToken = randomBytes(32).toString("base64url");
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      ...csrfCookieOptions(),
      maxAge: CSRF_TTL_MS,
    });
    res.set("Cache-Control", "no-store").json({ csrfToken });
  });

  app.post(
    "/api/auth/firebase/session",
    noStore,
    rateLimit,
    requireConfiguredOrigin,
    parseLimitedJson,
    (req, res) => {
      if (!isFirebaseRequestBody(req.body)) {
        sendError(res, 401, "AUTHENTICATION_REQUIRED");
        return;
      }
      void createFirebaseSession(req, res, req.body).catch(() => {
        sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
      });
    }
  );
}
