// server/_core/index.ts
import "dotenv/config";
import express6 from "express";
import { createServer } from "http";
import { createExpressMiddleware } from "@trpc/server/adapters/express";

// shared/const.ts
var COOKIE_NAME = "webdev_app_session";
var ONE_YEAR_MS = 1e3 * 60 * 60 * 24 * 365;
var AXIOS_TIMEOUT_MS = 3e4;
function scopedCookieName(name, basePath) {
  const segment = basePath.replace(/^\/+|\/+$/g, "");
  if (!segment) return name;
  const suffix = segment.replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "");
  return suffix ? `${name}_${suffix}` : name;
}
var UNAUTHED_ERR_MSG = "Please login (10001)";
var NOT_ADMIN_ERR_MSG = "You do not have required permission (10002)";
var OAUTH_STATE_COOKIE = "__Host-oauth_state";
var decodeOAuthState = (state) => {
  let decoded;
  try {
    decoded = atob(state);
  } catch {
    return { redirectUri: "" };
  }
  try {
    const parsed = JSON.parse(decoded);
    if (parsed && typeof parsed.redirectUri === "string") return parsed;
  } catch {
  }
  return { redirectUri: decoded };
};

// server/_core/oauth.ts
import { parse as parseCookieHeader4 } from "cookie";

// server/db.ts
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { createPool } from "mysql2";

// drizzle/schema.ts
import {
  boolean,
  bigint,
  int,
  json,
  mysqlEnum,
  mysqlTable,
  text,
  timestamp,
  varchar
} from "drizzle-orm/mysql-core";
var users = mysqlTable("users", {
  id: int("id").autoincrement().primaryKey(),
  openId: varchar("openId", { length: 64 }).notNull().unique(),
  name: text("name"),
  email: varchar("email", { length: 320 }),
  loginMethod: varchar("loginMethod", { length: 64 }),
  role: mysqlEnum("role", ["user", "staff", "admin"]).default("user").notNull(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull(),
  lastSignedIn: timestamp("lastSignedIn").defaultNow().notNull()
});
var productImages = mysqlTable("productImages", {
  key: varchar("key", { length: 255 }).primaryKey(),
  uploaderOpenId: varchar("uploaderOpenId", { length: 64 }).notNull(),
  mimeType: mysqlEnum("mimeType", [
    "image/jpeg",
    "image/png",
    "image/webp"
  ]).notNull(),
  sizeBytes: int("sizeBytes", { unsigned: true }).notNull(),
  originalFileName: varchar("originalFileName", { length: 255 }),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});
var products = mysqlTable("products", {
  id: varchar("id", { length: 36 }).primaryKey(),
  names: json("names").$type().notNull(),
  descriptions: json("descriptions").$type().notNull(),
  category: mysqlEnum("category", ["men", "women", "streetwear"]).notNull(),
  prices: json("prices").$type().notNull(),
  imageKey: varchar("imageKey", { length: 255 }),
  color: varchar("color", { length: 7 }).default("#ded6c6").notNull(),
  bestSeller: boolean("bestSeller").default(false).notNull(),
  newArrival: boolean("newArrival").default(false).notNull(),
  published: boolean("published").default(false).notNull(),
  isSample: boolean("isSample").default(false).notNull(),
  deletedAt: timestamp("deletedAt"),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
});
var orders = mysqlTable("orders", {
  id: varchar("id", { length: 36 }).primaryKey(),
  reference: varchar("reference", { length: 35 }).notNull().unique(),
  idempotencyKey: varchar("idempotencyKey", { length: 36 }).notNull().unique(),
  requestHash: varchar("requestHash", { length: 64 }).notNull(),
  language: mysqlEnum("language", ["lo", "th", "en", "vi"]).notNull(),
  customerName: varchar("customerName", { length: 200 }).notNull(),
  contact: varchar("contact", { length: 200 }).notNull(),
  deliveryAddress: text("deliveryAddress").notNull(),
  customerNote: text("customerNote").notNull(),
  itemCount: int("itemCount", { unsigned: true }).notNull(),
  subtotalLak: bigint("subtotalLak", {
    mode: "number",
    unsigned: true
  }).notNull(),
  shippingLak: bigint("shippingLak", { mode: "number", unsigned: true }),
  paymentState: mysqlEnum("paymentState", [
    "unpaid",
    "reported",
    "verified",
    "rejected"
  ]).default("unpaid").notNull(),
  fulfillmentState: mysqlEnum("fulfillmentState", [
    "pending",
    "supplier_ordered",
    "in_transit_vietnam",
    "halfway",
    "arrived_laos",
    "laos_warehouse",
    "local_delivery",
    "delivered"
  ]).default("pending").notNull(),
  paymentReport: json("paymentReport").$type(),
  createdAt: timestamp("createdAt").defaultNow().notNull(),
  updatedAt: timestamp("updatedAt").defaultNow().onUpdateNow().notNull()
});
var orderItems = mysqlTable("orderItems", {
  id: varchar("id", { length: 36 }).primaryKey(),
  orderId: varchar("orderId", { length: 36 }).notNull().references(() => orders.id, { onDelete: "cascade" }),
  productId: varchar("productId", { length: 36 }).notNull(),
  names: json("names").$type().notNull(),
  quantity: int("quantity", { unsigned: true }).notNull(),
  unitPriceLak: bigint("unitPriceLak", {
    mode: "number",
    unsigned: true
  }).notNull(),
  lineTotalLak: bigint("lineTotalLak", {
    mode: "number",
    unsigned: true
  }).notNull()
});
var orderEvents = mysqlTable("orderEvents", {
  id: int("id", { unsigned: true }).autoincrement().primaryKey(),
  orderId: varchar("orderId", { length: 36 }).notNull().references(() => orders.id, { onDelete: "cascade" }),
  kind: mysqlEnum("kind", [
    "created",
    "payment",
    "fulfillment",
    "shipping"
  ]).notNull(),
  fromState: varchar("fromState", { length: 64 }),
  toState: varchar("toState", { length: 128 }).notNull(),
  actorOpenId: varchar("actorOpenId", { length: 64 }),
  actorRole: mysqlEnum("actorRole", [
    "user",
    "staff",
    "admin",
    "customer"
  ]).notNull(),
  note: text("note"),
  createdAt: timestamp("createdAt").defaultNow().notNull()
});

// server/_core/env.ts
var ENV = {
  get appId() {
    return process.env.MANUS_PROJECT_ID ?? "";
  },
  get cookieSecret() {
    return process.env.MANUS_JWT_SECRET ?? "";
  },
  get databaseUrl() {
    return process.env.DATABASE_URL ?? "";
  },
  get oAuthServerUrl() {
    return process.env.MANUS_OAUTH_API_URL ?? "";
  },
  // Preserve the legacy hint when supplied; otherwise roles remain application data.
  get ownerOpenId() {
    return process.env.OWNER_OPEN_ID ?? "";
  },
  get isProduction() {
    return true;
  },
  get forgeApiUrl() {
    return process.env.MANUS_API_URL ?? "";
  },
  get forgeApiKey() {
    return process.env.MANUS_API_KEY ?? "";
  }
};

// server/db.ts
var _pool = null;
var _db = null;
function isDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL);
}
var safeDatabaseErrorCodes = /* @__PURE__ */ new Set([
  "ER_ACCESS_DENIED_ERROR",
  "ER_ACCESS_DENIED_NO_PASSWORD_ERROR",
  "ER_BAD_DB_ERROR",
  "ER_BAD_HOST_ERROR",
  "ER_CON_COUNT_ERROR",
  "ER_DBACCESS_DENIED_ERROR",
  "ER_HANDSHAKE_ERROR",
  "ER_HOST_IS_BLOCKED",
  "ER_HOST_NOT_PRIVILEGED",
  "ER_NOT_SUPPORTED_AUTH_MODE",
  "ER_PLUGIN_IS_NOT_LOADED",
  "ER_SERVER_SHUTDOWN",
  "ER_TOO_MANY_USER_CONNECTIONS",
  "EAI_AGAIN",
  "ECONNREFUSED",
  "ECONNRESET",
  "EHOSTUNREACH",
  "EPIPE",
  "ENOTFOUND",
  "ERR_INVALID_URL",
  "ETIMEDOUT",
  "PROTOCOL_CONNECTION_LOST",
  "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR"
]);
function getDatabaseErrorCode(error) {
  let current = error;
  const seen = /* @__PURE__ */ new Set();
  let code = null;
  for (let depth = 0; depth < 6; depth++) {
    if (!current || typeof current !== "object" || seen.has(current)) break;
    seen.add(current);
    const { code: candidate, cause } = current;
    if (typeof candidate === "string" && safeDatabaseErrorCodes.has(candidate)) {
      code = candidate;
    }
    current = cause;
  }
  return code ?? "UNKNOWN";
}
var lastLoggedDatabaseError = null;
function logDatabaseFailure(stage, error) {
  const code = getDatabaseErrorCode(error);
  const now = Date.now();
  if (lastLoggedDatabaseError?.code === code && now - lastLoggedDatabaseError.at < 6e4) {
    return;
  }
  lastLoggedDatabaseError = { code, at: now };
  console.warn(`[Database] ${stage} failed; code=${code}`);
}
async function getDb() {
  if (_db) return _db;
  const connectionString = process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL;
  if (!connectionString) return null;
  try {
    _pool = createPool({
      uri: connectionString,
      connectionLimit: 10,
      maxIdle: 5,
      idleTimeout: 24e4,
      enableKeepAlive: true,
      waitForConnections: true,
      queueLimit: 0
    });
    _db = drizzle(_pool);
    return _db;
  } catch (error) {
    logDatabaseFailure("Connection pool initialization", error);
    _pool = null;
    _db = null;
    return null;
  }
}
var transientReadErrorCodes = /* @__PURE__ */ new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "PROTOCOL_CONNECTION_LOST",
  "ER_SERVER_SHUTDOWN"
]);
function isTransientConnectionError(error) {
  let current = error;
  const seen = /* @__PURE__ */ new Set();
  for (let depth = 0; depth < 6; depth++) {
    if (!current || typeof current !== "object" || seen.has(current))
      return false;
    seen.add(current);
    const { code, cause } = current;
    if (typeof code === "string" && transientReadErrorCodes.has(code))
      return true;
    current = cause;
  }
  return false;
}
async function retryRead(operation) {
  try {
    return await operation();
  } catch (error) {
    if (!isTransientConnectionError(error)) throw error;
    return operation();
  }
}
async function pingDatabase() {
  const db = await getDb();
  if (!db) return false;
  try {
    await retryRead(() => db.execute(sql`select 1`));
    return true;
  } catch (error) {
    logDatabaseFailure("Health check", error);
    throw error;
  }
}
async function upsertUser(user) {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }
  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }
  const values = { openId: user.openId };
  const updateSet = {};
  const textFields = ["name", "email", "loginMethod"];
  const assignNullable = (field) => {
    const value = user[field];
    if (value === void 0) return;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  };
  textFields.forEach(assignNullable);
  if (user.lastSignedIn !== void 0) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== void 0) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    values.role = "admin";
  }
  if (!values.lastSignedIn) values.lastSignedIn = /* @__PURE__ */ new Date();
  if (Object.keys(updateSet).length === 0) {
    updateSet.lastSignedIn = /* @__PURE__ */ new Date();
  }
  await db.insert(users).values(values).onDuplicateKeyUpdate({ set: updateSet });
}
async function getUserByOpenId(openId) {
  const db = await getDb();
  if (!db) return void 0;
  const result = await retryRead(
    () => db.select().from(users).where(eq(users.openId, openId)).limit(1)
  );
  return result.length > 0 ? result[0] : void 0;
}

// server/_core/basePath.ts
function normalizeServerBasePath(value) {
  if (!value || value === "/") return "";
  const clean = value.trim().replace(/^\/+|\/+$/g, "");
  if (!clean || clean.split("/").some(
    (part) => part === "." || part === ".." || !/^[A-Za-z0-9._~-]+$/.test(part)
  ))
    throw new Error("Invalid MARKETMATE_BASE_PATH");
  return `/${clean}`;
}
function getServerBasePath(env = process.env) {
  return normalizeServerBasePath(env.MARKETMATE_BASE_PATH);
}
function stripApplicationBasePath(requestUrl, basePath) {
  if (!basePath) return requestUrl;
  const pathname = requestUrl.split("?", 1)[0];
  if (pathname !== basePath && !pathname.startsWith(`${basePath}/`))
    return requestUrl;
  const remainder = requestUrl.slice(basePath.length);
  return !remainder || remainder.startsWith("?") ? `/${remainder}` : remainder;
}

// server/_core/cookies.ts
function getSessionCookieOptions(_req) {
  const basePath = getServerBasePath();
  return {
    httpOnly: true,
    path: basePath ? `${basePath}/` : "/",
    sameSite: "none",
    secure: true
  };
}

// shared/_core/errors.ts
var HttpError = class extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
    this.name = "HttpError";
  }
};
var ForbiddenError = (msg) => new HttpError(403, msg);

// server/_core/sdk.ts
import axios from "axios";
import { parse as parseCookieHeader3 } from "cookie";
import { SignJWT as SignJWT2, jwtVerify as jwtVerify2 } from "jose";

// server/_core/firebaseAuth.ts
import { createHash } from "node:crypto";
import { parse as parseCookieHeader } from "cookie";
var STAGING_BASE_PATH = "/marketmate-stage2";
var ADMIN_APP_NAME = "marketmate-firebase-password-marketmate-stage2";
var FIREBASE_SESSION_COOKIE = "__Secure-marketmate_firebase_session_marketmate_stage2";
var FirebaseAuthUnavailableError = class extends Error {
  constructor() {
    super("Firebase authentication is unavailable");
    this.name = "FirebaseAuthUnavailableError";
  }
};
var adminAuth;
function isFirebasePasswordMode() {
  if (process.env.MARKETMATE_AUTH_PROVIDER !== "firebase-password")
    return false;
  if (getServerBasePath() !== STAGING_BASE_PATH) {
    throw new Error(
      "firebase-password authentication is only permitted at /marketmate-stage2"
    );
  }
  return true;
}
function firebaseSessionCookieName() {
  return FIREBASE_SESSION_COOKIE;
}
function firebaseUserOpenId(projectId, uid) {
  const digest = createHash("sha256").update("marketmate/firebase-user-openid/v1\0", "utf8").update(projectId, "utf8").update("\0", "utf8").update(uid, "utf8").digest("hex").slice(0, 48);
  return `firebase:${digest}`;
}
function requiredFirebaseConfig() {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!projectId || !clientEmail || !privateKey?.trim() || !clientEmail.includes("@")) {
    throw new FirebaseAuthUnavailableError();
  }
  return { projectId, clientEmail, privateKey };
}
async function getFirebaseAdminAuth() {
  if (process.env.FIREBASE_AUTH_EMULATOR_HOST) {
    throw new FirebaseAuthUnavailableError();
  }
  if (!isFirebasePasswordMode()) throw new FirebaseAuthUnavailableError();
  if (adminAuth) return adminAuth;
  const serviceAccount = requiredFirebaseConfig();
  try {
    const [{ cert, initializeApp }, { getAuth }] = await Promise.all([
      import("firebase-admin/app"),
      import("firebase-admin/auth")
    ]);
    const app = initializeApp(
      {
        credential: cert(serviceAccount),
        projectId: serviceAccount.projectId
      },
      ADMIN_APP_NAME
    );
    adminAuth = getAuth(app);
    return adminAuth;
  } catch {
    throw new FirebaseAuthUnavailableError();
  }
}
function clearFirebaseSessionCookie(req, res) {
  res.clearCookie(firebaseSessionCookieName(), {
    ...getSessionCookieOptions(req),
    maxAge: -1
  });
}
function isVerifiedPasswordIdentity(decoded) {
  const claims = decoded;
  return claims.email_verified === true && claims.firebase?.sign_in_provider === "password" && typeof claims.uid === "string" && claims.uid.length > 0;
}
function isInvalidFirebaseCredential(error) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return (/* @__PURE__ */ new Set([
    "auth/argument-error",
    "auth/invalid-id-token",
    "auth/invalid-session-cookie",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/session-cookie-expired",
    "auth/session-cookie-revoked",
    "auth/user-disabled",
    "auth/user-not-found"
  ])).has(code);
}
async function authenticateFirebaseRequest(req) {
  if (!isFirebasePasswordMode()) {
    throw ForbiddenError("Invalid session cookie");
  }
  const cookies = parseCookieHeader(req.headers.cookie ?? "");
  const sessionCookie = cookies[firebaseSessionCookieName()];
  if (!sessionCookie) throw ForbiddenError("Invalid session cookie");
  const auth = await getFirebaseAdminAuth();
  let decoded;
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
  const claims = decoded;
  const projectId = requiredFirebaseConfig().projectId;
  const openId = firebaseUserOpenId(projectId, claims.uid);
  const user = await getUserByOpenId(openId);
  if (!user) throw ForbiddenError("User not found");
  if (user.loginMethod !== "firebase-password") {
    throw ForbiddenError("Invalid session cookie");
  }
  if (typeof claims.email === "string" && typeof user.email === "string" && claims.email.trim().toLowerCase() !== user.email.trim().toLowerCase()) {
    throw ForbiddenError("Invalid session cookie");
  }
  return user;
}

// server/_core/localAdminAuth.ts
import { randomUUID as randomUUID2 } from "node:crypto";
import { parse as parseCookieHeader2 } from "cookie";
import { SignJWT, jwtVerify } from "jose";

// server/localAdminRepository.ts
import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual
} from "node:crypto";
import { and, asc, eq as eq2, isNull, like, or } from "drizzle-orm";

// shared/adminPermissions.ts
var ADMIN_PERMISSIONS = [
  "orders.view",
  "orders.manage",
  "products.view",
  "products.create",
  "products.edit",
  "products.delete",
  "users.view",
  "users.create",
  "users.edit",
  "users.delete"
];
var SUPER_ADMIN_USERNAME = "ztcpszw1_mangostorelao";
function hasAdminPermission(user, permission) {
  if (!user) return false;
  if (user.localAdmin) {
    if (user.localAdmin.mustChangePassword) return false;
    return user.localAdmin.isSuperAdmin || user.localAdmin.permissions.includes(permission);
  }
  return user.role === "admin" || user.role === "staff" && permission.startsWith("orders.");
}
function validPermissions(value) {
  return Array.isArray(value) && value.length <= ADMIN_PERMISSIONS.length && new Set(value).size === value.length && value.every((item) => ADMIN_PERMISSIONS.includes(item)) && value.every(
    (item) => item.endsWith(".view") || value.includes(`${item.split(".")[0]}.view`)
  );
}

// drizzle/localAdminSchema.ts
import {
  boolean as boolean2,
  int as int2,
  json as json2,
  mysqlTable as mysqlTable2,
  timestamp as timestamp2,
  uniqueIndex,
  varchar as varchar2
} from "drizzle-orm/mysql-core";
var localAdminAccounts = mysqlTable2(
  "localAdminAccounts",
  {
    userId: int2("userId").primaryKey().references(() => users.id, { onDelete: "restrict" }),
    username: varchar2("username", { length: 64 }).notNull(),
    passwordHash: varchar2("passwordHash", { length: 256 }).notNull(),
    isSuperAdmin: boolean2("isSuperAdmin").default(false).notNull(),
    permissions: json2("permissions").$type().notNull(),
    mustChangePassword: boolean2("mustChangePassword").default(true).notNull(),
    sessionVersion: int2("sessionVersion", { unsigned: true }).default(0).notNull(),
    disabledAt: timestamp2("disabledAt"),
    failedAttempts: int2("failedAttempts", { unsigned: true }).default(0).notNull(),
    lockedUntil: timestamp2("lockedUntil"),
    createdAt: timestamp2("createdAt").defaultNow().notNull(),
    updatedAt: timestamp2("updatedAt").defaultNow().onUpdateNow().notNull()
  },
  (table) => ({
    usernameUnique: uniqueIndex("localAdminAccounts_username_unique").on(
      table.username
    )
  })
);
var localAdminSetup = mysqlTable2("localAdminSetup", {
  id: int2("id", { unsigned: true }).primaryKey(),
  consumed: boolean2("consumed").default(false).notNull(),
  consumedAt: timestamp2("consumedAt"),
  updatedAt: timestamp2("updatedAt").defaultNow().onUpdateNow().notNull()
});

