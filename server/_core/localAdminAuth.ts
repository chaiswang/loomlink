import { randomUUID } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
import type { Request, Response } from "express";
import { SignJWT, jwtVerify } from "jose";
import type { AuthenticatedUser } from "./sdk";
import { getServerBasePath } from "./basePath";
import { getSessionCookieOptions } from "./cookies";
import {
  getActiveLocalAdminByOpenId,
  LocalAdminError,
  revokeLocalAdminSession,
} from "../localAdminRepository";

const STAGING_BASE_PATH = "/marketmate-stage2";
const STAGING_DATABASE_NAME = "ztcpszw1_marketmate_stage";
export const LOCAL_ADMIN_SESSION_COOKIE =
  "__Secure-marketmate_admin_session_marketmate_stage2";
export const LOCAL_ADMIN_CSRF_COOKIE =
  "__Secure-marketmate_admin_csrf_marketmate_stage2";
export const LOCAL_ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1000;
export const LOCAL_ADMIN_CSRF_TTL_MS = 10 * 60 * 1000;
const SESSION_ISSUER = "marketmate-local-admin";
const SESSION_AUDIENCE = "marketmate-stage2";

type RuntimeConfig = {
  sessionSecret: string;
  setupToken: string;
  publicOrigin: string;
};

export function isLocalAdminMode(): boolean {
  if (process.env.MARKETMATE_AUTH_PROVIDER !== "username-password") return false;
  if (getServerBasePath() !== STAGING_BASE_PATH) {
    throw new Error(
      "username-password authentication is only permitted at /marketmate-stage2",
    );
  }
  return true;
}

function validPublicOrigin(value: string | undefined): value is string {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" &&
      parsed.origin === value &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname === "/" &&
      !parsed.search &&
      !parsed.hash;
  } catch {
    return false;
  }
}

function decodeDatabaseUrl(value: string | undefined) {
  if (!value) return null;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== "mysql:" || !parsed.hostname) return null;
    const databaseName = decodeURIComponent(parsed.pathname.replace(/^\//, ""));
    return { databaseName, password: decodeURIComponent(parsed.password) };
  } catch {
    return null;
  }
}

/** Never returns secret values unless internal code explicitly needs them. */
export function getLocalAdminRuntimeConfig(): RuntimeConfig | null {
  if (!isLocalAdminMode()) return null;
  const sessionSecret = process.env.APP_ADMIN_SESSION_SECRET;
  const setupToken = process.env.APP_ADMIN_SETUP_TOKEN;
  const legacySessionSecret = process.env.MANUS_JWT_SECRET;
  const publicOrigin = process.env.MARKETMATE_PUBLIC_ORIGIN;
  const databaseUrls = [process.env.DATABASE_URL, process.env.DRIZZLE_DATABASE_URL]
    .filter((value): value is string => Boolean(value));
  if (
    !sessionSecret || sessionSecret.length < 32 ||
    !setupToken || setupToken.length < 32 ||
    sessionSecret === setupToken ||
    (legacySessionSecret &&
      (sessionSecret === legacySessionSecret || setupToken === legacySessionSecret)) ||
    !validPublicOrigin(publicOrigin) ||
    databaseUrls.length === 0
  ) return null;
  const parsedDatabaseUrls = databaseUrls.map(decodeDatabaseUrl);
  if (parsedDatabaseUrls.some(value =>
    !value || value.databaseName !== STAGING_DATABASE_NAME ||
    (value.password && (value.password === sessionSecret || value.password === setupToken))
  )) return null;
  const deploymentTokens = [
    process.env.MARKETMATE_DEPLOYMENT_TARGET,
    process.env.MARKETMATE_ENV,
  ].filter(Boolean).join(" ").toLowerCase().split(/[^a-z0-9]+/);
  if (deploymentTokens.some(token =>
    token.startsWith("prod") || /^(live|main)\d*$/.test(token)
  )) return null;
  return { sessionSecret, setupToken, publicOrigin };
}

