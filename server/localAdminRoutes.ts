import { randomBytes, createHash, timingSafeEqual } from "node:crypto";
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from "express";
import { parse as parseCookieHeader } from "cookie";
import {
  SUPER_ADMIN_USERNAME,
  hasAdminPermission,
  type AdminPermission,
} from "../shared/adminPermissions";
import {
  LocalAdminError,
  authenticateLocalAdmin,
  changeLocalAdminPassword,
  createInitialLocalAdmin,
  createLocalAdminAccount,
  disableLocalAdminAccount,
  getLocalAdminSetupStatus,
  listLocalAdminAccounts,
  patchLocalAdminAccount,
  revokeLocalAdminSession,
} from "./localAdminRepository";
import {
  LOCAL_ADMIN_CSRF_COOKIE,
  LOCAL_ADMIN_CSRF_TTL_MS,
  authenticateLocalAdminRequest,
  clearLocalAdminCsrfCookie,
  getLocalAdminRuntimeConfig,
  isLocalAdminMode,
  localAdminCookieOptions,
  logoutLocalAdminSession,
  setLocalAdminSessionCookie,
} from "./_core/localAdminAuth";

const JSON_BODY_LIMIT = "16kb";
const RATE_WINDOW_MS = 15 * 60 * 1000;
const MAX_RATE_KEYS = 4096;
const RATE_LIMITS = {
  login: 30,
  setup: 10,
  password: 30,
  read: 300,
  management: 120,
} as const;
const GLOBAL_LIMIT = 12_000;
const rateWindows = new Map<string, { startedAt: number; count: number }>();
let rateRequestCount = 0;
let globalWindow = { startedAt: Date.now(), count: 0 };

function sendError(res: Response, status: number, code: string) {
  res.set("Cache-Control", "no-store").status(status).json({ error: code });
}

function noStore(_req: Request, res: Response, next: NextFunction) {
  res.set("Cache-Control", "no-store");
  next();
}

function asyncRoute(handler: (req: Request, res: Response) => Promise<void>) {
  return (req: Request, res: Response, _next: NextFunction) => {
    void handler(req, res).catch(error => sendThrownError(res, error));
  };
}

function sendThrownError(res: Response, error: unknown) {
  if (error instanceof LocalAdminError) {
    sendError(res, error.status, error.code);
    return;
  }
  const statusCode =
    error && typeof error === "object" && "statusCode" in error
      ? Number((error as { statusCode?: unknown }).statusCode)
      : 0;
  if (statusCode === 403) {
    sendError(res, 401, "AUTHENTICATION_REQUIRED");
    return;
  }
  sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
}