// server/localAdminRepository.ts
var SCRYPT_N = 32768;
var SCRYPT_R = 8;
var SCRYPT_P = 3;
var SCRYPT_KEY_BYTES = 64;
var SCRYPT_MAXMEM = 128 * 1024 * 1024;
var LOGIN_FAILURE_LIMIT = 5;
var LOGIN_LOCK_MS = 15 * 60 * 1e3;
var USERNAME_PATTERN = /^[a-z0-9_][a-z0-9_.-]{2,63}$/;
var USER_OPEN_ID_PREFIX = "local-admin:";
var LocalAdminError = class extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
    this.name = "LocalAdminError";
  }
};
function unavailable() {
  return new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
}
function databaseError(error) {
  if (error instanceof LocalAdminError) throw error;
  throw unavailable();
}
function normalizeUsername(value) {
  if (typeof value !== "string") return null;
  if (!/^[A-Za-z0-9_.-]+$/.test(value)) return null;
  const normalized = value.toLowerCase();
  return USERNAME_PATTERN.test(normalized) ? normalized : null;
}
function isLocalAdminPasswordValid(value) {
  return typeof value === "string" && value.length >= 12 && value.length <= 128;
}
function validateLocalAdminName(value) {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 120 ? name : null;
}
function passwordHashParts(encoded) {
  const match = /^scrypt\$N=32768,r=8,p=3\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/.exec(
    encoded
  );
  if (!match) return null;
  const salt = Buffer.from(match[1], "base64url");
  const key = Buffer.from(match[2], "base64url");
  if (salt.length !== 16 || key.length !== SCRYPT_KEY_BYTES) return null;
  return { salt, key };
}
async function hashLocalAdminPassword(password) {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `scrypt$N=32768,r=8,p=3$${salt.toString("base64url")}$${key.toString("base64url")}`;
}
async function verifyLocalAdminPassword(password, encoded) {
  const parts = passwordHashParts(encoded);
  if (!parts) return false;
  const actual = await deriveKey(password, parts.salt, parts.key.length);
  return actual.length === parts.key.length && timingSafeEqual(actual, parts.key);
}
function deriveKey(password, salt, length = SCRYPT_KEY_BYTES) {
  return new Promise((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      length,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM },
      (error, derived) => error ? reject(error) : resolve(derived)
    );
  });
}
var DUMMY_PASSWORD_HASH = "scrypt$N=32768,r=8,p=3$bWt0bWF0ZS1kdW1teS12MQ$IgVaBVDtPSq8EaJXfkUaMQM4UQXxXyGBKPHkftiAddCPtejKsO0-RGx60t4sFM06v9dlRM8MEYnvni6JbSK0Dg";
async function database() {
  const db = await getDb();
  if (!db) throw unavailable();
  return db;
}
async function lockSetupSentinel(tx) {
  const [sentinel] = await tx.select().from(localAdminSetup).where(eq2(localAdminSetup.id, 1)).limit(1).for("update");
  if (!sentinel) throw unavailable();
  return sentinel;
}
async function findJoinedByOpenId(tx, openId, lock = false) {
  let query = tx.select({ account: localAdminAccounts, user: users }).from(localAdminAccounts).innerJoin(users, eq2(users.id, localAdminAccounts.userId)).where(eq2(users.openId, openId)).limit(1);
  if (lock) query = query.for("update");
  const rows = await query;
  return rows[0];
}
async function findJoinedByUsername(tx, username, lock = false) {
  let query = tx.select({ account: localAdminAccounts, user: users }).from(localAdminAccounts).innerJoin(users, eq2(users.id, localAdminAccounts.userId)).where(eq2(localAdminAccounts.username, username)).limit(1);
  if (lock) query = query.for("update");
  const rows = await query;
  return rows[0];
}
function normalizedPermissions(value) {
  if (!validPermissions(value)) throw unavailable();
  return [...value];
}
function toLocalIdentity(account) {
  return {
    username: account.username,
    isSuperAdmin: account.isSuperAdmin,
    permissions: normalizedPermissions(account.permissions),
    mustChangePassword: account.mustChangePassword
  };
}
function withoutPasswordHash(row) {
  const { passwordHash: _passwordHash, ...account } = row.account;
  return { account, user: row.user };
}
function hasPermission(account, permission) {
  if (account.mustChangePassword) return false;
  return account.isSuperAdmin || normalizedPermissions(account.permissions).includes(permission);
}
function nextSessionVersion(version) {
  if (!Number.isSafeInteger(version) || version < 0 || version >= 4294967294)
    throw unavailable();
  return version + 1;
}
function openIdForNewUser() {
  return `${USER_OPEN_ID_PREFIX}${randomUUID()}`;
}
function duplicateEntry(error) {
  let current = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    const detail = current;
    if (detail.code === "ER_DUP_ENTRY") return true;
    current = detail.cause;
  }
  return false;
}
async function insertLocalAccount(tx, input) {
  const now = /* @__PURE__ */ new Date();
  const openId = openIdForNewUser();
  await tx.insert(users).values({
    openId,
    name: input.name,
    email: null,
    loginMethod: "local-password",
    role: input.isSuperAdmin ? "admin" : "staff",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now
  });
  const [createdUser] = await tx.select({ id: users.id }).from(users).where(eq2(users.openId, openId)).limit(1);
  if (!createdUser) throw unavailable();
  const [duplicate] = await tx.select({ userId: localAdminAccounts.userId }).from(localAdminAccounts).where(eq2(localAdminAccounts.username, input.username)).limit(1);
  if (duplicate) throw new LocalAdminError(409, "USERNAME_TAKEN");
  await tx.insert(localAdminAccounts).values({
    userId: createdUser.id,
    username: input.username,
    passwordHash: input.passwordHash,
    isSuperAdmin: input.isSuperAdmin,
    permissions: input.permissions,
    mustChangePassword: input.mustChangePassword,
    sessionVersion: 0,
    disabledAt: null,
    failedAttempts: 0,
    lockedUntil: null,
    createdAt: now,
    updatedAt: now
  });
  const joined = await findJoinedByOpenId(tx, openId);
  if (!joined) throw unavailable();
  return joined;
}
async function getLocalAdminSetupStatus() {
  try {
    const db = await database();
    const [sentinel] = await retryRead(
      () => db.select().from(localAdminSetup).where(eq2(localAdminSetup.id, 1)).limit(1)
    );
    if (!sentinel) throw unavailable();
    const [superAccount] = await retryRead(
      () => db.select({ userId: localAdminAccounts.userId }).from(localAdminAccounts).where(eq2(localAdminAccounts.isSuperAdmin, true)).limit(1)
    );
    return {
      setupRequired: !sentinel.consumed && !superAccount,
      username: SUPER_ADMIN_USERNAME
    };
  } catch (error) {
    return databaseError(error);
  }
}
async function createInitialLocalAdmin(usernameInput, password) {
  const username = normalizeUsername(usernameInput);
  if (username !== SUPER_ADMIN_USERNAME || !isLocalAdminPasswordValid(password))
    throw new LocalAdminError(400, "INVALID_INPUT");
  const passwordHash = await hashLocalAdminPassword(password);
  try {
    const db = await database();
    return await db.transaction(async (tx) => {
      const sentinel = await lockSetupSentinel(tx);
      const [existingSuper] = await tx.select({ userId: localAdminAccounts.userId }).from(localAdminAccounts).where(eq2(localAdminAccounts.isSuperAdmin, true)).limit(1).for("update");
      if (sentinel.consumed || existingSuper)
        throw new LocalAdminError(409, "SETUP_CLOSED");
      const joined = await insertLocalAccount(tx, {
        username,
        name: username,
        passwordHash,
        permissions: [],
        isSuperAdmin: true,
        mustChangePassword: false
      });
      await tx.update(localAdminSetup).set({ consumed: true, consumedAt: /* @__PURE__ */ new Date(), updatedAt: /* @__PURE__ */ new Date() }).where(eq2(localAdminSetup.id, 1));
      return withoutPasswordHash(joined);
    });
  } catch (error) {
    if (error instanceof LocalAdminError) throw error;
    if (duplicateEntry(error)) throw new LocalAdminError(409, "SETUP_CLOSED");
    return databaseError(error);
  }
}
async function authenticateLocalAdmin(usernameInput, password) {
  const username = normalizeUsername(usernameInput);
  const safeUsername = username ?? "";
  try {
    const db = await database();
    return await db.transaction(async (tx) => {
      await lockSetupSentinel(tx);
      const row = username ? await findJoinedByUsername(tx, safeUsername, true) : void 0;
      if (!row) {
        await verifyLocalAdminPassword(password, DUMMY_PASSWORD_HASH);
        return null;
      }
      const passwordMatches = await verifyLocalAdminPassword(
        password,
        row.account.passwordHash
      );
      const now = /* @__PURE__ */ new Date();
      const locked = row.account.lockedUntil !== null && row.account.lockedUntil.getTime() > now.getTime();
      if (!passwordMatches || locked || row.account.disabledAt) {
        if (!locked && !row.account.disabledAt) {
          const failedAttempts = Math.min(
            row.account.failedAttempts + 1,
            LOGIN_FAILURE_LIMIT
          );
          await tx.update(localAdminAccounts).set({
            failedAttempts,
            lockedUntil: failedAttempts >= LOGIN_FAILURE_LIMIT ? new Date(now.getTime() + LOGIN_LOCK_MS) : null,
            updatedAt: now
          }).where(eq2(localAdminAccounts.userId, row.account.userId));
        }
        return null;
      }
      await tx.update(localAdminAccounts).set({ failedAttempts: 0, lockedUntil: null, updatedAt: now }).where(eq2(localAdminAccounts.userId, row.account.userId));
      await tx.update(users).set({ lastSignedIn: now }).where(eq2(users.id, row.user.id));
      return withoutPasswordHash({
        account: {
          ...row.account,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: now
        },
        user: { ...row.user, lastSignedIn: now }
      });
    });
  } catch (error) {
    return databaseError(error);
  }
}
async function getActiveLocalAdminByOpenId(openId) {
  try {
    const db = await database();
    const row = await retryRead(() => findJoinedByOpenId(db, openId));
    if (!row || row.account.disabledAt) return null;
    const safe = withoutPasswordHash(row);
    return { ...safe, localAdmin: toLocalIdentity(row.account) };
  } catch (error) {
    return databaseError(error);
  }
}
async function activeActorInTransaction(tx, actorOpenId) {
  const row = await findJoinedByOpenId(tx, actorOpenId, true);
  if (!row || row.account.disabledAt)
    throw new LocalAdminError(403, "PERMISSION_DENIED");
  return row;
}
async function assertLocalPermissionInTransaction(tx, actorOpenId, permission) {
  if (!isLocalAdminMode()) return;
  await lockSetupSentinel(tx);
  const actor = await activeActorInTransaction(tx, actorOpenId);
  if (actor.account.mustChangePassword)
    throw new LocalAdminError(403, "PASSWORD_CHANGE_REQUIRED");
  if (!hasPermission(actor.account, permission))
    throw new LocalAdminError(403, "PERMISSION_DENIED");
}
async function requirePermissionInTransaction(tx, actorOpenId, permission) {
  const actor = await activeActorInTransaction(tx, actorOpenId);
  if (actor.account.mustChangePassword)
    throw new LocalAdminError(403, "PASSWORD_CHANGE_REQUIRED");
  if (!hasPermission(actor.account, permission))
    throw new LocalAdminError(403, "PERMISSION_DENIED");
  return actor;
}
function containsUserManagementPermission(permissions) {
  return permissions.some((permission) => permission.startsWith("users."));
}
function canLocalAdminGrantPermissions(actor, requested, isSuperAdmin) {
  if (actor.isSuperAdmin) return true;
  const own = normalizedPermissions(actor.permissions);
  return !isSuperAdmin && !containsUserManagementPermission(requested) && requested.every((permission) => own.includes(permission));
}
function canNonSuperEditLocalAdminTarget(actor, target) {
  const actorPermissions = normalizedPermissions(actor.permissions);
  const targetPermissions = normalizedPermissions(target.permissions);
  return !target.isSuperAdmin && !containsUserManagementPermission(targetPermissions) && targetPermissions.every((permission) => actorPermissions.includes(permission));
}
async function createLocalAdminAccount(actorOpenId, input) {
  const username = normalizeUsername(input.username);
  const name = validateLocalAdminName(input.name);
  if (!username || !name || !isLocalAdminPasswordValid(input.password) || !validPermissions(input.permissions) || input.isSuperAdmin !== void 0 && typeof input.isSuperAdmin !== "boolean")
    throw new LocalAdminError(400, "INVALID_INPUT");
  const passwordHash = await hashLocalAdminPassword(input.password);
  const requestedSuper = input.isSuperAdmin === true;
  try {
    const db = await database();
    return await db.transaction(async (tx) => {
      await lockSetupSentinel(tx);
      const actor = await requirePermissionInTransaction(
        tx,
        actorOpenId,
        "users.create"
      );
      const requested = [...input.permissions];
      if (!canLocalAdminGrantPermissions(actor.account, requested, requestedSuper))
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      return withoutPasswordHash(
        await insertLocalAccount(tx, {
          username,
          name,
          passwordHash,
          permissions: requested,
          isSuperAdmin: requestedSuper,
          mustChangePassword: true
        })
      );
    });
  } catch (error) {
    if (error instanceof LocalAdminError) throw error;
    if (duplicateEntry(error)) throw new LocalAdminError(409, "USERNAME_TAKEN");
    return databaseError(error);
  }
}
async function patchLocalAdminAccount(actorOpenId, targetUserId, input) {
  const keys = Object.keys(input);
  if (!keys.length || keys.some(
    (key) => !["name", "permissions", "isSuperAdmin", "password"].includes(key)
  ))
    throw new LocalAdminError(400, "INVALID_INPUT");
  const name = input.name === void 0 ? void 0 : validateLocalAdminName(input.name);
  if (input.name !== void 0 && !name)
    throw new LocalAdminError(400, "INVALID_INPUT");
  if (input.permissions !== void 0 && !validPermissions(input.permissions))
    throw new LocalAdminError(400, "INVALID_INPUT");
  if (input.isSuperAdmin !== void 0 && typeof input.isSuperAdmin !== "boolean")
    throw new LocalAdminError(400, "INVALID_INPUT");
  if (input.password !== void 0 && !isLocalAdminPasswordValid(input.password))
    throw new LocalAdminError(400, "INVALID_INPUT");
  const requestedPermissions = input.permissions === void 0 ? void 0 : [...input.permissions];
  const requestedSuper = input.isSuperAdmin;
  const passwordHash = typeof input.password === "string" ? await hashLocalAdminPassword(input.password) : void 0;
  try {
    const db = await database();
    return await db.transaction(async (tx) => {
      await lockSetupSentinel(tx);
      const actor = await requirePermissionInTransaction(
        tx,
        actorOpenId,
        "users.edit"
      );
      const [target] = await tx.select({ account: localAdminAccounts, user: users }).from(localAdminAccounts).innerJoin(users, eq2(users.id, localAdminAccounts.userId)).where(eq2(localAdminAccounts.userId, targetUserId)).limit(1).for("update");
      if (!target) throw new LocalAdminError(404, "INVALID_INPUT");
      if (target.account.disabledAt)
        throw new LocalAdminError(409, "PERMISSION_DENIED");
      if (!actor.account.isSuperAdmin) {
        if (!canNonSuperEditLocalAdminTarget(actor.account, target.account) || input.permissions !== void 0 || input.isSuperAdmin !== void 0)
          throw new LocalAdminError(403, "PERMISSION_DENIED");
      }
      if (requestedPermissions !== void 0 && !actor.account.isSuperAdmin)
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      if (requestedSuper === true && !actor.account.isSuperAdmin)
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      const nextIsSuper = requestedSuper ?? target.account.isSuperAdmin;
      if (target.account.isSuperAdmin && !nextIsSuper) {
        const supers = await tx.select({ userId: localAdminAccounts.userId }).from(localAdminAccounts).where(
          and(
            eq2(localAdminAccounts.isSuperAdmin, true),
            isNull(localAdminAccounts.disabledAt)
          )
        ).for("update");
        if (supers.length <= 1)
          throw new LocalAdminError(409, "LAST_SUPER_ADMIN");
      }
      const patch = { updatedAt: /* @__PURE__ */ new Date() };
      if (requestedPermissions !== void 0)
        patch.permissions = requestedPermissions;
      if (requestedSuper !== void 0) patch.isSuperAdmin = requestedSuper;
      if (requestedPermissions !== void 0 || requestedSuper !== void 0) {
        patch.sessionVersion = nextSessionVersion(
          target.account.sessionVersion
        );
      }
      if (passwordHash) {
        patch.passwordHash = passwordHash;
        patch.mustChangePassword = true;
        patch.sessionVersion = nextSessionVersion(
          target.account.sessionVersion
        );
      }
      await tx.update(localAdminAccounts).set(patch).where(eq2(localAdminAccounts.userId, targetUserId));
      if (name !== void 0 || requestedSuper !== void 0) {
        await tx.update(users).set({
          ...name !== void 0 ? { name } : {},
          ...requestedSuper !== void 0 ? { role: requestedSuper ? "admin" : "staff" } : {},
          updatedAt: /* @__PURE__ */ new Date()
        }).where(eq2(users.id, targetUserId));
      }
      const updated = await findJoinedByOpenId(tx, target.user.openId);
      if (!updated) throw unavailable();
      return withoutPasswordHash(updated);
    });
  } catch (error) {
    return databaseError(error);
  }
}
async function disableLocalAdminAccount(actorOpenId, targetUserId) {
  try {
    const db = await database();
    await db.transaction(async (tx) => {
      await lockSetupSentinel(tx);
      const actor = await requirePermissionInTransaction(
        tx,
        actorOpenId,
        "users.delete"
      );
      const [target] = await tx.select({ account: localAdminAccounts, user: users }).from(localAdminAccounts).innerJoin(users, eq2(users.id, localAdminAccounts.userId)).where(eq2(localAdminAccounts.userId, targetUserId)).limit(1).for("update");
      if (!target) throw new LocalAdminError(404, "INVALID_INPUT");
      if (target.user.openId === actorOpenId)
        throw new LocalAdminError(403, "SELF_DELETE_FORBIDDEN");
      if (target.account.disabledAt) return;
      if (!actor.account.isSuperAdmin && !canNonSuperEditLocalAdminTarget(actor.account, target.account))
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      if (target.account.isSuperAdmin) {
        if (!actor.account.isSuperAdmin)
          throw new LocalAdminError(403, "PERMISSION_DENIED");
        const supers = await tx.select({ userId: localAdminAccounts.userId }).from(localAdminAccounts).where(
          and(
            eq2(localAdminAccounts.isSuperAdmin, true),
            isNull(localAdminAccounts.disabledAt)
          )
        ).for("update");
        if (supers.length <= 1)
          throw new LocalAdminError(409, "LAST_SUPER_ADMIN");
      }
      const now = /* @__PURE__ */ new Date();
      await tx.update(localAdminAccounts).set({
        disabledAt: now,
        sessionVersion: nextSessionVersion(target.account.sessionVersion),
        updatedAt: now
      }).where(eq2(localAdminAccounts.userId, targetUserId));
      await tx.update(users).set({ role: "user", updatedAt: now }).where(eq2(users.id, targetUserId));
    });
  } catch (error) {
    return databaseError(error);
  }
}
async function listLocalAdminAccounts(searchInput = "") {
  const search = searchInput.trim();
  try {
    const db = await database();
    const where = search ? or(
      like(
        localAdminAccounts.username,
        `%${search.replace(/[\\%_]/g, "\\$&")}%`
      ),
      like(users.name, `%${search.replace(/[\\%_]/g, "\\$&")}%`)
    ) : void 0;
    const rows = await retryRead(
      () => db.select({ account: localAdminAccounts, user: users }).from(localAdminAccounts).innerJoin(users, eq2(users.id, localAdminAccounts.userId)).where(where).orderBy(asc(localAdminAccounts.username)).limit(500)
    );
    return rows.map(({ account, user }) => ({
      id: user.id,
      username: account.username,
      name: user.name ?? "",
      isSuperAdmin: account.isSuperAdmin,
      permissions: normalizedPermissions(account.permissions),
      mustChangePassword: account.mustChangePassword,
      disabled: Boolean(account.disabledAt),
      lastSignedIn: user.lastSignedIn instanceof Date ? user.lastSignedIn.toISOString() : new Date(user.lastSignedIn).toISOString()
    }));
  } catch (error) {
    return databaseError(error);
  }
}
async function changeLocalAdminPassword(actorOpenId, currentPassword, newPassword) {
  if (!isLocalAdminPasswordValid(currentPassword) || !isLocalAdminPasswordValid(newPassword))
    throw new LocalAdminError(400, "INVALID_INPUT");
  const newHash = await hashLocalAdminPassword(newPassword);
  try {
    const db = await database();
    return await db.transaction(async (tx) => {
      await lockSetupSentinel(tx);
      const actor = await activeActorInTransaction(tx, actorOpenId);
      if (!await verifyLocalAdminPassword(
        currentPassword,
        actor.account.passwordHash
      ))
        throw new LocalAdminError(401, "INVALID_CREDENTIALS");
      if (await verifyLocalAdminPassword(newPassword, actor.account.passwordHash))
        throw new LocalAdminError(400, "INVALID_INPUT");
      const now = /* @__PURE__ */ new Date();
      const sessionVersion = nextSessionVersion(actor.account.sessionVersion);
      await tx.update(localAdminAccounts).set({
        passwordHash: newHash,
        mustChangePassword: false,
        sessionVersion,
        failedAttempts: 0,
        lockedUntil: null,
        updatedAt: now
      }).where(eq2(localAdminAccounts.userId, actor.account.userId));
      return {
        openId: actor.user.openId,
        userId: actor.user.id,
        sessionVersion,
        user: actor.user,
        localAdmin: {
          username: actor.account.username,
          isSuperAdmin: actor.account.isSuperAdmin,
          permissions: normalizedPermissions(actor.account.permissions),
          mustChangePassword: false
        }
      };
    });
  } catch (error) {
    return databaseError(error);
  }
}
async function revokeLocalAdminSession(openId, expectedVersion) {
  try {
    const db = await database();
    await db.transaction(async (tx) => {
      await lockSetupSentinel(tx);
      const row = await findJoinedByOpenId(tx, openId, true);
      if (!row || row.account.disabledAt || row.account.sessionVersion !== expectedVersion)
        return;
      await tx.update(localAdminAccounts).set({
        sessionVersion: nextSessionVersion(row.account.sessionVersion),
        updatedAt: /* @__PURE__ */ new Date()
      }).where(eq2(localAdminAccounts.userId, row.account.userId));
    });
  } catch (error) {
    return databaseError(error);
  }
}