export function localAdminCookieOptions() {
  const options = getSessionCookieOptions({} as Request);
  return {
    ...options,
    httpOnly: true as const,
    secure: true as const,
    sameSite: "none" as const,
    path: `${STAGING_BASE_PATH}/`,
  };
}

export function clearLocalAdminSessionCookie(_req: Request, res: Response): void {
  res.clearCookie(LOCAL_ADMIN_SESSION_COOKIE, {
    ...localAdminCookieOptions(),
    maxAge: -1,
  });
}

export function clearLocalAdminCsrfCookie(res: Response): void {
  res.clearCookie(LOCAL_ADMIN_CSRF_COOKIE, {
    ...localAdminCookieOptions(),
    maxAge: -1,
  });
}

export async function signLocalAdminSession(
  openId: string,
  sessionVersion: number,
): Promise<string> {
  const config = getLocalAdminRuntimeConfig();
  if (!config) throw new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
  if (!Number.isSafeInteger(sessionVersion) || sessionVersion < 0)
    throw new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
  const key = new TextEncoder().encode(config.sessionSecret);
  return new SignJWT({ v: 1, sv: sessionVersion })
    .setProtectedHeader({ alg: "HS256", typ: "JWT" })
    .setIssuer(SESSION_ISSUER)
    .setAudience(SESSION_AUDIENCE)
    .setSubject(openId)
    .setIssuedAt()
    .setExpirationTime("8h")
    .setJti(randomUUID())
    .sign(key);
}

export async function setLocalAdminSessionCookie(
  res: Response,
  openId: string,
  sessionVersion: number,
): Promise<void> {
  const token = await signLocalAdminSession(openId, sessionVersion);
  res.cookie(LOCAL_ADMIN_SESSION_COOKIE, token, {
    ...localAdminCookieOptions(),
    maxAge: LOCAL_ADMIN_SESSION_TTL_MS,
  });
}

export async function getLocalAdminSessionClaims(req: Request): Promise<{
  openId: string;
  sessionVersion: number;
} | null> {
  const config = getLocalAdminRuntimeConfig();
  if (!config) throw new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
  const token = parseCookieHeader(req.headers.cookie ?? "")[LOCAL_ADMIN_SESSION_COOKIE];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(config.sessionSecret),
      {
        algorithms: ["HS256"],
        issuer: SESSION_ISSUER,
        audience: SESSION_AUDIENCE,
        maxTokenAge: "8h",
      },
    );
    if (
      payload.v !== 1 ||
      typeof payload.sub !== "string" ||
      !payload.sub.startsWith("local-admin:") ||
      typeof payload.sv !== "number" ||
      !Number.isSafeInteger(payload.sv) ||
      payload.sv < 0
    ) return null;
    return { openId: payload.sub, sessionVersion: payload.sv };
  } catch {
    return null;
  }
}

export async function authenticateLocalAdminRequest(
  req: Request,
): Promise<AuthenticatedUser> {
  if (!isLocalAdminMode())
    throw new LocalAdminError(401, "AUTHENTICATION_REQUIRED");
  const claims = await getLocalAdminSessionClaims(req);
  if (!claims) throw new LocalAdminError(401, "AUTHENTICATION_REQUIRED");
  const current = await getActiveLocalAdminByOpenId(claims.openId);
  if (!current || current.account.sessionVersion !== claims.sessionVersion)
    throw new LocalAdminError(401, "AUTHENTICATION_REQUIRED");
  return {
    ...current.user,
    localAdmin: current.localAdmin,
  } as AuthenticatedUser;
}

/** Revokes the presented server-side version before clearing browser cookies. */
export async function logoutLocalAdminSession(
  req: Request,
  res: Response,
): Promise<void> {
  const claims = await getLocalAdminSessionClaims(req);
  if (claims) {
    await revokeLocalAdminSession(claims.openId, claims.sessionVersion);
  }
  clearLocalAdminSessionCookie(req, res);
  clearLocalAdminCsrfCookie(res);
}