function clientAddress(req: Request) {
  const raw = req.socket.remoteAddress ?? "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}

function boundedRateLimit() {
  return (req: Request, res: Response, next: NextFunction) => {
    res.set("Cache-Control", "no-store");
    const now = Date.now();
    if (now - globalWindow.startedAt >= RATE_WINDOW_MS) {
      globalWindow = { startedAt: now, count: 0 };
    }
    if (globalWindow.count >= GLOBAL_LIMIT) {
      sendError(res, 429, "RATE_LIMITED");
      return;
    }
    globalWindow.count += 1;
    if ((++rateRequestCount & 63) === 0) {
      for (const [key, window] of rateWindows) {
        if (now - window.startedAt >= RATE_WINDOW_MS) rateWindows.delete(key);
      }
    }
    const category =
      req.path === "/api/auth/local/login"
        ? "login"
        : req.path === "/api/auth/local/setup"
          ? "setup"
          : req.path === "/api/auth/local/change-password"
            ? "password"
            : req.method === "GET"
              ? "read"
              : "management";
    const key = `${category}:${clientAddress(req)}`;
    let window = rateWindows.get(key);
    if (!window || now - window.startedAt >= RATE_WINDOW_MS) {
      if (!window && rateWindows.size >= MAX_RATE_KEYS) {
        for (const [entry, candidate] of rateWindows) {
          if (now - candidate.startedAt >= RATE_WINDOW_MS)
            rateWindows.delete(entry);
        }
        if (rateWindows.size >= MAX_RATE_KEYS) {
          sendError(res, 429, "RATE_LIMITED");
          return;
        }
      }
      window = { startedAt: now, count: 0 };
      rateWindows.set(key, window);
    }
    if (window.count >= RATE_LIMITS[category]) {
      sendError(res, 429, "RATE_LIMITED");
      return;
    }
    window.count += 1;
    next();
  };
}

export function isLocalAdminMutationCsrfValid(input: {
  origin: string | undefined;
  configuredOrigin: string;
  authHeader: string | undefined;
  csrfHeader: string | undefined;
  csrfCookie: string | undefined;
}) {
  if (
    input.authHeader !== "1" ||
    input.origin !== input.configuredOrigin ||
    !input.csrfHeader ||
    !input.csrfCookie
  )
    return false;
  const cookieDigest = createHash("sha256")
    .update(input.csrfCookie, "utf8")
    .digest();
  const headerDigest = createHash("sha256")
    .update(input.csrfHeader, "utf8")
    .digest();
  return timingSafeEqual(cookieDigest, headerDigest);
}

function requireMutationProtection(
  req: Request,
  res: Response,
  next: NextFunction
) {
  const config = getLocalAdminRuntimeConfig();
  if (!config) {
    sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  const cookieNonce = parseCookieHeader(req.headers.cookie ?? "")[
    LOCAL_ADMIN_CSRF_COOKIE
  ];
  if (
    !isLocalAdminMutationCsrfValid({
      origin: req.get("Origin"),
      configuredOrigin: config.publicOrigin,
      authHeader: req.get("X-MarketMate-Auth"),
      csrfHeader: req.get("X-CSRF-Token"),
      csrfCookie: cookieNonce,
    })
  ) {
    sendError(res, 403, "CSRF_REQUIRED");
    return;
  }
  next();
}

function parseJsonBody(req: Request, res: Response, next: NextFunction) {
  if (!req.is(["application/json", "application/*+json"])) {
    sendError(res, 400, "INVALID_INPUT");
    return;
  }
  express.json({ limit: JSON_BODY_LIMIT })(req, res, error => {
    if (!error) return next();
    sendError(res, 400, "INVALID_INPUT");
  });
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}

function hasExactKeys(
  value: unknown,
  required: string[],
  optional: string[] = []
) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  return (
    required.every(key => keys.includes(key)) &&
    keys.every(key => required.includes(key) || optional.includes(key))
  );
}

function constantTimeSecretMatches(candidate: string, expected: string) {
  const left = createHash("sha256").update(candidate, "utf8").digest();
  const right = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(left, right);
}

async function requirePermission(req: Request, permission: AdminPermission) {
  const user = await authenticateLocalAdminRequest(req);
  if (user.localAdmin?.mustChangePassword)
    throw new LocalAdminError(403, "PASSWORD_CHANGE_REQUIRED");
  if (!user.localAdmin || !hasAdminPermission(user, permission))
    throw new LocalAdminError(403, "PERMISSION_DENIED");
  return user;
}

function toAccountResponse(row: {
  user: { id: number; name: string | null; lastSignedIn: Date | string };
  account: {
    username: string;
    isSuperAdmin: boolean;
    permissions: AdminPermission[];
    mustChangePassword: boolean;
    disabledAt: Date | null;
  };
}) {
  return {
    id: row.user.id,
    username: row.account.username,
    name: row.user.name ?? "",
    isSuperAdmin: row.account.isSuperAdmin,
    permissions: row.account.permissions,
    mustChangePassword: row.account.mustChangePassword,
    disabled: Boolean(row.account.disabledAt),
    lastSignedIn:
      row.user.lastSignedIn instanceof Date
        ? row.user.lastSignedIn.toISOString()
        : new Date(row.user.lastSignedIn).toISOString(),
  };
}

export function resetLocalAdminRateLimitsForTests() {
  rateWindows.clear();
  rateRequestCount = 0;
  globalWindow = { startedAt: Date.now(), count: 0 };
}

export function registerLocalAdminRoutes(app: Express): void {
  if (!isLocalAdminMode()) return;
  const rateLimit = boundedRateLimit();

  app.get(
    "/api/auth/local/status",
    noStore,
    rateLimit,
    asyncRoute(async (_req, res) => {
      if (!getLocalAdminRuntimeConfig()) {
        sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
        return;
      }
      const status = await getLocalAdminSetupStatus();
      res.set("Cache-Control", "no-store").json(status);
    })
  );

  app.get("/api/auth/local/csrf", noStore, rateLimit, (_req, res) => {
    if (!getLocalAdminRuntimeConfig()) {
      sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
      return;
    }
    const csrfToken = randomBytes(32).toString("base64url");
    res.cookie(LOCAL_ADMIN_CSRF_COOKIE, csrfToken, {
      ...localAdminCookieOptions(),
      maxAge: LOCAL_ADMIN_CSRF_TTL_MS,
    });
    res.set("Cache-Control", "no-store").json({ csrfToken });
  });

  app.post(
    "/api/auth/local/setup",
    noStore,
    rateLimit,
    requireMutationProtection,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      if (
        !hasExactKeys(req.body, ["setupToken", "password"]) ||
        typeof req.body.setupToken !== "string" ||
        typeof req.body.password !== "string"
      ) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      const config = getLocalAdminRuntimeConfig();
      if (!config) {
        sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
        return;
      }
      if (!constantTimeSecretMatches(req.body.setupToken, config.setupToken)) {
        sendError(res, 403, "SETUP_CLOSED");
        return;
      }
      const created = await createInitialLocalAdmin(
        SUPER_ADMIN_USERNAME,
        req.body.password
      );
      await setLocalAdminSessionCookie(
        res,
        created.user.openId,
        created.account.sessionVersion
      );
      clearLocalAdminCsrfCookie(res);
      res.set("Cache-Control", "no-store").status(201).json({ ok: true });
    })
  );

  app.post(
    "/api/auth/local/login",
    noStore,
    rateLimit,
    requireMutationProtection,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      if (
        !hasExactKeys(req.body, ["username", "password"]) ||
        typeof req.body.username !== "string" ||
        req.body.username.length > 128 ||
        typeof req.body.password !== "string" ||
        req.body.password.length > 128
      ) {
        sendError(res, 401, "INVALID_CREDENTIALS");
        return;
      }
      const current = await authenticateLocalAdmin(
        req.body.username,
        req.body.password
      );
      if (!current) {
        sendError(res, 401, "INVALID_CREDENTIALS");
        return;
      }
      await setLocalAdminSessionCookie(
        res,
        current.user.openId,
        current.account.sessionVersion
      );
      clearLocalAdminCsrfCookie(res);
      res.set("Cache-Control", "no-store").json({
        ok: true,
        mustChangePassword: current.account.mustChangePassword,
      });
    })
  );

  app.post(
    "/api/auth/local/change-password",
    noStore,
    rateLimit,
    requireMutationProtection,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      if (
        !hasExactKeys(req.body, ["currentPassword", "password"]) ||
        typeof req.body.currentPassword !== "string" ||
        typeof req.body.password !== "string"
      ) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      const user = await authenticateLocalAdminRequest(req);
      const updated = await changeLocalAdminPassword(
        user.openId,
        req.body.currentPassword,
        req.body.password
      );
      await setLocalAdminSessionCookie(
        res,
        updated.openId,
        updated.sessionVersion
      );
      clearLocalAdminCsrfCookie(res);
      res
        .set("Cache-Control", "no-store")
        .json({ ok: true, mustChangePassword: false });
    })
  );

  app.post(
    "/api/auth/local/logout",
    noStore,
    rateLimit,
    requireMutationProtection,
    asyncRoute(async (req, res) => {
      await logoutLocalAdminSession(req, res);
      res.set("Cache-Control", "no-store").json({ ok: true });
    })
  );

  app.get(
    "/api/admin/users",
    noStore,
    rateLimit,
    asyncRoute(async (req, res) => {
      await requirePermission(req, "users.view");
      if (
        Object.keys(req.query).some(key => key !== "search") ||
        (req.query.search !== undefined && typeof req.query.search !== "string")
      ) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      const search =
        typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search.length > 200) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      res
        .set("Cache-Control", "no-store")
        .json({ accounts: await listLocalAdminAccounts(search) });
    })
  );

  app.post(
    "/api/admin/users",
    noStore,
    rateLimit,
    requireMutationProtection,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      if (
        !hasExactKeys(
          req.body,
          ["username", "name", "password", "permissions"],
          ["isSuperAdmin"]
        )
      ) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      const actor = await requirePermission(req, "users.create");
      const created = await createLocalAdminAccount(actor.openId, req.body);
      res
        .set("Cache-Control", "no-store")
        .status(201)
        .json({ account: toAccountResponse(created) });
    })
  );

  app.patch(
    "/api/admin/users/:id",
    noStore,
    rateLimit,
    requireMutationProtection,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      if (!isPlainObject(req.body)) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      const actor = await requirePermission(req, "users.edit");
      const updated = await patchLocalAdminAccount(actor.openId, id, req.body);
      res
        .set("Cache-Control", "no-store")
        .json({ account: toAccountResponse(updated) });
    })
  );

  app.delete(
    "/api/admin/users/:id",
    noStore,
    rateLimit,
    requireMutationProtection,
    asyncRoute(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        sendError(res, 400, "INVALID_INPUT");
        return;
      }
      const actor = await requirePermission(req, "users.delete");
      await disableLocalAdminAccount(actor.openId, id);
      res.set("Cache-Control", "no-store").status(204).end();
    })
  );
}