// server/_core/localAdminAuth.ts
var STAGING_BASE_PATH2 = "/marketmate-stage2";
var STAGING_DATABASE_NAME = "ztcpszw1_marketmate_stage";
var LOCAL_ADMIN_SESSION_COOKIE = "__Secure-marketmate_admin_session_marketmate_stage2";
var LOCAL_ADMIN_CSRF_COOKIE = "__Secure-marketmate_admin_csrf_marketmate_stage2";
var LOCAL_ADMIN_SESSION_TTL_MS = 8 * 60 * 60 * 1e3;
var LOCAL_ADMIN_CSRF_TTL_MS = 10 * 60 * 1e3;
var SESSION_ISSUER = "marketmate-local-admin";
var SESSION_AUDIENCE = "marketmate-stage2";
function isLocalAdminMode() {
  if (process.env.MARKETMATE_AUTH_PROVIDER !== "username-password") return false;
  if (getServerBasePath() !== STAGING_BASE_PATH2) {
    throw new Error(
      "username-password authentication is only permitted at /marketmate-stage2"
    );
  }
  return true;
}
function validPublicOrigin(value) {
  if (!value) return false;
  try {
    const parsed = new URL(value);
    return parsed.protocol === "https:" && parsed.origin === value && !parsed.username && !parsed.password && parsed.pathname === "/" && !parsed.search && !parsed.hash;
  } catch {
    return false;
  }
}
function decodeDatabaseUrl(value) {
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
function getLocalAdminRuntimeConfig() {
  if (!isLocalAdminMode()) return null;
  const sessionSecret = process.env.APP_ADMIN_SESSION_SECRET;
  const setupToken = process.env.APP_ADMIN_SETUP_TOKEN;
  const legacySessionSecret = process.env.MANUS_JWT_SECRET;
  const publicOrigin = process.env.MARKETMATE_PUBLIC_ORIGIN;
  const databaseUrls = [process.env.DATABASE_URL, process.env.DRIZZLE_DATABASE_URL].filter((value) => Boolean(value));
  if (!sessionSecret || sessionSecret.length < 32 || !setupToken || setupToken.length < 32 || sessionSecret === setupToken || legacySessionSecret && (sessionSecret === legacySessionSecret || setupToken === legacySessionSecret) || !validPublicOrigin(publicOrigin) || databaseUrls.length === 0) return null;
  const parsedDatabaseUrls = databaseUrls.map(decodeDatabaseUrl);
  if (parsedDatabaseUrls.some(
    (value) => !value || value.databaseName !== STAGING_DATABASE_NAME || value.password && (value.password === sessionSecret || value.password === setupToken)
  )) return null;
  const deploymentTokens = [
    process.env.MARKETMATE_DEPLOYMENT_TARGET,
    process.env.MARKETMATE_ENV
  ].filter(Boolean).join(" ").toLowerCase().split(/[^a-z0-9]+/);
  if (deploymentTokens.some(
    (token) => token.startsWith("prod") || /^(live|main)\d*$/.test(token)
  )) return null;
  return { sessionSecret, setupToken, publicOrigin };
}
function localAdminCookieOptions() {
  const options = getSessionCookieOptions({});
  return {
    ...options,
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: `${STAGING_BASE_PATH2}/`
  };
}
function clearLocalAdminSessionCookie(_req, res) {
  res.clearCookie(LOCAL_ADMIN_SESSION_COOKIE, {
    ...localAdminCookieOptions(),
    maxAge: -1
  });
}
function clearLocalAdminCsrfCookie(res) {
  res.clearCookie(LOCAL_ADMIN_CSRF_COOKIE, {
    ...localAdminCookieOptions(),
    maxAge: -1
  });
}
async function signLocalAdminSession(openId, sessionVersion) {
  const config = getLocalAdminRuntimeConfig();
  if (!config) throw new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
  if (!Number.isSafeInteger(sessionVersion) || sessionVersion < 0)
    throw new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
  const key = new TextEncoder().encode(config.sessionSecret);
  return new SignJWT({ v: 1, sv: sessionVersion }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setIssuer(SESSION_ISSUER).setAudience(SESSION_AUDIENCE).setSubject(openId).setIssuedAt().setExpirationTime("8h").setJti(randomUUID2()).sign(key);
}
async function setLocalAdminSessionCookie(res, openId, sessionVersion) {
  const token = await signLocalAdminSession(openId, sessionVersion);
  res.cookie(LOCAL_ADMIN_SESSION_COOKIE, token, {
    ...localAdminCookieOptions(),
    maxAge: LOCAL_ADMIN_SESSION_TTL_MS
  });
}
async function getLocalAdminSessionClaims(req) {
  const config = getLocalAdminRuntimeConfig();
  if (!config) throw new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
  const token = parseCookieHeader2(req.headers.cookie ?? "")[LOCAL_ADMIN_SESSION_COOKIE];
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(config.sessionSecret),
      {
        algorithms: ["HS256"],
        issuer: SESSION_ISSUER,
        audience: SESSION_AUDIENCE,
        maxTokenAge: "8h"
      }
    );
    if (payload.v !== 1 || typeof payload.sub !== "string" || !payload.sub.startsWith("local-admin:") || typeof payload.sv !== "number" || !Number.isSafeInteger(payload.sv) || payload.sv < 0) return null;
    return { openId: payload.sub, sessionVersion: payload.sv };
  } catch {
    return null;
  }
}
async function authenticateLocalAdminRequest(req) {
  if (!isLocalAdminMode())
    throw new LocalAdminError(401, "AUTHENTICATION_REQUIRED");
  const claims = await getLocalAdminSessionClaims(req);
  if (!claims) throw new LocalAdminError(401, "AUTHENTICATION_REQUIRED");
  const current = await getActiveLocalAdminByOpenId(claims.openId);
  if (!current || current.account.sessionVersion !== claims.sessionVersion)
    throw new LocalAdminError(401, "AUTHENTICATION_REQUIRED");
  return {
    ...current.user,
    localAdmin: current.localAdmin
  };
}
async function logoutLocalAdminSession(req, res) {
  const claims = await getLocalAdminSessionClaims(req);
  if (claims) {
    await revokeLocalAdminSession(claims.openId, claims.sessionVersion);
  }
  clearLocalAdminSessionCookie(req, res);
  clearLocalAdminCsrfCookie(res);
}

// server/_core/sdk.ts
var isNonEmptyString = (value) => typeof value === "string" && value.length > 0;
var EXCHANGE_TOKEN_PATH = `/webdev.v1.WebDevAuthPublicService/ExchangeToken`;
var GET_USER_INFO_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfo`;
var GET_USER_INFO_WITH_JWT_PATH = `/webdev.v1.WebDevAuthPublicService/GetUserInfoWithJwt`;
var OAuthService = class {
  constructor(client) {
    this.client = client;
    console.log("[OAuth] Initialized with baseURL:", ENV.oAuthServerUrl);
    if (!ENV.oAuthServerUrl) {
      console.error(
        "[OAuth] ERROR: MANUS_OAUTH_API_URL is not configured! Set MANUS_OAUTH_API_URL environment variable."
      );
    }
  }
  decodeState(state) {
    return decodeOAuthState(state).redirectUri;
  }
  async getTokenByCode(code, state) {
    const payload = {
      clientId: ENV.appId,
      grantType: "authorization_code",
      code,
      redirectUri: this.decodeState(state)
    };
    const { data } = await this.client.post(
      EXCHANGE_TOKEN_PATH,
      payload
    );
    return data;
  }
  async getUserInfoByToken(token) {
    const { data } = await this.client.post(
      GET_USER_INFO_PATH,
      {
        accessToken: token.accessToken
      }
    );
    return data;
  }
};
var createOAuthHttpClient = () => axios.create({
  baseURL: ENV.oAuthServerUrl,
  timeout: AXIOS_TIMEOUT_MS
});
var SDKServer = class {
  client;
  oauthService;
  constructor(client = createOAuthHttpClient()) {
    this.client = client;
    this.oauthService = new OAuthService(this.client);
  }
  deriveLoginMethod(platforms, fallback) {
    if (fallback && fallback.length > 0) return fallback;
    if (!Array.isArray(platforms) || platforms.length === 0) return null;
    const set = new Set(
      platforms.filter((p) => typeof p === "string")
    );
    if (set.has("REGISTERED_PLATFORM_EMAIL")) return "email";
    if (set.has("REGISTERED_PLATFORM_GOOGLE")) return "google";
    if (set.has("REGISTERED_PLATFORM_APPLE")) return "apple";
    if (set.has("REGISTERED_PLATFORM_MICROSOFT") || set.has("REGISTERED_PLATFORM_AZURE"))
      return "microsoft";
    if (set.has("REGISTERED_PLATFORM_GITHUB")) return "github";
    const first = Array.from(set)[0];
    return first ? first.toLowerCase() : null;
  }
  /**
   * Exchange OAuth authorization code for access token
   * @example
   * const tokenResponse = await sdk.exchangeCodeForToken(code, state);
   */
  async exchangeCodeForToken(code, state) {
    return this.oauthService.getTokenByCode(code, state);
  }
  /**
   * Get user information using access token
   * @example
   * const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
   */
  async getUserInfo(accessToken) {
    const data = await this.oauthService.getUserInfoByToken({
      accessToken
    });
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  parseCookies(cookieHeader) {
    if (!cookieHeader) {
      return /* @__PURE__ */ new Map();
    }
    const parsed = parseCookieHeader3(cookieHeader);
    return new Map(Object.entries(parsed));
  }
  getSessionSecret() {
    const secret = ENV.cookieSecret;
    if (!secret) throw new Error("MANUS_JWT_SECRET is unavailable");
    return new TextEncoder().encode(secret);
  }
  /**
   * Create a session token for a Manus user openId
   * @example
   * const sessionToken = await sdk.createSessionToken(userInfo.openId);
   */
  async createSessionToken(openId, options = {}) {
    return this.signSession(
      {
        openId,
        appId: ENV.appId,
        name: options.name || ""
      },
      options
    );
  }
  async signSession(payload, options = {}) {
    const issuedAt = Date.now();
    const expiresInMs = options.expiresInMs ?? ONE_YEAR_MS;
    const expirationSeconds = Math.floor((issuedAt + expiresInMs) / 1e3);
    const secretKey = this.getSessionSecret();
    return new SignJWT2({
      openId: payload.openId,
      appId: payload.appId,
      name: payload.name
    }).setProtectedHeader({ alg: "HS256", typ: "JWT" }).setIssuedAt(Math.floor(issuedAt / 1e3)).setExpirationTime(expirationSeconds).sign(secretKey);
  }
  async verifySession(cookieValue) {
    if (!cookieValue) {
      console.warn("[Auth] Missing session cookie");
      return null;
    }
    try {
      const secretKey = this.getSessionSecret();
      const { payload } = await jwtVerify2(cookieValue, secretKey, {
        algorithms: ["HS256"]
      });
      const { openId, appId, name } = payload;
      if (!isNonEmptyString(openId) || !isNonEmptyString(appId) || appId !== ENV.appId || typeof name !== "string") {
        console.warn("[Auth] Session payload missing required fields");
        return null;
      }
      return {
        openId,
        appId,
        name
      };
    } catch (error) {
      console.warn("[Auth] Session verification failed", String(error));
      return null;
    }
  }
  async getUserInfoWithJwt(jwtToken) {
    const payload = {
      jwtToken,
      projectId: ENV.appId
    };
    const { data } = await this.client.post(
      GET_USER_INFO_WITH_JWT_PATH,
      payload
    );
    const loginMethod = this.deriveLoginMethod(
      data?.platforms,
      data?.platform ?? data.platform ?? null
    );
    return {
      ...data,
      platform: loginMethod,
      loginMethod
    };
  }
  async authenticateRequest(req) {
    if (isLocalAdminMode()) {
      return authenticateLocalAdminRequest(req);
    }
    if (isFirebasePasswordMode()) {
      return authenticateFirebaseRequest(req);
    }
    const cookies = this.parseCookies(req.headers.cookie);
    let sessionToken = cookies.get(
      scopedCookieName(COOKIE_NAME, getServerBasePath())
    );
    if (!sessionToken && req.path.startsWith("/api/scheduled/")) {
      const ticket = cookies.get("app_session_id");
      const identity = await this.verifySession(ticket);
      if (identity?.openId.startsWith(CRON_OPEN_ID_PREFIX))
        sessionToken = ticket;
    }
    if (!sessionToken) {
      const authHeader = req.headers.authorization;
      if (typeof authHeader === "string" && authHeader.startsWith("Bearer ")) {
        sessionToken = authHeader.slice(7);
      }
    }
    const session = await this.verifySession(sessionToken);
    if (!session) {
      throw ForbiddenError("Invalid session cookie");
    }
    if (session.openId.startsWith(CRON_OPEN_ID_PREFIX)) {
      const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
      const taskUid = userInfo.taskUid ?? null;
      if (!taskUid) {
        throw ForbiddenError("Cron session missing task_uid");
      }
      return buildCronUser(userInfo);
    }
    const sessionUserId = session.openId;
    const signedInAt = /* @__PURE__ */ new Date();
    let user = await getUserByOpenId(sessionUserId);
    if (!user) {
      try {
        const userInfo = await this.getUserInfoWithJwt(sessionToken ?? "");
        await upsertUser({
          openId: userInfo.openId,
          name: userInfo.name || null,
          email: userInfo.email ?? null,
          loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
          lastSignedIn: signedInAt
        });
        user = await getUserByOpenId(userInfo.openId);
      } catch (error) {
        console.error("[Auth] Failed to sync user from OAuth");
        throw ForbiddenError("Failed to sync user info");
      }
    }
    if (!user) {
      throw ForbiddenError("User not found");
    }
    await upsertUser({
      openId: user.openId,
      lastSignedIn: signedInAt
    });
    return user;
  }
};
var CRON_OPEN_ID_PREFIX = "cron_";
function buildCronUser(userInfo) {
  const now = /* @__PURE__ */ new Date();
  return {
    id: -1,
    openId: userInfo.openId,
    name: userInfo.name || "Manus Scheduled Task",
    email: null,
    loginMethod: null,
    role: "user",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
    taskUid: userInfo.taskUid ?? void 0,
    isCron: true
  };
}
var sdk = new SDKServer();

// server/_core/oauth.ts
function getQueryParam(req, key) {
  const value = req.query[key];
  return typeof value === "string" ? value : void 0;
}
function registerOAuthRoutes(app) {
  const basePath = getServerBasePath();
  const sessionCookieName = scopedCookieName(COOKIE_NAME, basePath);
  const oauthStateCookieName = scopedCookieName(OAUTH_STATE_COOKIE, basePath);
  app.get("/api/oauth/callback", async (req, res) => {
    const code = getQueryParam(req, "code");
    const state = getQueryParam(req, "state");
    if (!code || !state) {
      res.status(400).json({ error: "code and state are required" });
      return;
    }
    const { nonce } = decodeOAuthState(state);
    const expectedNonce = parseCookieHeader4(req.headers.cookie ?? "")[oauthStateCookieName];
    if (!nonce || nonce !== expectedNonce) {
      res.status(403).json({ error: "invalid oauth state" });
      return;
    }
    res.clearCookie(oauthStateCookieName, {
      path: "/",
      secure: true,
      sameSite: "none"
    });
    try {
      const tokenResponse = await sdk.exchangeCodeForToken(code, state);
      const userInfo = await sdk.getUserInfo(tokenResponse.accessToken);
      if (!userInfo.openId) {
        res.status(400).json({ error: "openId missing from user info" });
        return;
      }
      await upsertUser({
        openId: userInfo.openId,
        name: userInfo.name || null,
        email: userInfo.email ?? null,
        loginMethod: userInfo.loginMethod ?? userInfo.platform ?? null,
        lastSignedIn: /* @__PURE__ */ new Date()
      });
      const sessionToken = await sdk.createSessionToken(userInfo.openId, {
        name: userInfo.name || "",
        expiresInMs: ONE_YEAR_MS
      });
      const cookieOptions = getSessionCookieOptions(req);
      res.cookie(sessionCookieName, sessionToken, {
        ...cookieOptions,
        maxAge: ONE_YEAR_MS
      });
      res.redirect(302, `${basePath || ""}/`);
    } catch (error) {
      console.error(
        "[OAuth] Callback failed",
        error instanceof Error ? error.message : "unknown error"
      );
      res.status(500).json({ error: "OAuth callback failed" });
    }
  });
}

// server/_core/publicConfig.ts
var STAGING_BASE_PATH3 = "/marketmate-stage2";
function publicPlatformConfig(env = process.env) {
  const firebasePasswordMode = env.MARKETMATE_BASE_PATH === STAGING_BASE_PATH3 && env.MARKETMATE_AUTH_PROVIDER === "firebase-password";
  const localAdminPasswordMode = env.MARKETMATE_AUTH_PROVIDER === "username-password";
  const normalizedBasePath = normalizeServerBasePath(env.MARKETMATE_BASE_PATH);
  if (localAdminPasswordMode && normalizedBasePath !== STAGING_BASE_PATH3) {
    throw new Error(
      "username-password authentication is only permitted at /marketmate-stage2"
    );
  }
  const firebase = firebasePasswordMode ? {
    apiKey: env.FIREBASE_WEB_API_KEY ?? "",
    authDomain: env.FIREBASE_AUTH_DOMAIN ?? "",
    projectId: env.FIREBASE_PROJECT_ID ?? "",
    appId: env.FIREBASE_WEB_APP_ID ?? ""
  } : null;
  return {
    projectId: env.MANUS_PROJECT_ID ?? "",
    oauthPortalUrl: env.MANUS_OAUTH_PORTAL_URL ?? "",
    apiUrl: env.MANUS_API_URL ?? "",
    apiBrowserKey: env.MANUS_API_BROWSER_KEY ?? "",
    authProvider: localAdminPasswordMode ? "username-password" : firebasePasswordMode ? "firebase-password" : "manus",
    firebase
  };
}
function publicPlatformScript(env = process.env) {
  const json3 = JSON.stringify(publicPlatformConfig(env)).replaceAll(
    "<",
    "\\u003c"
  );
  return `window.__MANUS_CONFIG__=${json3};`;
}

// server/_core/systemRouter.ts
import { z } from "zod";

// server/_core/notification.ts
import { TRPCError } from "@trpc/server";
var TITLE_MAX_LENGTH = 1200;
var CONTENT_MAX_LENGTH = 2e4;
var trimValue = (value) => value.trim();
var isNonEmptyString2 = (value) => typeof value === "string" && value.trim().length > 0;
var buildEndpointUrl = (baseUrl) => {
  const normalizedBase = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(
    "webdevtoken.v1.WebDevService/SendNotification",
    normalizedBase
  ).toString();
};
var validatePayload = (input) => {
  if (!isNonEmptyString2(input.title)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification title is required."
    });
  }
  if (!isNonEmptyString2(input.content)) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: "Notification content is required."
    });
  }
  const title = trimValue(input.title);
  const content = trimValue(input.content);
  if (title.length > TITLE_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification title must be at most ${TITLE_MAX_LENGTH} characters.`
    });
  }
  if (content.length > CONTENT_MAX_LENGTH) {
    throw new TRPCError({
      code: "BAD_REQUEST",
      message: `Notification content must be at most ${CONTENT_MAX_LENGTH} characters.`
    });
  }
  return { title, content };
};
async function notifyOwner(payload) {
  const { title, content } = validatePayload(payload);
  if (!ENV.forgeApiUrl) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service URL is not configured."
    });
  }
  if (!ENV.forgeApiKey) {
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Notification service API key is not configured."
    });
  }
  const endpoint = buildEndpointUrl(ENV.forgeApiUrl);
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${ENV.forgeApiKey}`,
        "content-type": "application/json",
        "connect-protocol-version": "1"
      },
      body: JSON.stringify({ title, content })
    });
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      console.warn(
        `[Notification] Failed to notify owner (${response.status} ${response.statusText})${detail ? `: ${detail}` : ""}`
      );
      return false;
    }
    return true;
  } catch (error) {
    console.warn("[Notification] Error calling notification service:", error);
    return false;
  }
}

// server/_core/trpc.ts
import { initTRPC, TRPCError as TRPCError2 } from "@trpc/server";
import superjson from "superjson";

// server/adminAuthorization.ts
function localAdminMutationOriginAllowed(req) {
  if (process.env.MARKETMATE_AUTH_PROVIDER !== "username-password") return true;
  const configured = process.env.MARKETMATE_PUBLIC_ORIGIN;
  if (!configured) return false;
  try {
    const origin = new URL(configured);
    return origin.protocol === "https:" && origin.origin === configured && !origin.username && !origin.password && origin.pathname === "/" && !origin.search && !origin.hash && req.get("Origin") === configured;
  } catch {
    return false;
  }
}
function adminPermissionAllowed(user, permission) {
  if (process.env.MARKETMATE_AUTH_PROVIDER === "username-password" && !user.localAdmin)
    return false;
  return (Array.isArray(permission) ? permission : [permission]).some(
    (item) => hasAdminPermission(user, item)
  );
}

// server/_core/trpc.ts
var t = initTRPC.context().create({
  transformer: superjson
});
var router = t.router;
var publicProcedure = t.procedure;
var requireUser = t.middleware(async (opts) => {
  const { ctx, next } = opts;
  if (!ctx.user) {
    throw new TRPCError2({ code: "UNAUTHORIZED", message: UNAUTHED_ERR_MSG });
  }
  if (ctx.user.localAdmin?.mustChangePassword) {
    throw new TRPCError2({
      code: "FORBIDDEN",
      message: "PASSWORD_CHANGE_REQUIRED"
    });
  }
  return next({
    ctx: {
      ...ctx,
      user: ctx.user
    }
  });
});
var protectedProcedure = t.procedure.use(requireUser);
var adminProcedure = t.procedure.use(
  t.middleware(async (opts) => {
    const { ctx, next } = opts;
    const localMode = !!ctx.user?.localAdmin || process.env.MARKETMATE_AUTH_PROVIDER === "username-password";
    const localAllowed = !!ctx.user?.localAdmin?.isSuperAdmin && !ctx.user.localAdmin.mustChangePassword;
    if (!ctx.user || (localMode ? !localAllowed : ctx.user.role !== "admin")) {
      throw new TRPCError2({ code: "FORBIDDEN", message: NOT_ADMIN_ERR_MSG });
    }
    if (localMode && (!localAdminMutationOriginAllowed(ctx.req) || ctx.req.get("X-LoomLink-Admin") !== "1")) {
      throw new TRPCError2({ code: "FORBIDDEN", message: "CSRF_REQUIRED" });
    }
    return next({
      ctx: {
        ...ctx,
        user: ctx.user
      }
    });
  })
);

// server/_core/systemRouter.ts
var systemRouter = router({
  health: publicProcedure.input(
    z.object({
      timestamp: z.number().min(0, "timestamp cannot be negative")
    })
  ).query(() => ({
    ok: true
  })),
  notifyOwner: adminProcedure.input(
    z.object({
      title: z.string().min(1, "title is required"),
      content: z.string().min(1, "content is required")
    })
  ).mutation(async ({ input }) => {
    const delivered = await notifyOwner(input);
    return {
      success: delivered
    };
  })
});

// server/routers.ts
import { TRPCError as TRPCError3 } from "@trpc/server";
var appRouter = router({
  // if you need to use socket.io, read and register route in server/_core/index.ts, all api should start with '/api/' so that the gateway can route correctly
  system: systemRouter,
  auth: router({
    me: publicProcedure.query((opts) => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      if (isLocalAdminMode()) {
        throw new TRPCError3({
          code: "FORBIDDEN",
          message: "Use the local authentication logout endpoint"
        });
      }
      const cookieOptions = getSessionCookieOptions(ctx.req);
      if (isFirebasePasswordMode()) {
        clearFirebaseSessionCookie(ctx.req, ctx.res);
      }
      ctx.res.clearCookie(scopedCookieName(COOKIE_NAME, getServerBasePath()), {
        ...cookieOptions,
        maxAge: -1
      });
      return {
        success: true
      };
    })
  })
  // TODO: add feature routers here, e.g.
  // todo: router({
  //   list: protectedProcedure.query(({ ctx }) =>
  //     db.getUserTodos(ctx.user.id)
  //   ),
  // }),
});

// server/_core/context.ts
async function createContext(opts) {
  let user = null;
  try {
    user = await sdk.authenticateRequest(opts.req);
  } catch (error) {
    user = null;
  }
  return {
    req: opts.req,
    res: opts.res,
    user
  };
}

// server/_core/static.ts
import express from "express";
import fs from "node:fs";
import path from "node:path";
function serveStatic(app) {
  const distPath = false ? path.resolve(import.meta.dirname, "../..", "dist", "public") : path.resolve(import.meta.dirname, "public");
  if (!fs.existsSync(path.join(distPath, "index.html"))) {
    throw new Error("Production frontend build missing; build before startup");
  }
  app.use(
    express.static(distPath, {
      dotfiles: "deny",
      setHeaders(res, filePath) {
        if ([
          "service-worker.js",
          "manifest.json",
          "manifest.webmanifest",
          "index.html"
        ].includes(path.basename(filePath))) {
          res.setHeader("Cache-Control", "no-cache");
        }
      }
    })
  );
  app.get("/404", (_req, res) => {
    res.status(404).sendFile(path.join(distPath, "index.html"));
  });
  app.get("*", (req, res) => {
    if (/^\/(?:api|manus-storage)(?:\/|$)/.test(req.path) || path.extname(req.path) || req.path.split("/").some((segment) => segment.startsWith("."))) {
      res.status(404).type("text/plain").send("Not found");
      return;
    }
    res.sendFile(path.join(distPath, "index.html"));
  });
}

// server/_core/storageProxy.ts
function isPublicStorageImageKey(key) {
  if (!key || key.length > 1024 || !/^[A-Za-z0-9_./-]+$/.test(key))
    return false;
  if (key.split("/").some((segment) => !segment || segment === "." || segment === ".."))
    return false;
  return /^public\/.+\.(?:png|jpe?g|webp|gif|avif)$/i.test(key) || /^async-images\/[A-Za-z0-9_-]+\/image-\d+\.webp$/.test(key) || /^products\/[0-9a-f-]{36}_[0-9a-f]{8}\.(?:jpg|png|webp)$/i.test(key);
}
function registerStorageProxy(app) {
  app.get("/manus-storage/*", async (req, res) => {
    res.set("Cache-Control", "no-store").set("X-Content-Type-Options", "nosniff");
    const key = req.params[0];
    if (!isPublicStorageImageKey(key ?? "")) {
      res.status(404).send("Not found");
      return;
    }
    if (!ENV.forgeApiUrl || !ENV.forgeApiKey) {
      res.status(503).send("Public image storage not configured");
      return;
    }
    try {
      const forgeUrl = new URL(
        "v1/storage/presign/get",
        ENV.forgeApiUrl.replace(/\/+$/, "") + "/"
      );
      forgeUrl.searchParams.set("path", key);
      const forgeResp = await fetch(forgeUrl, {
        headers: { Authorization: `Bearer ${ENV.forgeApiKey}` },
        signal: AbortSignal.timeout(1e4),
        redirect: "error"
      });
      if (!forgeResp.ok) {
        res.status(forgeResp.status === 404 ? 404 : 502).send("Public image unavailable");
        return;
      }
      const payload = await forgeResp.json();
      const url = payload && typeof payload === "object" && "url" in payload ? payload.url : void 0;
      if (typeof url !== "string" || new URL(url).protocol !== "https:") {
        res.status(502).send("Public image unavailable");
        return;
      }
      res.redirect(307, url);
    } catch {
      res.status(502).send("Public image unavailable");
    }
  });
}

// shared/shop.ts
var products2 = [
  {
    id: "linen",
    title: "pLinen",
    description: "dLinen",
    category: "women",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-2.webp",
    prices: [245e3, 225e3, 21e4, 195e3],
    bestSeller: true,
    color: "#ded6c6"
  },
  {
    id: "overshirt",
    title: "pOvershirt",
    description: "dOvershirt",
    category: "men",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-3.webp",
    prices: [185e3, 17e4, 16e4, 145e3],
    bestSeller: true,
    color: "#273657"
  },
  {
    id: "hoodie",
    title: "pHoodie",
    description: "dHoodie",
    category: "streetwear",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-4.webp",
    prices: [22e4, 2e5, 185e3, 17e4],
    bestSeller: false,
    newArrival: true,
    color: "#c07442"
  },
  {
    id: "denim",
    title: "pDenim",
    description: "dDenim",
    category: "women",
    image: "/manus-storage/async-images/7EUbCEfXBrXkU13bu4LJiW/image-5.webp",
    prices: [205e3, 185e3, 175e3, 16e4],
    bestSeller: true,
    color: "#9eb4c5"
  },
  {
    id: "tee",
    title: "pTee",
    description: "dTee",
    category: "men",
    image: "/manus-storage/async-images/j5cgyMRy5nA7q5eTDSM9ZB/image-1.webp",
    prices: [95e3, 85e3, 78e3, 7e4],
    bestSeller: true,
    color: "#9da993"
  },
  {
    id: "dress",
    title: "pDress",
    description: "dDress",
    category: "women",
    image: "/manus-storage/async-images/j5cgyMRy5nA7q5eTDSM9ZB/image-2.webp",
    prices: [23e4, 21e4, 195e3, 18e4],
    bestSeller: false,
    newArrival: true,
    color: "#303033"
  },
  {
    id: "cargo",
    title: "pCargo",
    description: "dCargo",
    category: "streetwear",
    image: "/manus-storage/async-images/j5cgyMRy5nA7q5eTDSM9ZB/image-3.webp",
    prices: [195e3, 175e3, 165e3, 15e4],
    bestSeller: false,
    color: "#c5b9a4"
  }
];
var packages = [
  {
    id: "market",
    name: "package1",
    description: "package1Desc",
    tag: "packageTag1",
    price: 6900,
    includes: ["package1Include1", "package1Include2"],
    excludes: "package1Exclude"
  },
  {
    id: "suppliers",
    name: "package2",
    description: "package2Desc",
    tag: "packageTag2",
    price: 6900,
    includes: ["package2Include1", "package2Include2", "package2Include3"]
  },
  {
    id: "oem",
    name: "package3",
    description: "package3Desc",
    tag: "packageTag3",
    price: 16900,
    includes: ["package3Include1", "package3Include2"],
    excludes: "package3Exclude"
  }
];
var trackingRecords = [
  {
    id: "VNLA-1001",
    weight: 18.6,
    garments: 62,
    parcels: 2,
    stage: 3,
    rate: 5e5,
    updated: "2026-11-27"
  },
  {
    id: "VNLA-1002",
    weight: 32.4,
    garments: 108,
    parcels: 3,
    stage: 4,
    rate: 5e5,
    updated: "2026-11-27"
  },
  {
    id: "VNLA-1003",
    weight: 8.4,
    garments: 28,
    parcels: 1,
    stage: 2,
    rate: 5e5,
    updated: "2026-11-27"
  }
];
function shippingEstimate(value, mode) {
  const valid = Number.isFinite(value) && value > 0 && (mode === "weight" || Number.isInteger(value));
  const weight = mode === "count" ? value * 0.3 : value;
  return { valid, weight, rate: valid && weight < 50 ? 5e5 : null };
}
var WHATSAPP_NUMBER = import.meta.env?.VITE_WHATSAPP_NUMBER || "";

// server/productRepository.ts
import { and as and2, desc, eq as eq3, isNull as isNull2 } from "drizzle-orm";
import { randomUUID as randomUUID3 } from "node:crypto";

// server/productValidation.ts
var productLanguages = ["lo", "th", "en", "vi"];
var productCategories = [
  "men",
  "women",
  "streetwear"
];
var ProductApiError = class extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
    this.name = "ProductApiError";
  }
};
function isRecord(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}
function invalid(field) {
  throw new ProductApiError(400, `INVALID_${field.toUpperCase()}`);
}
function assertAllowedKeys(input) {
  const allowed = /* @__PURE__ */ new Set([
    "names",
    "descriptions",
    "category",
    "prices",
    "imageKey",
    "color",
    "bestSeller",
    "newArrival",
    "published"
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key)))
    invalid("product_fields");
}
function parseTexts(value, field) {
  if (!isRecord(value)) invalid(field);
  const actualKeys = Object.keys(value).sort();
  const expectedKeys = [...productLanguages].sort();
  if (actualKeys.length !== expectedKeys.length || actualKeys.some((key, index) => key !== expectedKeys[index])) {
    invalid(field);
  }
  const result = {};
  for (const language of productLanguages) {
    const text2 = value[language];
    const maxLength = field === "names" ? 200 : 5e3;
    if (typeof text2 !== "string" || !text2.trim() || text2.length > maxLength)
      invalid(field);
    result[language] = text2.trim();
  }
  return result;
}
function parseCategory(value) {
  if (typeof value !== "string" || !productCategories.includes(value)) {
    invalid("category");
  }
  return value;
}
function parsePrices(value) {
  if (!Array.isArray(value) || value.length !== 4) invalid("prices");
  if (value.some(
    (price) => !Number.isSafeInteger(price) || price <= 0 || price > 1e9
  ) || !(value[0] > value[1] && value[1] > value[2] && value[2] > value[3])) {
    invalid("prices");
  }
  return [...value];
}
function parseImageKey(value) {
  if (value === null) return null;
  if (typeof value !== "string" || value.length > 255 || !/^[A-Za-z0-9][A-Za-z0-9_./-]*$/.test(value) || value.includes("//") || value.split("/").some((segment) => segment === "." || segment === "..")) {
    invalid("image_key");
  }
  return value;
}
function parseColor(value) {
  if (typeof value !== "string" || !/^#[0-9a-fA-F]{6}$/.test(value))
    invalid("color");
  return value.toLowerCase();
}
function parseBoolean(value, field) {
  if (typeof value !== "boolean") invalid(field);
  return value;
}
function parseCreateProduct(value) {
  if (!isRecord(value)) invalid("product");
  assertAllowedKeys(value);
  if (!("names" in value)) invalid("names");
  if (!("descriptions" in value)) invalid("descriptions");
  if (!("category" in value)) invalid("category");
  if (!("prices" in value)) invalid("prices");
  const product = {
    names: parseTexts(value.names, "names"),
    descriptions: parseTexts(value.descriptions, "descriptions"),
    category: parseCategory(value.category),
    prices: parsePrices(value.prices),
    imageKey: value.imageKey === void 0 ? null : parseImageKey(value.imageKey),
    color: value.color === void 0 ? "#ded6c6" : parseColor(value.color),
    bestSeller: value.bestSeller === void 0 ? false : parseBoolean(value.bestSeller, "bestSeller"),
    newArrival: value.newArrival === void 0 ? false : parseBoolean(value.newArrival, "newArrival"),
    published: value.published === void 0 ? false : parseBoolean(value.published, "published")
  };
  if (product.published && !product.imageKey) {
    throw new ProductApiError(400, "PUBLISHED_PRODUCT_REQUIRES_IMAGE");
  }
  return product;
}
function parseProductPatch(value) {
  if (!isRecord(value)) invalid("product");
  assertAllowedKeys(value);
  if (Object.keys(value).length === 0) invalid("product_fields");
  const patch = {};
  if ("names" in value) patch.names = parseTexts(value.names, "names");
  if ("descriptions" in value)
    patch.descriptions = parseTexts(value.descriptions, "descriptions");
  if ("category" in value) patch.category = parseCategory(value.category);
  if ("prices" in value) patch.prices = parsePrices(value.prices);
  if ("imageKey" in value) patch.imageKey = parseImageKey(value.imageKey);
  if ("color" in value) patch.color = parseColor(value.color);
  if ("bestSeller" in value)
    patch.bestSeller = parseBoolean(value.bestSeller, "bestSeller");
  if ("newArrival" in value)
    patch.newArrival = parseBoolean(value.newArrival, "newArrival");
  if ("published" in value)
    patch.published = parseBoolean(value.published, "published");
  return patch;
}

// server/productRepository.ts
function asIsoString(value) {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}
function imageUrl(key) {
  return key ? `/manus-storage/${key}` : null;
}
function toAdminProduct(product) {
  return {
    id: product.id,
    names: product.names,
    descriptions: product.descriptions,
    category: product.category,
    prices: product.prices,
    imageKey: product.imageKey,
    image: imageUrl(product.imageKey),
    color: product.color,
    bestSeller: Boolean(product.bestSeller),
    newArrival: Boolean(product.newArrival),
    published: Boolean(product.published),
    isSample: Boolean(product.isSample),
    createdAt: asIsoString(product.createdAt),
    updatedAt: asIsoString(product.updatedAt)
  };
}
function toPublicProduct(product) {
  return {
    id: product.id,
    title: "products",
    description: "productDetails",
    category: product.category,
    image: imageUrl(product.imageKey) ?? "",
    prices: product.prices,
    bestSeller: Boolean(product.bestSeller),
    newArrival: Boolean(product.newArrival),
    color: product.color,
    localized: {
      names: product.names,
      descriptions: product.descriptions
    }
  };
}
async function database2() {
  const db = await getDb();
  if (!db) throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  return db;
}
async function checkLocalPermission(tx, openId, permission) {
  try {
    await assertLocalPermissionInTransaction(tx, openId, permission);
  } catch (error) {
    if (error instanceof LocalAdminError)
      throw new ProductApiError(error.status, error.code);
    throw error;
  }
}
async function localProductWrite(db, openId, permission, operation) {
  if (!isLocalAdminMode()) return operation(db);
  return db.transaction(async (tx) => {
    await checkLocalPermission(tx, openId, permission);
    return operation(tx);
  });
}
async function requireProduct(db, id) {
  const [product] = await retryRead(
    () => db.select().from(products).where(and2(eq3(products.id, id), isNull2(products.deletedAt))).limit(1)
  );
  if (!product) throw new ProductApiError(404, "PRODUCT_NOT_FOUND");
  return product;
}
async function assertImageAllowed(db, imageKey, uploaderOpenId, existingImageKey = null) {
  if (!imageKey || imageKey === existingImageKey) return;
  const [upload] = await retryRead(
    () => db.select({ uploaderOpenId: productImages.uploaderOpenId }).from(productImages).where(eq3(productImages.key, imageKey)).limit(1)
  );
  if (!upload || upload.uploaderOpenId !== uploaderOpenId) {
    throw new ProductApiError(409, "IMAGE_NOT_OWNED_BY_ADMIN");
  }
}
async function listAdminProducts() {
  try {
    const db = await database2();
    const rows = await retryRead(
      () => db.select().from(products).where(isNull2(products.deletedAt)).orderBy(desc(products.updatedAt))
    );
    return rows.map(toAdminProduct);
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}
async function listCatalogProducts() {
  try {
    const db = await database2();
    const rows = await retryRead(
      () => db.select().from(products).where(and2(eq3(products.published, true), isNull2(products.deletedAt))).orderBy(desc(products.createdAt))
    );
    return {
      products: rows.map(toPublicProduct),
      demo: rows.some((product) => Boolean(product.isSample))
    };
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}
async function createProduct(input, adminOpenId) {
  try {
    const db = await database2();
    if (input.published && !input.imageKey) {
      throw new ProductApiError(400, "PUBLISHED_PRODUCT_REQUIRES_IMAGE");
    }
    return await localProductWrite(
      db,
      adminOpenId,
      "products.create",
      async (connection) => {
        await assertImageAllowed(connection, input.imageKey, adminOpenId);
        const id = randomUUID3();
        const now = /* @__PURE__ */ new Date();
        await connection.insert(products).values({
          id,
          ...input,
          isSample: false,
          createdAt: now,
          updatedAt: now
        });
        return toAdminProduct(await requireProduct(connection, id));
      }
    );
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    const code = error?.code;
    if (code === "ER_DUP_ENTRY")
      throw new ProductApiError(409, "PRODUCT_CONFLICT");
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}
async function updateProduct(id, patch, adminOpenId) {
  try {
    const db = await database2();
    return await db.transaction(async (tx) => {
      await checkLocalPermission(tx, adminOpenId, "products.edit");
      const [existing] = await tx.select().from(products).where(and2(eq3(products.id, id), isNull2(products.deletedAt))).limit(1).for("update");
      if (!existing) throw new ProductApiError(404, "PRODUCT_NOT_FOUND");
      const nextImageKey = patch.imageKey === void 0 ? existing.imageKey : patch.imageKey;
      const nextPublished = patch.published === void 0 ? existing.published : patch.published;
      if (nextPublished && !nextImageKey) {
        throw new ProductApiError(400, "PUBLISHED_PRODUCT_REQUIRES_IMAGE");
      }
      if (patch.imageKey !== void 0) {
        await assertImageAllowed(
          tx,
          patch.imageKey,
          adminOpenId,
          existing.imageKey
        );
      }
      await tx.update(products).set({ ...patch, isSample: false, updatedAt: /* @__PURE__ */ new Date() }).where(and2(eq3(products.id, id), isNull2(products.deletedAt)));
      const updated = await requireProduct(tx, id);
      return toAdminProduct(updated);
    });
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}
async function softDeleteProduct(id, adminOpenId = "") {
  try {
    const db = await database2();
    await localProductWrite(
      db,
      adminOpenId,
      "products.delete",
      async (connection) => {
        await requireProduct(connection, id);
        const now = /* @__PURE__ */ new Date();
        await connection.update(products).set({ deletedAt: now, updatedAt: now }).where(and2(eq3(products.id, id), isNull2(products.deletedAt)));
      }
    );
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}
async function recordProductImageUpload(input) {
  try {
    const db = await database2();
    if (!isLocalAdminMode()) {
      await db.insert(productImages).values(input);
      return;
    }
    await db.transaction(async (tx) => {
      try {
        await checkLocalPermission(tx, input.uploaderOpenId, "products.create");
      } catch (error) {
        if (!(error instanceof ProductApiError) || error.status !== 403)
          throw error;
        await checkLocalPermission(tx, input.uploaderOpenId, "products.edit");
      }
      await tx.insert(productImages).values(input);
    });
  } catch (error) {
    if (error instanceof ProductApiError) throw error;
    throw new ProductApiError(503, "DATABASE_UNAVAILABLE");
  }
}

// server/shopRoutes.ts
function registerShopRoutes(app) {
  app.get("/api/catalog", async (_req, res) => {
    if (!isDatabaseConfigured()) {
      res.json({ products: products2, packages, demo: true });
      return;
    }
    try {
      const catalog = await listCatalogProducts();
      res.json({ ...catalog, packages });
    } catch (error) {
      if (error instanceof ProductApiError) {
        res.status(error.status).json({ error: error.code });
        return;
      }
      res.status(503).json({ error: "DATABASE_UNAVAILABLE" });
    }
  });
  app.get("/api/tracking/:id", (req, res) => {
    const id = String(req.params.id).trim().toUpperCase();
    if (!/^VNLA-\d{4}$/.test(id)) {
      res.status(400).json({ error: "INVALID_TRACKING_ID" });
      return;
    }
    const record = trackingRecords.find((record2) => record2.id === id);
    if (!record) {
      res.status(404).json({ error: "TRACKING_NOT_FOUND" });
      return;
    }
    res.set("Cache-Control", "no-store").json({ record, demo: true });
  });
  app.get("/api/shipping-estimate", (req, res) => {
    const mode = req.query.mode === "count" ? "count" : "weight";
    const estimate = shippingEstimate(Number(req.query.value), mode);
    if (!estimate.valid) {
      res.status(400).json({ error: "INVALID_INPUT" });
      return;
    }
    res.json({
      ...estimate,
      currency: "VND",
      settlementCurrency: "LAK",
      garmentWeightAssumptionKg: mode === "count" ? 0.3 : null
    });
  });
}

// server/productRoutes.ts
import express2 from "express";

// server/productImages.ts
import { randomUUID as randomUUID4 } from "node:crypto";
import sharp from "sharp";

// server/storage.ts
function getForgeConfig() {
  const forgeUrl = ENV.forgeApiUrl;
  const forgeKey = ENV.forgeApiKey;
  if (!forgeUrl || !forgeKey) {
    throw new Error(
      "Storage config missing: set MANUS_API_URL and MANUS_API_KEY"
    );
  }
  return { forgeUrl: forgeUrl.replace(/\/+$/, ""), forgeKey };
}
function normalizeKey(relKey) {
  return relKey.replace(/^\/+/, "");
}
function appendHashSuffix(relKey) {
  const hash = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
  const lastDot = relKey.lastIndexOf(".");
  if (lastDot === -1) return `${relKey}_${hash}`;
  return `${relKey.slice(0, lastDot)}_${hash}${relKey.slice(lastDot)}`;
}
async function storagePut(relKey, data, contentType = "application/octet-stream") {
  const { forgeUrl, forgeKey } = getForgeConfig();
  const key = appendHashSuffix(normalizeKey(relKey));
  const presignUrl = new URL("v1/storage/presign/put", forgeUrl + "/");
  presignUrl.searchParams.set("path", key);
  const presignResp = await fetch(presignUrl, {
    headers: { Authorization: `Bearer ${forgeKey}` }
  });
  if (!presignResp.ok) {
    const msg = await presignResp.text().catch(() => presignResp.statusText);
    throw new Error(`Storage presign failed (${presignResp.status}): ${msg}`);
  }
  const { url: s3Url } = await presignResp.json();
  if (!s3Url) throw new Error("Forge returned empty presign URL");
  const blob = typeof data === "string" ? new Blob([data], { type: contentType }) : new Blob([data], { type: contentType });
  const uploadResp = await fetch(s3Url, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: blob
  });
  if (!uploadResp.ok) {
    throw new Error(`Storage upload to S3 failed (${uploadResp.status})`);
  }
  return { key, url: `/manus-storage/${key}` };
}
async function storageGetSignedUrl(relKey, expiresSeconds) {
  const { forgeUrl, forgeKey } = getForgeConfig();
  const key = normalizeKey(relKey);
  const getUrl = new URL("v1/storage/presign/get", forgeUrl + "/");
  getUrl.searchParams.set("path", key);
  if (expiresSeconds !== void 0) {
    if (!Number.isSafeInteger(expiresSeconds) || expiresSeconds < 1) {
      throw new Error("Invalid signed URL expiry");
    }
    getUrl.searchParams.set("expires", String(expiresSeconds));
  }
  const resp = await fetch(getUrl, {
    headers: { Authorization: `Bearer ${forgeKey}` }
  });
  if (!resp.ok) {
    const msg = await resp.text().catch(() => resp.statusText);
    throw new Error(`Storage signed URL failed (${resp.status}): ${msg}`);
  }
  const { url } = await resp.json();
  if (!url) throw new Error("Storage did not return a download URL");
  return url;
}

// server/productImages.ts
var MAX_PRODUCT_IMAGE_BYTES = 5 * 1024 * 1024;
var acceptedMimeTypes = {
  "image/jpeg": { format: "jpeg", extension: "jpg" },
  "image/png": { format: "png", extension: "png" },
  "image/webp": { format: "webp", extension: "webp" }
};
function decodeUploadFileName(headerValue) {
  if (!headerValue) return null;
  if (headerValue.length > 768)
    throw new ProductApiError(400, "INVALID_FILE_NAME");
  let decoded;
  try {
    decoded = decodeURIComponent(headerValue);
  } catch {
    throw new ProductApiError(400, "INVALID_FILE_NAME");
  }
  const normalized = decoded.replaceAll("\\", "/").split("/").pop()?.trim() ?? "";
  if (!normalized || normalized.length > 255 || /[\u0000-\u001f\u007f]/.test(normalized)) {
    throw new ProductApiError(400, "INVALID_FILE_NAME");
  }
  return normalized;
}
async function uploadProductImage(input) {
  const { data, uploaderOpenId, originalFileName } = input;
  if (!Buffer.isBuffer(data) || data.length === 0) {
    throw new ProductApiError(400, "IMAGE_BODY_REQUIRED");
  }
  if (data.length > MAX_PRODUCT_IMAGE_BYTES) {
    throw new ProductApiError(413, "IMAGE_TOO_LARGE");
  }
  const mimeType = input.mimeType.split(";", 1)[0].trim().toLowerCase();
  if (!(mimeType in acceptedMimeTypes)) {
    throw new ProductApiError(415, "UNSUPPORTED_IMAGE_TYPE");
  }
  const acceptedType = acceptedMimeTypes[mimeType];
  let format;
  try {
    const decoder = sharp(data, {
      failOn: "error",
      limitInputPixels: 25e6,
      sequentialRead: true
    });
    const metadata = await decoder.metadata();
    format = metadata.format;
    if (!metadata.width || !metadata.height || metadata.width * metadata.height > 25e6) {
      throw new Error("Image dimensions rejected");
    }
    await decoder.stats();
  } catch {
    throw new ProductApiError(415, "INVALID_IMAGE_DATA");
  }
  if (format !== acceptedType.format) {
    throw new ProductApiError(415, "IMAGE_MIME_MISMATCH");
  }
  const requestedKey = `products/${randomUUID4()}.${acceptedType.extension}`;
  let stored;
  try {
    stored = await storagePut(requestedKey, data, mimeType);
  } catch {
    throw new ProductApiError(503, "STORAGE_UNAVAILABLE");
  }
  await recordProductImageUpload({
    key: stored.key,
    uploaderOpenId,
    mimeType,
    sizeBytes: data.length,
    originalFileName
  });
  return {
    key: stored.key,
    url: stored.url,
    mimeType,
    sizeBytes: data.length
  };
}

// server/productRoutes.ts
var JSON_BODY_LIMIT = "256kb";
var PRODUCT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
function sendError(res, status, code) {
  res.set("Cache-Control", "no-store").status(status).json({ error: code });
}
function sendThrownError(res, error) {
  if (error instanceof ProductApiError) {
    sendError(res, error.status, error.code);
    return;
  }
  sendError(res, 500, "INTERNAL_ERROR");
}
function requireAdmin(permission) {
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    void sdk.authenticateRequest(req).then((user) => {
      if (!adminPermissionAllowed(user, permission)) {
        sendError(
          res,
          403,
          user.localAdmin ? "PERMISSION_DENIED" : "ADMIN_REQUIRED"
        );
        return;
      }
      req.loomLinkAdmin = user;
      next();
    }).catch((error) => {
      if (error instanceof LocalAdminError) {
        sendError(res, error.status, error.code);
        return;
      }
      if (error instanceof HttpError && error.statusCode === 403) {
        if (error.message === "Invalid session cookie" || error.message === "User not found") {
          sendError(res, 401, "AUTHENTICATION_REQUIRED");
        } else if (error.message === "Failed to sync user info") {
          sendError(res, 503, "AUTHENTICATION_UNAVAILABLE");
        } else {
          sendError(res, 403, "ADMIN_REQUIRED");
        }
        return;
      }
      sendError(
        res,
        isDatabaseConfigured() ? 503 : 401,
        isDatabaseConfigured() ? "DATABASE_UNAVAILABLE" : "AUTHENTICATION_REQUIRED"
      );
    });
  };
}
function currentAdmin(req) {
  const user = req.loomLinkAdmin;
  if (!user) throw new ProductApiError(401, "AUTHENTICATION_REQUIRED");
  return user;
}
function requireAdminMutationHeader(req, res, next) {
  if (req.get("X-LoomLink-Admin") !== "1") {
    sendError(res, 403, "CSRF_HEADER_REQUIRED");
    return;
  }
  if (!localAdminMutationOriginAllowed(req)) {
    sendError(res, 403, "CSRF_REQUIRED");
    return;
  }
  next();
}
function parseJsonBody(req, res, next) {
  if (!req.is(["application/json", "application/*+json"])) {
    sendError(res, 415, "JSON_REQUIRED");
    return;
  }
  express2.json({ limit: JSON_BODY_LIMIT })(req, res, (error) => {
    if (!error) {
      next();
      return;
    }
    const parserError = error;
    if (parserError.type === "entity.too.large") {
      sendError(res, 413, "REQUEST_TOO_LARGE");
    } else {
      sendError(res, 400, "INVALID_JSON");
    }
  });
}
function parseRawImageBody(req, res, next) {
  express2.raw({ type: "*/*", limit: MAX_PRODUCT_IMAGE_BYTES })(
    req,
    res,
    (error) => {
      if (!error) {
        next();
        return;
      }
      const parserError = error;
      if (parserError.type === "entity.too.large") {
        sendError(res, 413, "IMAGE_TOO_LARGE");
      } else {
        sendError(res, 400, "INVALID_IMAGE_BODY");
      }
    }
  );
}
function asyncRoute(handler) {
  return (req, res, _next) => {
    void handler(req, res).catch((error) => sendThrownError(res, error));
  };
}
function productIdFromRequest(req) {
  const id = req.params.id;
  if (!PRODUCT_ID_PATTERN.test(id))
    throw new ProductApiError(400, "INVALID_PRODUCT_ID");
  return id;
}
function registerProductRoutes(app) {
  app.get(
    "/api/admin/products",
    requireAdmin("products.view"),
    asyncRoute(async (_req, res) => {
      const products3 = await listAdminProducts();
      res.json({ products: products3 });
    })
  );
  app.post(
    "/api/admin/products",
    requireAdmin("products.create"),
    requireAdminMutationHeader,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      const product = await createProduct(
        parseCreateProduct(req.body),
        currentAdmin(req).openId
      );
      res.status(201).json({ product });
    })
  );
  app.patch(
    "/api/admin/products/:id",
    requireAdmin("products.edit"),
    requireAdminMutationHeader,
    parseJsonBody,
    asyncRoute(async (req, res) => {
      const id = productIdFromRequest(req);
      const product = await updateProduct(
        id,
        parseProductPatch(req.body),
        currentAdmin(req).openId
      );
      res.json({ product });
    })
  );
  app.delete(
    "/api/admin/products/:id",
    requireAdmin("products.delete"),
    requireAdminMutationHeader,
    asyncRoute(async (req, res) => {
      const id = productIdFromRequest(req);
      await softDeleteProduct(id, currentAdmin(req).openId);
      res.status(204).end();
    })
  );
  app.post(
    "/api/admin/product-images",
    requireAdmin(["products.create", "products.edit"]),
    requireAdminMutationHeader,
    parseRawImageBody,
    asyncRoute(async (req, res) => {
      const contentType = req.get("Content-Type") ?? "";
      const data = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const originalFileName = decodeUploadFileName(req.get("X-File-Name"));
      const result = await uploadProductImage({
        data,
        mimeType: contentType,
        originalFileName,
        uploaderOpenId: currentAdmin(req).openId
      });
      res.status(201).json(result);
    })
  );
}

// server/orderRoutes.ts
import express3 from "express";

// server/orderRepository.ts
import { createHash as createHash2, randomBytes as randomBytes2, randomUUID as randomUUID5 } from "node:crypto";
import {
  and as and3,
  asc as asc2,
  count,
  desc as desc2,
  eq as eq4,
  inArray,
  isNull as isNull3,
  like as like2,
  or as or2,
  sql as sql2
} from "drizzle-orm";

// shared/orders.ts
var paymentStates = [
  "unpaid",
  "reported",
  "verified",
  "rejected"
];
var fulfillmentStates = [
  "pending",
  "supplier_ordered",
  "in_transit_vietnam",
  "halfway",
  "arrived_laos",
  "laos_warehouse",
  "local_delivery",
  "delivered"
];
function nextFulfillmentState(state) {
  return fulfillmentStates[fulfillmentStates.indexOf(state) + 1] ?? null;
}

// server/orderValidation.ts
var OrderApiError = class extends Error {
  constructor(status, code) {
    super(code);
    this.status = status;
    this.code = code;
    this.name = "OrderApiError";
  }
};
var LANGUAGES = ["lo", "th", "en", "vi"];
var UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var PRODUCT_ID_PATTERN2 = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
var MAX_LINES = 20;
var MAX_PAYMENT_SLIP_BASE64_LENGTH = Math.ceil(5 * 1024 * 1024 / 3) * 4;
var PAYMENT_SLIP_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp"
];
function isRecord2(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}
function invalid2(field) {
  throw new OrderApiError(400, `INVALID_${field.toUpperCase()}`);
}
function onlyKeys(value, allowed) {
  if (Object.keys(value).some((key) => !allowed.includes(key))) invalid2("fields");
}
function boundedText(value, field, max, required = true) {
  if (typeof value !== "string") invalid2(field);
  const normalized = value.trim();
  if (required && !normalized || normalized.length > max) invalid2(field);
  return normalized;
}
function parseCreateOrder(value) {
  if (!isRecord2(value)) invalid2("order");
  onlyKeys(value, [
    "idempotencyKey",
    "language",
    "customerName",
    "contact",
    "deliveryAddress",
    "customerNote",
    "items"
  ]);
  const idempotencyKey = value.idempotencyKey;
  if (typeof idempotencyKey !== "string" || !UUID_PATTERN.test(idempotencyKey)) {
    invalid2("idempotency_key");
  }
  const language = value.language;
  if (typeof language !== "string" || !LANGUAGES.includes(language)) {
    invalid2("language");
  }
  if (!Array.isArray(value.items) || value.items.length < 1 || value.items.length > MAX_LINES) {
    invalid2("items");
  }
  if (value.customerNote !== void 0 && typeof value.customerNote !== "string") {
    invalid2("customer_note");
  }
  const seen = /* @__PURE__ */ new Set();
  const items = value.items.map((raw) => {
    if (!isRecord2(raw)) invalid2("items");
    onlyKeys(raw, ["productId", "quantity"]);
    const productId = raw.productId;
    const quantity = raw.quantity;
    if (typeof productId !== "string" || !PRODUCT_ID_PATTERN2.test(productId)) {
      invalid2("product_id");
    }
    const canonicalProductId = productId.toLowerCase();
    if (seen.has(canonicalProductId)) {
      throw new OrderApiError(400, "DUPLICATE_PRODUCT");
    }
    seen.add(canonicalProductId);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 9999) {
      invalid2("quantity");
    }
    return { productId: canonicalProductId, quantity };
  });
  return {
    idempotencyKey: idempotencyKey.toLowerCase(),
    language,
    customerName: boundedText(value.customerName, "customer_name", 200),
    contact: boundedText(value.contact, "contact", 200),
    deliveryAddress: boundedText(
      value.deliveryAddress,
      "delivery_address",
      2e3
    ),
    customerNote: boundedText(
      value.customerNote ?? "",
      "customer_note",
      2e3,
      false
    ),
    // Deterministic ordering means semantically identical carts hash identically.
    items: items.sort((a, b) => a.productId.localeCompare(b.productId))
  };
}
function parseReportPayment(value) {
  if (!isRecord2(value)) invalid2("payment_report");
  onlyKeys(value, ["amountLak", "transferredAt", "reference", "note", "slip"]);
  if (!Number.isSafeInteger(value.amountLak) || value.amountLak <= 0) {
    invalid2("amount_lak");
  }
  if (value.note !== void 0 && typeof value.note !== "string") {
    invalid2("payment_note");
  }
  if (typeof value.transferredAt !== "string") invalid2("transferred_at");
  const rawDate = value.transferredAt.trim();
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(rawDate);
  const isDateTime = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(
    rawDate
  );
  if (!isDateOnly && !isDateTime) invalid2("transferred_at");
  const [year, month, day] = rawDate.slice(0, 10).split("-").map(Number);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) {
    invalid2("transferred_at");
  }
  const date = new Date(isDateOnly ? `${rawDate}T00:00:00.000Z` : rawDate);
  if (!Number.isFinite(date.getTime())) {
    invalid2("transferred_at");
  }
  if (date.getTime() > Date.now())
    throw new OrderApiError(400, "TRANSFER_DATE_IN_FUTURE");
  let reference;
  if (value.reference !== void 0) {
    reference = boundedText(value.reference, "transfer_reference", 160, false);
    if (!reference) reference = void 0;
  }
  let slip;
  if (value.slip !== void 0) {
    if (!isRecord2(value.slip)) invalid2("payment_slip");
    onlyKeys(value.slip, ["mimeType", "base64"]);
    if (typeof value.slip.mimeType !== "string" || !PAYMENT_SLIP_MIME_TYPES.includes(
      value.slip.mimeType
    )) {
      throw new OrderApiError(415, "UNSUPPORTED_SLIP_TYPE");
    }
    if (typeof value.slip.base64 !== "string" || !value.slip.base64) {
      invalid2("payment_slip_data");
    }
    if (value.slip.base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH) {
      throw new OrderApiError(413, "SLIP_TOO_LARGE");
    }
    slip = {
      mimeType: value.slip.mimeType,
      base64: value.slip.base64
    };
  }
  if (!reference && !slip) {
    throw new OrderApiError(400, "PAYMENT_REFERENCE_OR_SLIP_REQUIRED");
  }
  return {
    amountLak: value.amountLak,
    transferredAt: date.toISOString(),
    ...reference ? { reference } : {},
    note: boundedText(value.note ?? "", "payment_note", 1e3, false),
    ...slip ? { slip } : {}
  };
}
function parsePaymentDecision(value) {
  if (!isRecord2(value)) invalid2("payment_decision");
  onlyKeys(value, ["decision", "note"]);
  if (value.decision !== "verified" && value.decision !== "rejected")
    invalid2("decision");
  return {
    decision: value.decision,
    note: boundedText(value.note, "note", 1e3, false)
  };
}
function parseFulfillment(value) {
  if (!isRecord2(value)) invalid2("fulfillment");
  onlyKeys(value, ["state", "note"]);
  if (typeof value.state !== "string" || !fulfillmentStates.includes(value.state)) {
    invalid2("fulfillment_state");
  }
  return {
    state: value.state,
    ...value.note === void 0 ? {} : { note: boundedText(value.note, "note", 1e3, false) }
  };
}
function parseShipping(value) {
  if (!isRecord2(value)) invalid2("shipping");
  onlyKeys(value, ["shippingLak", "note"]);
  if (value.shippingLak !== null && (!Number.isSafeInteger(value.shippingLak) || value.shippingLak < 0)) {
    invalid2("shipping_lak");
  }
  return {
    shippingLak: value.shippingLak,
    ...value.note === void 0 ? {} : { note: boundedText(value.note, "note", 1e3, false) }
  };
}
function parseStaffRole(value) {
  if (!isRecord2(value)) invalid2("staff_role");
  onlyKeys(value, ["role"]);
  if (value.role !== "user" && value.role !== "staff" && value.role !== "admin")
    invalid2("role");
  return value.role;
}
function parseOrderId(value) {
  if (!UUID_PATTERN.test(value))
    throw new OrderApiError(400, "INVALID_ORDER_ID");
  return value.toLowerCase();
}
function parseOrderReference(value) {
  if (!/^LL-[A-F0-9]{32}$/.test(value))
    throw new OrderApiError(400, "INVALID_ORDER_REFERENCE");
  return value;
}
function parseAdminOrderQuery(query) {
  const allowed = /* @__PURE__ */ new Set(["search", "payment", "fulfillment", "page"]);
  if (Object.keys(query).some((key) => !allowed.has(key))) invalid2("query");
  if (query.search !== void 0 && typeof query.search !== "string") {
    invalid2("search");
  }
  const search = typeof query.search === "string" ? query.search.trim() : "";
  if (search.length > 200) invalid2("search");
  const payment = query.payment === void 0 || query.payment === "" ? void 0 : query.payment;
  if (payment !== void 0 && (typeof payment !== "string" || !paymentStates.includes(payment))) {
    invalid2("payment_filter");
  }
  const fulfillment = query.fulfillment === void 0 || query.fulfillment === "" ? void 0 : query.fulfillment;
  if (fulfillment !== void 0 && (typeof fulfillment !== "string" || !fulfillmentStates.includes(fulfillment))) {
    invalid2("fulfillment_filter");
  }
  const rawPage = query.page === void 0 ? "1" : query.page;
  if (typeof rawPage !== "string" || !/^[1-9]\d{0,5}$/.test(rawPage))
    invalid2("page");
  return {
    search,
    payment,
    fulfillment,
    page: Number(rawPage)
  };
}

// server/orderRepository.ts
function asIso(value) {
  return (value instanceof Date ? value : new Date(value)).toISOString();
}
function safeLak(value) {
  const number = typeof value === "bigint" ? Number(value) : Number(value);
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new OrderApiError(503, "DATABASE_VALUE_OUT_OF_RANGE");
  }
  return number;
}
function safeNullableLak(value) {
  return value === null ? null : safeLak(value);
}
function toPublicEvent(event) {
  if (event.kind !== "created" && event.kind !== "payment" && event.kind !== "fulfillment")
    return null;
  return {
    kind: event.kind,
    fromState: event.fromState,
    toState: event.toState,
    createdAt: asIso(event.createdAt)
  };
}
function toItemSnapshots(items) {
  return items.map((item) => ({
    productId: item.productId,
    names: {
      lo: item.names.lo,
      th: item.names.th,
      en: item.names.en,
      vi: item.names.vi
    },
    quantity: item.quantity,
    unitPriceLak: safeLak(item.unitPriceLak),
    lineTotalLak: safeLak(item.lineTotalLak)
  }));
}
function toPublicOrder(order, events, items = []) {
  return {
    reference: order.reference,
    paymentState: order.paymentState,
    fulfillmentState: order.fulfillmentState,
    subtotalLak: safeLak(order.subtotalLak),
    shippingLak: safeNullableLak(order.shippingLak),
    itemCount: order.itemCount,
    createdAt: asIso(order.createdAt),
    updatedAt: asIso(order.updatedAt),
    ...items.length ? { items: toItemSnapshots(items) } : {},
    events: events.map(toPublicEvent).filter((event) => event !== null)
  };
}
function toAdminEvent(event) {
  return {
    id: String(event.id),
    kind: event.kind,
    fromState: event.fromState,
    toState: event.toState,
    actorOpenId: event.actorOpenId,
    actorRole: event.actorRole,
    note: event.note,
    createdAt: asIso(event.createdAt)
  };
}
function toAdminOrder(order, items, events) {
  const report = order.paymentReport;
  const snapshots = toItemSnapshots(items);
  return {
    ...toPublicOrder(order, events),
    id: order.id,
    language: order.language,
    customerName: order.customerName,
    contact: order.contact,
    deliveryAddress: order.deliveryAddress,
    customerNote: order.customerNote,
    paymentReport: report ? { ...report } : null,
    items: snapshots,
    events: events.map(toAdminEvent)
  };
}
function canonicalHash(input) {
  const canonical = {
    idempotencyKey: input.idempotencyKey.toLowerCase(),
    language: input.language,
    customerName: input.customerName.trim(),
    contact: input.contact.trim(),
    deliveryAddress: input.deliveryAddress.trim(),
    customerNote: (input.customerNote ?? "").trim(),
    items: [...input.items].map((item) => ({
      productId: item.productId.toLowerCase(),
      quantity: item.quantity
    })).sort((a, b) => a.productId.localeCompare(b.productId))
  };
  return createHash2("sha256").update(JSON.stringify(canonical)).digest("hex");
}
function duplicateKey(error) {
  let current = error;
  for (let depth = 0; depth < 5 && current && typeof current === "object"; depth++) {
    const detail = current;
    if (detail.code === "ER_DUP_ENTRY") return true;
    current = detail.cause;
  }
  return false;
}
async function requireActor(tx, openId, roles) {
  try {
    await assertLocalPermissionInTransaction(tx, openId, "orders.manage");
  } catch (error) {
    if (error instanceof LocalAdminError)
      throw new OrderApiError(error.status, error.code);
    throw error;
  }
  const [actor] = await tx.select({ id: users.id, openId: users.openId, role: users.role }).from(users).where(eq4(users.openId, openId)).limit(1).for("update");
  if (!actor || !roles.includes(actor.role)) {
    throw new OrderApiError(
      403,
      roles.includes("admin") && roles.length === 1 ? "ADMIN_REQUIRED" : "STAFF_REQUIRED"
    );
  }
  return actor;
}
async function selectOrderForUpdate(tx, id) {
  const [order] = await tx.select().from(orders).where(eq4(orders.id, id)).limit(1).for("update");
  if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
  return order;
}
async function adminOrder(tx, order) {
  const [items, events] = await Promise.all([
    tx.select().from(orderItems).where(eq4(orderItems.orderId, order.id)).orderBy(asc2(orderItems.productId)),
    tx.select().from(orderEvents).where(eq4(orderEvents.orderId, order.id)).orderBy(asc2(orderEvents.id))
  ]);
  return toAdminOrder(order, items, events);
}
async function publicOrder(tx, order) {
  const [events, items] = await Promise.all([
    tx.select().from(orderEvents).where(eq4(orderEvents.orderId, order.id)).orderBy(asc2(orderEvents.id)),
    tx.select().from(orderItems).where(eq4(orderItems.orderId, order.id)).orderBy(asc2(orderItems.productId))
  ]);
  return toPublicOrder(order, events, items);
}
function ensurePaymentReportableState(order) {
  if (order.paymentState === "verified")
    throw new OrderApiError(409, "PAYMENT_ALREADY_VERIFIED");
  if (order.paymentState === "reported")
    throw new OrderApiError(409, "PAYMENT_ALREADY_REPORTED");
  if (order.paymentState !== "unpaid" && order.paymentState !== "rejected")
    throw new OrderApiError(409, "INVALID_PAYMENT_TRANSITION");
}
function createOrderRepository(databaseProvider = getDb) {
  async function database3() {
    const db = await databaseProvider();
    if (!db) throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    return db;
  }
  async function createOrder2(rawInput) {
    const input = parseCreateOrder(rawInput);
    const requestHash = canonicalHash(input);
    const db = await database3();
    try {
      const result = await db.transaction(async (tx) => {
        const [existing] = await tx.select().from(orders).where(eq4(orders.idempotencyKey, input.idempotencyKey)).limit(1);
        if (existing) {
          if (existing.requestHash !== requestHash)
            throw new OrderApiError(409, "IDEMPOTENCY_KEY_REUSED");
          return { order: await publicOrder(tx, existing), created: false };
        }
        const productIds = input.items.map((item) => item.productId);
        const published = await tx.select().from(products).where(
          and3(
            eq4(products.published, true),
            isNull3(products.deletedAt),
            inArray(products.id, productIds)
          )
        ).for("update");
        const byId = new Map(published.map((product) => [product.id, product]));
        if (byId.size !== productIds.length)
          throw new OrderApiError(400, "PRODUCT_UNAVAILABLE");
        let subtotalLak = 0;
        let itemCount = 0;
        const snapshots = input.items.map((item) => {
          const product = byId.get(item.productId);
          if (!product) throw new OrderApiError(400, "PRODUCT_UNAVAILABLE");
          const tierIndex = item.quantity >= 10 ? 3 : item.quantity >= 5 ? 2 : item.quantity >= 3 ? 1 : 0;
          const unitPriceLak = product.prices[tierIndex];
          const lineTotalLak = unitPriceLak * item.quantity;
          subtotalLak += lineTotalLak;
          itemCount += item.quantity;
          if (!Number.isSafeInteger(lineTotalLak) || !Number.isSafeInteger(subtotalLak)) {
            throw new OrderApiError(400, "ORDER_TOTAL_OUT_OF_RANGE");
          }
          return {
            id: randomUUID5(),
            productId: product.id,
            names: JSON.parse(
              JSON.stringify(product.names)
            ),
            quantity: item.quantity,
            unitPriceLak,
            lineTotalLak
          };
        });
        const now = /* @__PURE__ */ new Date();
        const id = randomUUID5();
        const reference = `LL-${randomBytes2(16).toString("hex").toUpperCase()}`;
        const row = {
          id,
          reference,
          idempotencyKey: input.idempotencyKey,
          requestHash,
          language: input.language,
          customerName: input.customerName,
          contact: input.contact,
          deliveryAddress: input.deliveryAddress,
          customerNote: input.customerNote ?? "",
          itemCount,
          subtotalLak,
          shippingLak: null,
          paymentState: "unpaid",
          fulfillmentState: "pending",
          paymentReport: null,
          createdAt: now,
          updatedAt: now
        };
        await tx.insert(orders).values(row);
        await tx.insert(orderItems).values(snapshots.map((item) => ({ ...item, orderId: id })));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "created",
          fromState: null,
          toState: "unpaid",
          actorOpenId: null,
          actorRole: "customer",
          note: null,
          createdAt: now
        });
        const createdOrder = {
          ...row,
          createdAt: now,
          updatedAt: now
        };
        return { order: await publicOrder(tx, createdOrder), created: true };
      });
      return result;
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      if (duplicateKey(error)) {
        try {
          const [existing] = await retryRead(
            () => db.select().from(orders).where(eq4(orders.idempotencyKey, input.idempotencyKey)).limit(1)
          );
          if (existing) {
            if (existing.requestHash !== requestHash)
              throw new OrderApiError(409, "IDEMPOTENCY_KEY_REUSED");
            return { order: await publicOrder(db, existing), created: false };
          }
        } catch (lookupError) {
          if (lookupError instanceof OrderApiError) throw lookupError;
        }
      }
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function getPublicOrder2(reference) {
    try {
      const db = await database3();
      const [order] = await retryRead(
        () => db.select().from(orders).where(eq4(orders.reference, reference)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      return await publicOrder(db, order);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function assertPaymentReportableByReference(reference) {
    try {
      const db = await database3();
      const [order] = await retryRead(
        () => db.select().from(orders).where(eq4(orders.reference, reference)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      ensurePaymentReportableState(order);
      return order.id;
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function reportPayment2(reference, report, slip) {
    const bankReference = report.reference?.trim() ?? "";
    if (!bankReference && !slip)
      throw new OrderApiError(400, "PAYMENT_REFERENCE_OR_SLIP_REQUIRED");
    const db = await database3();
    try {
      return await db.transaction(async (tx) => {
        const [order] = await tx.select().from(orders).where(eq4(orders.reference, reference)).limit(1).for("update");
        if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
        ensurePaymentReportableState(order);
        const now = /* @__PURE__ */ new Date();
        const paymentReport = {
          ...report,
          reference: bankReference,
          note: report.note ?? "",
          reportedAt: now.toISOString(),
          ...slip ? { slip } : {}
        };
        await tx.update(orders).set({ paymentState: "reported", paymentReport, updatedAt: now }).where(eq4(orders.id, order.id));
        await tx.insert(orderEvents).values({
          orderId: order.id,
          kind: "payment",
          fromState: order.paymentState,
          toState: "reported",
          actorOpenId: null,
          actorRole: "customer",
          // Report history is deliberately private and remains available after re-reporting.
          note: JSON.stringify({
            report: {
              amountLak: paymentReport.amountLak,
              transferredAt: paymentReport.transferredAt,
              reference: paymentReport.reference,
              note: paymentReport.note,
              reportedAt: paymentReport.reportedAt
            }
          }),
          createdAt: now
        });
        return {
          ...order,
          paymentState: "reported",
          paymentReport,
          updatedAt: now
        };
      }).then(async (updated) => ({
        order: await publicOrder(db, updated),
        created: false
      }));
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function getPaymentSlipMetadata2(id) {
    try {
      const db = await database3();
      const [order] = await retryRead(
        () => db.select().from(orders).where(eq4(orders.id, id)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      const report = order.paymentReport;
      if (!report?.slip) throw new OrderApiError(404, "PAYMENT_SLIP_NOT_FOUND");
      return {
        orderId: order.id,
        slip: {
          key: report.slip.key,
          mimeType: report.slip.mimeType,
          sizeBytes: report.slip.sizeBytes
        }
      };
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function listAdminOrders2(input) {
    try {
      const db = await database3();
      const pageSize = 25;
      const conditions = [];
      if (input.payment)
        conditions.push(eq4(orders.paymentState, input.payment));
      if (input.fulfillment)
        conditions.push(eq4(orders.fulfillmentState, input.fulfillment));
      if (input.search) {
        const term = `%${input.search.replace(/[\\%_]/g, "\\$&")}%`;
        conditions.push(
          or2(
            like2(orders.reference, term),
            like2(orders.customerName, term),
            like2(orders.contact, term)
          )
        );
      }
      const where = conditions.length ? and3(...conditions) : void 0;
      const [rows, countRow, salesRow] = await Promise.all([
        retryRead(
          () => db.select().from(orders).where(where).orderBy(desc2(orders.createdAt), desc2(orders.id)).limit(pageSize + 1).offset((input.page - 1) * pageSize)
        ),
        retryRead(() => db.select({ total: count() }).from(orders)),
        retryRead(
          () => db.select({
            verifiedOrders: sql2`COALESCE(SUM(CASE WHEN ${orders.paymentState} = 'verified' THEN 1 ELSE 0 END), 0)`,
            verifiedProductSalesLak: sql2`COALESCE(SUM(CASE WHEN ${orders.paymentState} = 'verified' THEN ${orders.subtotalLak} ELSE 0 END), 0)`,
            quotedShippingLak: sql2`COALESCE(SUM(COALESCE(${orders.shippingLak}, 0)), 0)`
          }).from(orders)
        )
      ]);
      const hasMore = rows.length > pageSize;
      const pageRows = rows.slice(0, pageSize);
      const adminOrders = await Promise.all(
        pageRows.map((order) => adminOrder(db, order))
      );
      const aggregate = salesRow[0] ?? {
        verifiedOrders: 0,
        verifiedProductSalesLak: 0,
        quotedShippingLak: 0
      };
      const sales = {
        totalOrders: Number(countRow[0]?.total ?? 0),
        verifiedOrders: safeLak(aggregate.verifiedOrders),
        verifiedProductSalesLak: safeLak(aggregate.verifiedProductSalesLak),
        quotedShippingLak: safeLak(aggregate.quotedShippingLak)
      };
      return { orders: adminOrders, sales, page: input.page, hasMore };
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function getAdminOrder2(id) {
    try {
      const db = await database3();
      const [order] = await retryRead(
        () => db.select().from(orders).where(eq4(orders.id, id)).limit(1)
      );
      if (!order) throw new OrderApiError(404, "ORDER_NOT_FOUND");
      return await adminOrder(db, order);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function decidePayment2(id, decision, note, actorOpenId) {
    const db = await database3();
    try {
      await db.transaction(async (tx) => {
        const actor = await requireActor(tx, actorOpenId, ["staff", "admin"]);
        const order = await selectOrderForUpdate(tx, id);
        if (order.paymentState !== "reported")
          throw new OrderApiError(
            409,
            order.paymentState === "verified" ? "PAYMENT_ALREADY_VERIFIED" : "PAYMENT_NOT_REPORTED"
          );
        if (decision === "verified") {
          const report = order.paymentReport;
          if (!report || report.amountLak !== safeLak(order.subtotalLak))
            throw new OrderApiError(409, "PAYMENT_AMOUNT_MISMATCH");
        }
        const now = /* @__PURE__ */ new Date();
        await tx.update(orders).set({ paymentState: decision, updatedAt: now }).where(eq4(orders.id, id));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "payment",
          fromState: "reported",
          toState: decision,
          actorOpenId: actor.openId,
          actorRole: actor.role,
          note,
          createdAt: now
        });
      });
      return await getAdminOrder2(id);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function advanceFulfillment2(id, state, note, actorOpenId) {
    const db = await database3();
    try {
      await db.transaction(async (tx) => {
        const actor = await requireActor(tx, actorOpenId, ["staff", "admin"]);
        const order = await selectOrderForUpdate(tx, id);
        if (order.paymentState !== "verified")
          throw new OrderApiError(409, "PAYMENT_NOT_VERIFIED");
        const expected = nextFulfillmentState(order.fulfillmentState);
        if (!expected || state !== expected)
          throw new OrderApiError(409, "INVALID_FULFILLMENT_TRANSITION");
        const now = /* @__PURE__ */ new Date();
        await tx.update(orders).set({ fulfillmentState: state, updatedAt: now }).where(eq4(orders.id, id));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "fulfillment",
          fromState: order.fulfillmentState,
          toState: state,
          actorOpenId: actor.openId,
          actorRole: actor.role,
          note: note ?? null,
          createdAt: now
        });
      });
      return await getAdminOrder2(id);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function updateShipping2(id, shippingLak, note, actorOpenId) {
    const db = await database3();
    try {
      await db.transaction(async (tx) => {
        const actor = await requireActor(tx, actorOpenId, ["staff", "admin"]);
        const order = await selectOrderForUpdate(tx, id);
        const now = /* @__PURE__ */ new Date();
        await tx.update(orders).set({ shippingLak, updatedAt: now }).where(eq4(orders.id, id));
        await tx.insert(orderEvents).values({
          orderId: id,
          kind: "shipping",
          fromState: order.shippingLak === null ? null : String(order.shippingLak),
          toState: shippingLak === null ? "cleared" : String(shippingLak),
          actorOpenId: actor.openId,
          actorRole: actor.role,
          note: note ?? null,
          createdAt: now
        });
      });
      return await getAdminOrder2(id);
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function listStaff2(search) {
    try {
      const db = await database3();
      const where = search ? or2(
        like2(users.name, `%${search.replace(/[\\%_]/g, "\\$&")}%`),
        like2(users.email, `%${search.replace(/[\\%_]/g, "\\$&")}%`)
      ) : void 0;
      const rows = await retryRead(
        () => db.select({
          id: users.id,
          name: users.name,
          email: users.email,
          role: users.role,
          lastSignedIn: users.lastSignedIn
        }).from(users).where(where).orderBy(asc2(users.id)).limit(1e3)
      );
      return rows.map((row) => ({
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        lastSignedIn: asIso(row.lastSignedIn)
      }));
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  async function changeStaffRole2(id, role, actorOpenId) {
    if (isLocalAdminMode()) throw new OrderApiError(403, "PERMISSION_DENIED");
    const db = await database3();
    try {
      await db.transaction(async (tx) => {
        const lockedUsers = await tx.select({ id: users.id, openId: users.openId, role: users.role }).from(users).orderBy(asc2(users.id)).for("update");
        const actor = lockedUsers.find((user) => user.openId === actorOpenId);
        if (!actor || actor.role !== "admin")
          throw new OrderApiError(403, "ADMIN_REQUIRED");
        const target = lockedUsers.find((user) => user.id === id);
        if (!target) throw new OrderApiError(404, "ACCOUNT_NOT_FOUND");
        if (target.role === "admin" && role !== "admin" && lockedUsers.filter((user) => user.role === "admin").length <= 1) {
          throw new OrderApiError(409, "LAST_ADMIN_REQUIRED");
        }
        if (target.role !== role)
          await tx.update(users).set({ role }).where(eq4(users.id, id));
      });
      const dbAgain = await database3();
      const [row] = await dbAgain.select({
        id: users.id,
        name: users.name,
        email: users.email,
        role: users.role,
        lastSignedIn: users.lastSignedIn
      }).from(users).where(eq4(users.id, id)).limit(1);
      if (!row) throw new OrderApiError(404, "ACCOUNT_NOT_FOUND");
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        role: row.role,
        lastSignedIn: asIso(row.lastSignedIn)
      };
    } catch (error) {
      if (error instanceof OrderApiError) throw error;
      throw new OrderApiError(503, "DATABASE_UNAVAILABLE");
    }
  }
  return {
    createOrder: createOrder2,
    getPublicOrder: getPublicOrder2,
    assertPaymentReportable: assertPaymentReportableByReference,
    reportPayment: reportPayment2,
    getPaymentSlipMetadata: getPaymentSlipMetadata2,
    listAdminOrders: listAdminOrders2,
    getAdminOrder: getAdminOrder2,
    decidePayment: decidePayment2,
    advanceFulfillment: advanceFulfillment2,
    updateShipping: updateShipping2,
    listStaff: listStaff2,
    changeStaffRole: changeStaffRole2
  };
}
var repository = createOrderRepository();
var createOrder = repository.createOrder;
var getPublicOrder = repository.getPublicOrder;
var assertPaymentReportable = repository.assertPaymentReportable;
var reportPayment = repository.reportPayment;
var getPaymentSlipMetadata = repository.getPaymentSlipMetadata;
var listAdminOrders = repository.listAdminOrders;
var getAdminOrder = repository.getAdminOrder;
var decidePayment = repository.decidePayment;
var advanceFulfillment = repository.advanceFulfillment;
var updateShipping = repository.updateShipping;
var listStaff = repository.listStaff;
var changeStaffRole = repository.changeStaffRole;

// server/paymentSlips.ts
import {
  createCipheriv,
  createDecipheriv,
  hkdfSync,
  randomBytes as randomBytes3,
  randomUUID as randomUUID6
} from "node:crypto";
import sharp2 from "sharp";
var MAX_PAYMENT_SLIP_BYTES = 5 * 1024 * 1024;
var MAX_PAYMENT_SLIP_BASE64_LENGTH2 = Math.ceil(MAX_PAYMENT_SLIP_BYTES / 3) * 4;
var MAX_IMAGE_PIXELS = 25e6;
var MAGIC = Buffer.from("LLSLIP01", "ascii");
var IV_BYTES = 12;
var TAG_BYTES = 16;
var ENVELOPE_BYTES = MAGIC.length + IV_BYTES + TAG_BYTES;
var MAX_ENCRYPTED_BYTES = MAX_PAYMENT_SLIP_BYTES + ENVELOPE_BYTES;
var ENCRYPTION_CONTEXT = "loomlink-payment-slip-encryption-v1";
var ORDER_AAD_CONTEXT = "loomlink-payment-slip-order-v1:";
var formats = {
  "image/jpeg": { sharpFormat: "jpeg", extension: "jpg" },
  "image/png": { sharpFormat: "png", extension: "png" },
  "image/webp": { sharpFormat: "webp", extension: "webp" }
};
var privateKeyPattern = /^private\/payment-slips\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}_[0-9a-f]{8}\.bin$/i;
function isSlipMimeType(value) {
  return typeof value === "string" && Object.hasOwn(formats, value);
}
function deriveEncryptionKey() {
  const secret = ENV.cookieSecret;
  const projectId = ENV.appId;
  if (!secret || !projectId) {
    throw new OrderApiError(503, "SLIP_ENCRYPTION_UNAVAILABLE");
  }
  return Buffer.from(
    hkdfSync(
      "sha256",
      Buffer.from(secret, "utf8"),
      Buffer.from(projectId, "utf8"),
      Buffer.from(ENCRYPTION_CONTEXT, "utf8"),
      32
    )
  );
}
function orderAad(orderId) {
  return Buffer.from(`${ORDER_AAD_CONTEXT}${orderId}`, "utf8");
}
function encryptForOrder(orderId, plaintext) {
  const iv = randomBytes3(IV_BYTES);
  const cipher = createCipheriv("aes-256-gcm", deriveEncryptionKey(), iv);
  cipher.setAAD(orderAad(orderId));
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([MAGIC, iv, tag, ciphertext]);
}
function decryptForOrder(orderId, envelope) {
  if (envelope.length < ENVELOPE_BYTES + 1 || !envelope.subarray(0, MAGIC.length).equals(MAGIC)) {
    throw new Error("Invalid payment-slip envelope");
  }
  const ivStart = MAGIC.length;
  const tagStart = ivStart + IV_BYTES;
  const ciphertextStart = tagStart + TAG_BYTES;
  const iv = envelope.subarray(ivStart, tagStart);
  const tag = envelope.subarray(tagStart, ciphertextStart);
  const ciphertext = envelope.subarray(ciphertextStart);
  const decipher = createDecipheriv("aes-256-gcm", deriveEncryptionKey(), iv);
  decipher.setAAD(orderAad(orderId));
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]);
}
function decodeBase64(base64) {
  if (!base64 || base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH2) {
    throw new OrderApiError(
      base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH2 ? 413 : 400,
      base64.length > MAX_PAYMENT_SLIP_BASE64_LENGTH2 ? "SLIP_TOO_LARGE" : "INVALID_SLIP_DATA"
    );
  }
  if (base64.length % 4 !== 0) {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const contentEnd = base64.length - padding;
  for (let index = 0; index < contentEnd; index++) {
    const code = base64.charCodeAt(index);
    const valid = code >= 65 && code <= 90 || code >= 97 && code <= 122 || code >= 48 && code <= 57 || code === 43 || code === 47;
    if (!valid) throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  if (padding > 0 && base64.charCodeAt(base64.length - 1) !== 61 || padding > 1 && base64.charCodeAt(base64.length - 2) !== 61) {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  const decodedLength = base64.length / 4 * 3 - padding;
  if (decodedLength > MAX_PAYMENT_SLIP_BYTES) {
    throw new OrderApiError(413, "SLIP_TOO_LARGE");
  }
  const data = Buffer.from(base64, "base64");
  if (!data.length || data.toString("base64") !== base64) {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  if (data.length > MAX_PAYMENT_SLIP_BYTES) {
    throw new OrderApiError(413, "SLIP_TOO_LARGE");
  }
  return data;
}
function encodedOptions(mimeType) {
  switch (mimeType) {
    case "image/jpeg":
      return {
        format: "jpeg",
        options: { quality: 95, chromaSubsampling: "4:4:4" }
      };
    case "image/png":
      return {
        format: "png",
        options: { compressionLevel: 9, adaptiveFiltering: true }
      };
    case "image/webp":
      return { format: "webp", options: { quality: 95 } };
  }
}
async function readBounded(response) {
  const contentLength = response.headers.get("content-length");
  if (contentLength !== null) {
    const declared = Number(contentLength);
    if (!Number.isSafeInteger(declared) || declared < 0 || declared > MAX_ENCRYPTED_BYTES) {
      throw new Error("Payment-slip object size rejected");
    }
  }
  if (!response.body) throw new Error("Payment-slip object body unavailable");
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_ENCRYPTED_BYTES) {
        await reader.cancel();
        throw new Error("Payment-slip object size rejected");
      }
      chunks.push(Buffer.from(value));
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}
async function uploadPaymentSlip(input, orderId) {
  if (!input || typeof input !== "object" || !isSlipMimeType(input.mimeType)) {
    throw new OrderApiError(415, "UNSUPPORTED_SLIP_TYPE");
  }
  if (typeof input.base64 !== "string") {
    throw new OrderApiError(400, "INVALID_SLIP_DATA");
  }
  const data = decodeBase64(input.base64);
  const expected = formats[input.mimeType];
  let decodedFormat;
  try {
    const decoder = sharp2(data, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      sequentialRead: true
    });
    const metadata = await decoder.metadata();
    decodedFormat = metadata.format;
    if (!metadata.width || !metadata.height || metadata.width * metadata.height > MAX_IMAGE_PIXELS) {
      throw new Error("Image dimensions rejected");
    }
    await decoder.stats();
  } catch {
    throw new OrderApiError(415, "INVALID_SLIP_DATA");
  }
  if (decodedFormat !== expected.sharpFormat) {
    throw new OrderApiError(415, "SLIP_MIME_MISMATCH");
  }
  let sanitized;
  try {
    const output = encodedOptions(input.mimeType);
    sanitized = await sharp2(data, {
      failOn: "error",
      limitInputPixels: MAX_IMAGE_PIXELS,
      sequentialRead: true
    }).rotate().toFormat(output.format, output.options).toBuffer();
  } catch {
    throw new OrderApiError(415, "INVALID_SLIP_DATA");
  }
  if (!sanitized.length) throw new OrderApiError(415, "INVALID_SLIP_DATA");
  if (sanitized.length > MAX_PAYMENT_SLIP_BYTES) {
    throw new OrderApiError(413, "SLIP_TOO_LARGE");
  }
  let encrypted;
  try {
    encrypted = encryptForOrder(orderId, sanitized);
  } catch (error) {
    if (error instanceof OrderApiError) throw error;
    throw new OrderApiError(503, "SLIP_ENCRYPTION_UNAVAILABLE");
  }
  const requestedKey = `private/payment-slips/${randomUUID6()}.bin`;
  let stored;
  try {
    stored = await storagePut(
      requestedKey,
      encrypted,
      "application/octet-stream"
    );
  } catch {
    throw new OrderApiError(503, "STORAGE_UNAVAILABLE");
  }
  if (!privateKeyPattern.test(stored.key)) {
    throw new OrderApiError(503, "STORAGE_UNAVAILABLE");
  }
  return {
    key: stored.key,
    mimeType: input.mimeType,
    sizeBytes: sanitized.length
  };
}
async function getPaymentSlipImage(slip, orderId) {
  if (!privateKeyPattern.test(slip.key) || !isSlipMimeType(slip.mimeType) || !Number.isSafeInteger(slip.sizeBytes) || slip.sizeBytes < 1 || slip.sizeBytes > MAX_PAYMENT_SLIP_BYTES) {
    throw new OrderApiError(404, "PAYMENT_SLIP_NOT_FOUND");
  }
  let objectBytes;
  try {
    const signedUrl = await storageGetSignedUrl(slip.key, 300);
    const response = await fetch(signedUrl, {
      signal: AbortSignal.timeout(15e3),
      redirect: "error"
    });
    if (!response.ok) throw new Error("Payment-slip object fetch failed");
    objectBytes = await readBounded(response);
  } catch {
    throw new OrderApiError(503, "PAYMENT_SLIP_UNAVAILABLE");
  }
  let data;
  try {
    data = decryptForOrder(orderId, objectBytes);
  } catch {
    throw new OrderApiError(503, "PAYMENT_SLIP_UNAVAILABLE");
  }
  if (data.length !== slip.sizeBytes) {
    throw new OrderApiError(503, "PAYMENT_SLIP_UNAVAILABLE");
  }
  return { mimeType: slip.mimeType, data };
}

// server/orderRoutes.ts
var JSON_BODY_LIMIT2 = "256kb";
var PAYMENT_REPORT_JSON_BODY_LIMIT = "8mb";
var RATE_WINDOW_MS = 6e4;
var RATE_LIMITS = { create: 10, report: 12, lookup: 90 };
var MAX_RATE_KEYS = 5e3;
var rateWindows = /* @__PURE__ */ new Map();
var rateRequests = 0;
function sendError2(res, status, code) {
  res.set("Cache-Control", "no-store").status(status).json({ error: code });
}
function sendThrownError2(res, error) {
  if (error instanceof OrderApiError) {
    sendError2(res, error.status, error.code);
    return;
  }
  sendError2(res, 500, "INTERNAL_ERROR");
}
function asyncRoute2(handler) {
  return (req, res, _next) => {
    void handler(req, res).catch((error) => sendThrownError2(res, error));
  };
}
function requireRoles(roles, permission) {
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    void sdk.authenticateRequest(req).then((user) => {
      const localMode = !!user.localAdmin || process.env.MARKETMATE_AUTH_PROVIDER === "username-password";
      if (localMode && (!permission || !adminPermissionAllowed(user, permission))) {
        sendError2(res, 403, "PERMISSION_DENIED");
        return;
      }
      if (!localMode && !roles.includes(user.role)) {
        sendError2(
          res,
          roles.length === 1 && roles[0] === "admin" ? 403 : 403,
          roles.length === 1 && roles[0] === "admin" ? "ADMIN_REQUIRED" : "STAFF_REQUIRED"
        );
        return;
      }
      req.loomLinkUser = user;
      next();
    }).catch((error) => {
      if (error instanceof LocalAdminError) {
        sendError2(res, error.status, error.code);
        return;
      }
      if (error instanceof HttpError && error.statusCode === 403) {
        if (error.message === "Invalid session cookie" || error.message === "User not found") {
          sendError2(res, 401, "AUTHENTICATION_REQUIRED");
        } else if (error.message === "Failed to sync user info") {
          sendError2(res, 503, "AUTHENTICATION_UNAVAILABLE");
        } else {
          sendError2(
            res,
            403,
            roles.length === 1 && roles[0] === "admin" ? "ADMIN_REQUIRED" : "STAFF_REQUIRED"
          );
        }
        return;
      }
      sendError2(
        res,
        isDatabaseConfigured() ? 503 : 401,
        isDatabaseConfigured() ? "DATABASE_UNAVAILABLE" : "AUTHENTICATION_REQUIRED"
      );
    });
  };
}
function currentUser(req) {
  const user = req.loomLinkUser;
  if (!user) throw new OrderApiError(401, "AUTHENTICATION_REQUIRED");
  return user;
}
function requireMutationHeader(header) {
  return (req, res, next) => {
    if (req.get(header) !== "1") {
      sendError2(res, 403, "CSRF_HEADER_REQUIRED");
      return;
    }
    if (header === "X-LoomLink-Admin" && !localAdminMutationOriginAllowed(req)) {
      sendError2(res, 403, "CSRF_REQUIRED");
      return;
    }
    next();
  };
}
function parseJsonBody2(limit = JSON_BODY_LIMIT2) {
  return (req, res, next) => {
    if (!req.is(["application/json", "application/*+json"])) {
      sendError2(res, 415, "JSON_REQUIRED");
      return;
    }
    express3.json({ limit })(req, res, (error) => {
      if (!error) return next();
      const parserError = error;
      sendError2(
        res,
        parserError.type === "entity.too.large" ? 413 : 400,
        parserError.type === "entity.too.large" ? "REQUEST_TOO_LARGE" : "INVALID_JSON"
      );
    });
  };
}
function clientAddress(req) {
  const raw = req.socket.remoteAddress ?? "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}
function publicBurstLimit(category) {
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const now = Date.now();
    const key = `${category}:${clientAddress(req)}`;
    if ((++rateRequests & 127) === 0) {
      for (const [entry, window2] of rateWindows) {
        if (now - window2.startedAt >= RATE_WINDOW_MS) rateWindows.delete(entry);
      }
    }
    let window = rateWindows.get(key);
    if (!window || now - window.startedAt >= RATE_WINDOW_MS) {
      if (!window && rateWindows.size >= MAX_RATE_KEYS) {
        const oldest = rateWindows.keys().next().value;
        if (oldest !== void 0) rateWindows.delete(oldest);
      }
      window = { startedAt: now, count: 0 };
      rateWindows.set(key, window);
    }
    if (window.count >= RATE_LIMITS[category]) {
      sendError2(res, 429, "RATE_LIMITED");
      return;
    }
    window.count += 1;
    next();
  };
}
function registerOrderRoutes(app) {
  app.post(
    "/api/orders",
    publicBurstLimit("create"),
    requireMutationHeader("X-LoomLink-Order"),
    parseJsonBody2(),
    asyncRoute2(async (req, res) => {
      const result = await createOrder(parseCreateOrder(req.body));
      res.set("Cache-Control", "no-store").status(result.created ? 201 : 200).json({ order: result.order });
    })
  );
  app.get(
    "/api/orders/:reference",
    publicBurstLimit("lookup"),
    asyncRoute2(async (req, res) => {
      const reference = parseOrderReference(req.params.reference);
      const order = await getPublicOrder(reference);
      res.set("Cache-Control", "no-store").json({ order });
    })
  );
  app.post(
    "/api/orders/:reference/payment-report",
    publicBurstLimit("report"),
    requireMutationHeader("X-LoomLink-Order"),
    parseJsonBody2(PAYMENT_REPORT_JSON_BODY_LIMIT),
    asyncRoute2(async (req, res) => {
      const reference = parseOrderReference(req.params.reference);
      const { slip: upload, ...report } = parseReportPayment(req.body);
      const orderId = await assertPaymentReportable(reference);
      const slip = upload ? await uploadPaymentSlip(upload, orderId) : void 0;
      const result = await reportPayment(reference, report, slip);
      res.set("Cache-Control", "no-store").json({ order: result.order });
    })
  );
  app.get(
    "/api/admin/orders",
    requireRoles(["staff", "admin"], "orders.view"),
    asyncRoute2(async (req, res) => {
      const filters = parseAdminOrderQuery(
        req.query
      );
      const result = await listAdminOrders(filters);
      res.set("Cache-Control", "no-store").json(result);
    })
  );
  app.get(
    "/api/admin/orders/:id",
    requireRoles(["staff", "admin"], "orders.view"),
    asyncRoute2(async (req, res) => {
      const order = await getAdminOrder(parseOrderId(req.params.id));
      res.set("Cache-Control", "no-store").json({ order });
    })
  );
  app.get(
    "/api/admin/orders/:id/payment-slip",
    requireRoles(["staff", "admin"], "orders.view"),
    asyncRoute2(async (req, res) => {
      const { orderId, slip } = await getPaymentSlipMetadata(
        parseOrderId(req.params.id)
      );
      const image = await getPaymentSlipImage(slip, orderId);
      const extension = image.mimeType === "image/jpeg" ? "jpg" : image.mimeType === "image/png" ? "png" : "webp";
      res.set({
        "Cache-Control": "private, no-store",
        Pragma: "no-cache",
        Expires: "0",
        "X-Content-Type-Options": "nosniff",
        "Content-Type": image.mimeType,
        "Content-Disposition": `inline; filename="payment-slip.${extension}"`
      }).send(image.data);
    })
  );
  app.post(
    "/api/admin/orders/:id/payment",
    requireRoles(["staff", "admin"], "orders.manage"),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody2(),
    asyncRoute2(async (req, res) => {
      const decision = parsePaymentDecision(req.body);
      const order = await decidePayment(
        parseOrderId(req.params.id),
        decision.decision,
        decision.note,
        currentUser(req).openId
      );
      res.set("Cache-Control", "no-store").json({ order });
    })
  );
  app.post(
    "/api/admin/orders/:id/fulfillment",
    requireRoles(["staff", "admin"], "orders.manage"),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody2(),
    asyncRoute2(async (req, res) => {
      const input = parseFulfillment(req.body);
      const order = await advanceFulfillment(
        parseOrderId(req.params.id),
        input.state,
        input.note,
        currentUser(req).openId
      );
      res.set("Cache-Control", "no-store").json({ order });
    })
  );
  app.patch(
    "/api/admin/orders/:id/shipping",
    requireRoles(["staff", "admin"], "orders.manage"),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody2(),
    asyncRoute2(async (req, res) => {
      const input = parseShipping(req.body);
      const order = await updateShipping(
        parseOrderId(req.params.id),
        input.shippingLak,
        input.note,
        currentUser(req).openId
      );
      res.set("Cache-Control", "no-store").json({ order });
    })
  );
  app.get(
    "/api/admin/staff",
    requireRoles(["admin"]),
    asyncRoute2(async (req, res) => {
      if (Object.keys(req.query).some((key) => key !== "search")) {
        throw new OrderApiError(400, "INVALID_QUERY");
      }
      if (req.query.search !== void 0 && typeof req.query.search !== "string") {
        throw new OrderApiError(400, "INVALID_SEARCH");
      }
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search.length > 200) throw new OrderApiError(400, "INVALID_SEARCH");
      const accounts = await listStaff(search);
      res.set("Cache-Control", "no-store").json({ accounts });
    })
  );
  app.patch(
    "/api/admin/staff/:id",
    requireRoles(["admin"]),
    requireMutationHeader("X-LoomLink-Admin"),
    parseJsonBody2(),
    asyncRoute2(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0)
        throw new OrderApiError(400, "INVALID_ACCOUNT_ID");
      const role = parseStaffRole(req.body);
      const account = await changeStaffRole(id, role, currentUser(req).openId);
      res.set("Cache-Control", "no-store").json({ account });
    })
  );
}

// server/firebaseAuthRoutes.ts
import { randomBytes as randomBytes4, timingSafeEqual as timingSafeEqual2 } from "node:crypto";
import express4 from "express";
import { parse as parseCookieHeader5 } from "cookie";
var CSRF_COOKIE_NAME = "__Secure-marketmate_firebase_csrf_marketmate_stage2";
var CSRF_TTL_MS = 10 * 60 * 1e3;
var SESSION_TTL_MS = 8 * 60 * 60 * 1e3;
var SESSION_TTL_SECONDS = SESSION_TTL_MS / 1e3;
var RATE_WINDOW_MS2 = 15 * 60 * 1e3;
var RATE_LIMIT = 30;
var MAX_RATE_KEYS2 = 4096;
var JSON_BODY_LIMIT3 = "16kb";
var ROUTE_NOT_FOUND = 401;
function sendError3(res, status, error) {
  res.set("Cache-Control", "no-store").status(status).json({ error });
}
function noStore(_req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}
function routeRateLimiter() {
  const windows = /* @__PURE__ */ new Map();
  let requests = 0;
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const address = req.socket.remoteAddress ?? "unknown";
    const now = Date.now();
    if ((++requests & 63) === 0) {
      for (const [key, window2] of windows) {
        if (now - window2.startedAt >= RATE_WINDOW_MS2) windows.delete(key);
      }
    }
    let window = windows.get(address);
    if (!window || now - window.startedAt >= RATE_WINDOW_MS2) {
      if (!window && windows.size >= MAX_RATE_KEYS2) {
        for (const [key, candidate] of windows) {
          if (now - candidate.startedAt >= RATE_WINDOW_MS2) windows.delete(key);
        }
        if (windows.size >= MAX_RATE_KEYS2) {
          sendError3(res, 429, "RATE_LIMITED");
          return;
        }
      }
      window = { startedAt: now, count: 0 };
      windows.set(address, window);
    }
    if (window.count >= RATE_LIMIT) {
      sendError3(res, 429, "RATE_LIMITED");
      return;
    }
    window.count += 1;
    next();
  };
}
function csrfCookieOptions() {
  const basePath = getServerBasePath();
  return {
    httpOnly: true,
    secure: true,
    sameSite: "none",
    path: basePath ? `${basePath}/` : "/"
  };
}
function requireConfiguredOrigin(req, res, next) {
  const configuredOrigin = process.env.MARKETMATE_PUBLIC_ORIGIN;
  if (!configuredOrigin) {
    sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  let validOrigin = false;
  try {
    const parsed = new URL(configuredOrigin);
    validOrigin = parsed.protocol === "https:" && parsed.origin === configuredOrigin && !parsed.username && !parsed.password && parsed.pathname === "/" && !parsed.search && !parsed.hash;
  } catch {
    validOrigin = false;
  }
  if (!validOrigin) {
    sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  if (req.get("X-MarketMate-Auth") !== "1" || req.get("Origin") !== configuredOrigin) {
    sendError3(res, 403, "CSRF_REQUIRED");
    return;
  }
  next();
}
function parseLimitedJson(req, res, next) {
  if (!req.is("application/json")) {
    sendError3(res, ROUTE_NOT_FOUND, "AUTHENTICATION_REQUIRED");
    return;
  }
  express4.json({ limit: JSON_BODY_LIMIT3, type: "application/json" })(
    req,
    res,
    (error) => {
      if (error) {
        sendError3(res, ROUTE_NOT_FOUND, "AUTHENTICATION_REQUIRED");
        return;
      }
      next();
    }
  );
}
function isFirebaseRequestBody(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const body = value;
  const keys = Object.keys(body);
  return keys.length === 2 && keys.includes("idToken") && keys.includes("csrfToken") && typeof body.idToken === "string" && body.idToken.length > 0 && typeof body.csrfToken === "string" && body.csrfToken.length > 0;
}
function nonceMatches(bodyNonce, cookieNonce) {
  if (!cookieNonce) return false;
  const body = Buffer.from(bodyNonce, "utf8");
  const cookie = Buffer.from(cookieNonce, "utf8");
  return body.length === cookie.length && timingSafeEqual2(body, cookie);
}
function isVerifiedPasswordToken(decoded) {
  const claims = decoded;
  return claims.email_verified === true && claims.firebase?.sign_in_provider === "password" && typeof claims.uid === "string" && claims.uid.length > 0;
}
function hasVerifiedEmail(decoded) {
  return decoded.email_verified === true;
}
function isInvalidFirebaseCredential2(error) {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  return (/* @__PURE__ */ new Set([
    "auth/argument-error",
    "auth/invalid-id-token",
    "auth/id-token-expired",
    "auth/id-token-revoked",
    "auth/user-disabled",
    "auth/user-not-found"
  ])).has(code);
}
async function createFirebaseSession(req, res, body) {
  const cookies = parseCookieHeader5(req.headers.cookie ?? "");
  if (!nonceMatches(body.csrfToken, cookies[CSRF_COOKIE_NAME])) {
    sendError3(res, 403, "CSRF_REQUIRED");
    return;
  }
  let auth;
  try {
    auth = await getFirebaseAdminAuth();
  } catch {
    sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  let decoded;
  try {
    decoded = await auth.verifyIdToken(body.idToken, true);
  } catch (error) {
    if (error instanceof FirebaseAuthUnavailableError) {
      sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    } else if (isInvalidFirebaseCredential2(error)) {
      sendError3(res, 401, "AUTHENTICATION_REQUIRED");
    } else {
      sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    }
    return;
  }
  if (!hasVerifiedEmail(decoded)) {
    sendError3(res, 403, "EMAIL_VERIFICATION_REQUIRED");
    return;
  }
  if (!isVerifiedPasswordToken(decoded)) {
    sendError3(res, 401, "AUTHENTICATION_REQUIRED");
    return;
  }
  const authTime = decoded.auth_time;
  const nowSeconds = Math.floor(Date.now() / 1e3);
  if (typeof authTime !== "number" || !Number.isFinite(authTime) || nowSeconds - authTime > 300 || authTime - nowSeconds > 60) {
    sendError3(res, 401, "AUTHENTICATION_REQUIRED");
    return;
  }
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) {
    sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  const claims = decoded;
  const openId = firebaseUserOpenId(projectId, claims.uid);
  let user;
  try {
    user = await getUserByOpenId(openId);
  } catch {
    sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  if (!user || user.loginMethod !== "firebase-password" || typeof user.email === "string" && typeof claims.email === "string" && user.email.trim().toLowerCase() !== claims.email.trim().toLowerCase()) {
    sendError3(res, 403, "ACCOUNT_NOT_PROVISIONED");
    return;
  }
  let sessionCookie;
  try {
    sessionCookie = await auth.createSessionCookie(body.idToken, {
      expiresIn: SESSION_TTL_MS
    });
  } catch {
    sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  const sessionOptions = getSessionCookieOptions(req);
  res.cookie(firebaseSessionCookieName(), sessionCookie, {
    ...sessionOptions,
    maxAge: SESSION_TTL_MS
  });
  res.clearCookie(CSRF_COOKIE_NAME, {
    ...csrfCookieOptions(),
    maxAge: -1
  });
  res.set("Cache-Control", "no-store").json({ ok: true });
}
function registerFirebaseAuthRoutes(app) {
  if (!isFirebasePasswordMode()) return;
  const rateLimit = routeRateLimiter();
  app.get("/api/auth/firebase/csrf", noStore, rateLimit, (_req, res) => {
    const csrfToken = randomBytes4(32).toString("base64url");
    res.cookie(CSRF_COOKIE_NAME, csrfToken, {
      ...csrfCookieOptions(),
      maxAge: CSRF_TTL_MS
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
        sendError3(res, 401, "AUTHENTICATION_REQUIRED");
        return;
      }
      void createFirebaseSession(req, res, req.body).catch(() => {
        sendError3(res, 503, "AUTHENTICATION_UNAVAILABLE");
      });
    }
  );
}

// server/localAdminRoutes.ts
import { randomBytes as randomBytes5, createHash as createHash3, timingSafeEqual as timingSafeEqual3 } from "node:crypto";
import express5 from "express";
import { parse as parseCookieHeader6 } from "cookie";
var JSON_BODY_LIMIT4 = "16kb";
var RATE_WINDOW_MS3 = 15 * 60 * 1e3;
var MAX_RATE_KEYS3 = 4096;
var RATE_LIMITS2 = {
  login: 30,
  setup: 10,
  password: 30,
  read: 300,
  management: 120
};
var GLOBAL_LIMIT = 12e3;
var rateWindows2 = /* @__PURE__ */ new Map();
var rateRequestCount = 0;
var globalWindow = { startedAt: Date.now(), count: 0 };
function sendError4(res, status, code) {
  res.set("Cache-Control", "no-store").status(status).json({ error: code });
}
function noStore2(_req, res, next) {
  res.set("Cache-Control", "no-store");
  next();
}
function asyncRoute3(handler) {
  return (req, res, _next) => {
    void handler(req, res).catch((error) => sendThrownError3(res, error));
  };
}
function sendThrownError3(res, error) {
  if (error instanceof LocalAdminError) {
    sendError4(res, error.status, error.code);
    return;
  }
  const statusCode = error && typeof error === "object" && "statusCode" in error ? Number(error.statusCode) : 0;
  if (statusCode === 403) {
    sendError4(res, 401, "AUTHENTICATION_REQUIRED");
    return;
  }
  sendError4(res, 503, "AUTHENTICATION_UNAVAILABLE");
}
function clientAddress2(req) {
  const raw = req.socket.remoteAddress ?? "unknown";
  return raw.startsWith("::ffff:") ? raw.slice(7) : raw;
}
function boundedRateLimit() {
  return (req, res, next) => {
    res.set("Cache-Control", "no-store");
    const now = Date.now();
    if (now - globalWindow.startedAt >= RATE_WINDOW_MS3) {
      globalWindow = { startedAt: now, count: 0 };
    }
    if (globalWindow.count >= GLOBAL_LIMIT) {
      sendError4(res, 429, "RATE_LIMITED");
      return;
    }
    globalWindow.count += 1;
    if ((++rateRequestCount & 63) === 0) {
      for (const [key2, window2] of rateWindows2) {
        if (now - window2.startedAt >= RATE_WINDOW_MS3) rateWindows2.delete(key2);
      }
    }
    const category = req.path === "/api/auth/local/login" ? "login" : req.path === "/api/auth/local/setup" ? "setup" : req.path === "/api/auth/local/change-password" ? "password" : req.method === "GET" ? "read" : "management";
    const key = `${category}:${clientAddress2(req)}`;
    let window = rateWindows2.get(key);
    if (!window || now - window.startedAt >= RATE_WINDOW_MS3) {
      if (!window && rateWindows2.size >= MAX_RATE_KEYS3) {
        for (const [entry, candidate] of rateWindows2) {
          if (now - candidate.startedAt >= RATE_WINDOW_MS3)
            rateWindows2.delete(entry);
        }
        if (rateWindows2.size >= MAX_RATE_KEYS3) {
          sendError4(res, 429, "RATE_LIMITED");
          return;
        }
      }
      window = { startedAt: now, count: 0 };
      rateWindows2.set(key, window);
    }
    if (window.count >= RATE_LIMITS2[category]) {
      sendError4(res, 429, "RATE_LIMITED");
      return;
    }
    window.count += 1;
    next();
  };
}
function isLocalAdminMutationCsrfValid(input) {
  if (input.authHeader !== "1" || input.origin !== input.configuredOrigin || !input.csrfHeader || !input.csrfCookie)
    return false;
  const cookieDigest = createHash3("sha256").update(input.csrfCookie, "utf8").digest();
  const headerDigest = createHash3("sha256").update(input.csrfHeader, "utf8").digest();
  return timingSafeEqual3(cookieDigest, headerDigest);
}
function requireMutationProtection(req, res, next) {
  const config = getLocalAdminRuntimeConfig();
  if (!config) {
    sendError4(res, 503, "AUTHENTICATION_UNAVAILABLE");
    return;
  }
  const cookieNonce = parseCookieHeader6(req.headers.cookie ?? "")[LOCAL_ADMIN_CSRF_COOKIE];
  if (!isLocalAdminMutationCsrfValid({
    origin: req.get("Origin"),
    configuredOrigin: config.publicOrigin,
    authHeader: req.get("X-MarketMate-Auth"),
    csrfHeader: req.get("X-CSRF-Token"),
    csrfCookie: cookieNonce
  })) {
    sendError4(res, 403, "CSRF_REQUIRED");
    return;
  }
  next();
}
function parseJsonBody3(req, res, next) {
  if (!req.is(["application/json", "application/*+json"])) {
    sendError4(res, 400, "INVALID_INPUT");
    return;
  }
  express5.json({ limit: JSON_BODY_LIMIT4 })(req, res, (error) => {
    if (!error) return next();
    sendError4(res, 400, "INVALID_INPUT");
  });
}
function isPlainObject(value) {
  return Boolean(value && typeof value === "object" && !Array.isArray(value));
}
function hasExactKeys(value, required, optional = []) {
  if (!isPlainObject(value)) return false;
  const keys = Object.keys(value);
  return required.every((key) => keys.includes(key)) && keys.every((key) => required.includes(key) || optional.includes(key));
}
function constantTimeSecretMatches(candidate, expected) {
  const left = createHash3("sha256").update(candidate, "utf8").digest();
  const right = createHash3("sha256").update(expected, "utf8").digest();
  return timingSafeEqual3(left, right);
}
async function requirePermission(req, permission) {
  const user = await authenticateLocalAdminRequest(req);
  if (user.localAdmin?.mustChangePassword)
    throw new LocalAdminError(403, "PASSWORD_CHANGE_REQUIRED");
  if (!user.localAdmin || !hasAdminPermission(user, permission))
    throw new LocalAdminError(403, "PERMISSION_DENIED");
  return user;
}
function toAccountResponse(row) {
  return {
    id: row.user.id,
    username: row.account.username,
    name: row.user.name ?? "",
    isSuperAdmin: row.account.isSuperAdmin,
    permissions: row.account.permissions,
    mustChangePassword: row.account.mustChangePassword,
    disabled: Boolean(row.account.disabledAt),
    lastSignedIn: row.user.lastSignedIn instanceof Date ? row.user.lastSignedIn.toISOString() : new Date(row.user.lastSignedIn).toISOString()
  };
}
function registerLocalAdminRoutes(app) {
  if (!isLocalAdminMode()) return;
  const rateLimit = boundedRateLimit();
  app.get(
    "/api/auth/local/status",
    noStore2,
    rateLimit,
    asyncRoute3(async (_req, res) => {
      if (!getLocalAdminRuntimeConfig()) {
        sendError4(res, 503, "AUTHENTICATION_UNAVAILABLE");
        return;
      }
      const status = await getLocalAdminSetupStatus();
      res.set("Cache-Control", "no-store").json(status);
    })
  );
  app.get("/api/auth/local/csrf", noStore2, rateLimit, (_req, res) => {
    if (!getLocalAdminRuntimeConfig()) {
      sendError4(res, 503, "AUTHENTICATION_UNAVAILABLE");
      return;
    }
    const csrfToken = randomBytes5(32).toString("base64url");
    res.cookie(LOCAL_ADMIN_CSRF_COOKIE, csrfToken, {
      ...localAdminCookieOptions(),
      maxAge: LOCAL_ADMIN_CSRF_TTL_MS
    });
    res.set("Cache-Control", "no-store").json({ csrfToken });
  });
  app.post(
    "/api/auth/local/setup",
    noStore2,
    rateLimit,
    requireMutationProtection,
    parseJsonBody3,
    asyncRoute3(async (req, res) => {
      if (!hasExactKeys(req.body, ["setupToken", "password"]) || typeof req.body.setupToken !== "string" || typeof req.body.password !== "string") {
        sendError4(res, 400, "INVALID_INPUT");
        return;
      }
      const config = getLocalAdminRuntimeConfig();
      if (!config) {
        sendError4(res, 503, "AUTHENTICATION_UNAVAILABLE");
        return;
      }
      if (!constantTimeSecretMatches(req.body.setupToken, config.setupToken)) {
        sendError4(res, 403, "SETUP_CLOSED");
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
    noStore2,
    rateLimit,
    requireMutationProtection,
    parseJsonBody3,
    asyncRoute3(async (req, res) => {
      if (!hasExactKeys(req.body, ["username", "password"]) || typeof req.body.username !== "string" || req.body.username.length > 128 || typeof req.body.password !== "string" || req.body.password.length > 128) {
        sendError4(res, 401, "INVALID_CREDENTIALS");
        return;
      }
      const current = await authenticateLocalAdmin(
        req.body.username,
        req.body.password
      );
      if (!current) {
        sendError4(res, 401, "INVALID_CREDENTIALS");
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
        mustChangePassword: current.account.mustChangePassword
      });
    })
  );
  app.post(
    "/api/auth/local/change-password",
    noStore2,
    rateLimit,
    requireMutationProtection,
    parseJsonBody3,
    asyncRoute3(async (req, res) => {
      if (!hasExactKeys(req.body, ["currentPassword", "password"]) || typeof req.body.currentPassword !== "string" || typeof req.body.password !== "string") {
        sendError4(res, 400, "INVALID_INPUT");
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
      res.set("Cache-Control", "no-store").json({ ok: true, mustChangePassword: false });
    })
  );
  app.post(
    "/api/auth/local/logout",
    noStore2,
    rateLimit,
    requireMutationProtection,
    asyncRoute3(async (req, res) => {
      await logoutLocalAdminSession(req, res);
      res.set("Cache-Control", "no-store").json({ ok: true });
    })
  );
  app.get(
    "/api/admin/users",
    noStore2,
    rateLimit,
    asyncRoute3(async (req, res) => {
      await requirePermission(req, "users.view");
      if (Object.keys(req.query).some((key) => key !== "search") || req.query.search !== void 0 && typeof req.query.search !== "string") {
        sendError4(res, 400, "INVALID_INPUT");
        return;
      }
      const search = typeof req.query.search === "string" ? req.query.search.trim() : "";
      if (search.length > 200) {
        sendError4(res, 400, "INVALID_INPUT");
        return;
      }
      res.set("Cache-Control", "no-store").json({ accounts: await listLocalAdminAccounts(search) });
    })
  );
  app.post(
    "/api/admin/users",
    noStore2,
    rateLimit,
    requireMutationProtection,
    parseJsonBody3,
    asyncRoute3(async (req, res) => {
      if (!hasExactKeys(
        req.body,
        ["username", "name", "password", "permissions"],
        ["isSuperAdmin"]
      )) {
        sendError4(res, 400, "INVALID_INPUT");
        return;
      }
      const actor = await requirePermission(req, "users.create");
      const created = await createLocalAdminAccount(actor.openId, req.body);
      res.set("Cache-Control", "no-store").status(201).json({ account: toAccountResponse(created) });
    })
  );
  app.patch(
    "/api/admin/users/:id",
    noStore2,
    rateLimit,
    requireMutationProtection,
    parseJsonBody3,
    asyncRoute3(async (req, res) => {
      if (!isPlainObject(req.body)) {
        sendError4(res, 400, "INVALID_INPUT");
        return;
      }
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        sendError4(res, 400, "INVALID_INPUT");
        return;
      }
      const actor = await requirePermission(req, "users.edit");
      const updated = await patchLocalAdminAccount(actor.openId, id, req.body);
      res.set("Cache-Control", "no-store").json({ account: toAccountResponse(updated) });
    })
  );
  app.delete(
    "/api/admin/users/:id",
    noStore2,
    rateLimit,
    requireMutationProtection,
    asyncRoute3(async (req, res) => {
      const id = Number(req.params.id);
      if (!Number.isSafeInteger(id) || id <= 0) {
        sendError4(res, 400, "INVALID_INPUT");
        return;
      }
      const actor = await requirePermission(req, "users.delete");
      await disableLocalAdminAccount(actor.openId, id);
      res.set("Cache-Control", "no-store").status(204).end();
    })
  );
}

// server/_core/index.ts
async function startServer() {
  const app = express6();
  const server = createServer(app);
  const basePath = getServerBasePath();
  const firebasePasswordMode = isFirebasePasswordMode();
  const localAdminMode = isLocalAdminMode();
  app.use((req, _res, next) => {
    req.url = stripApplicationBasePath(req.url, basePath);
    next();
  });
  app.get("/api/health", async (_req, res) => {
    try {
      if (isDatabaseConfigured() && !await pingDatabase()) {
        res.status(503).json({ status: "not_ready", database: "unavailable" });
        return;
      }
      res.json({
        status: "ok",
        database: isDatabaseConfigured() ? "ready" : "not_configured"
      });
    } catch {
      res.status(503).json({ status: "not_ready", database: "unavailable" });
    }
  });
  if (process.env.MARKETMATE_EXTERNAL_STORAGE_PROXY === "1") {
    registerStorageProxy(app);
  }
  registerProductRoutes(app);
  registerShopRoutes(app);
  registerOrderRoutes(app);
  if (firebasePasswordMode) registerFirebaseAuthRoutes(app);
  if (localAdminMode) registerLocalAdminRoutes(app);
  app.use(express6.json({ limit: "50mb" }));
  app.use(express6.urlencoded({ limit: "50mb", extended: true }));
  app.get("/api/platform/config.js", (_req, res) => {
    res.set("Cache-Control", "no-store").type("application/javascript").send(publicPlatformScript());
  });
  if (!firebasePasswordMode && !localAdminMode) registerOAuthRoutes(app);
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext
    })
  );
  if (false) {
    const { setupVite } = await null;
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }
  const port = Number(process.env.PORT || "3000");
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error("Invalid PORT");
  server.on("error", (error) => {
    console.error("Server failed:", error.message);
    process.exit(1);
  });
  server.listen(
    port,
    "0.0.0.0",
    () => console.log(`Server listening on port ${port}`)
  );
}
startServer().catch((error) => {
  console.error(error);
  process.exit(1);
});
