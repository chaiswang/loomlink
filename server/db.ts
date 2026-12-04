import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/mysql2";
import { createPool, type Pool } from "mysql2";
import { InsertUser, users } from "../drizzle/schema";
import { ENV } from "./_core/env";

let _pool: Pool | null = null;
let _db: ReturnType<typeof drizzle> | null = null;

export function isDatabaseConfigured() {
  return Boolean(process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL);
}

const safeDatabaseErrorCodes = new Set([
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
  "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR",
]);

export function getDatabaseErrorCode(error: unknown) {
  let current = error;
  const seen = new Set<object>();
  let code: string | null = null;

  for (let depth = 0; depth < 6; depth++) {
    if (!current || typeof current !== "object" || seen.has(current)) break;
    seen.add(current);
    const { code: candidate, cause } = current as {
      code?: unknown;
      cause?: unknown;
    };
    if (typeof candidate === "string" && safeDatabaseErrorCodes.has(candidate)) {
      code = candidate;
    }
    current = cause;
  }

  return code ?? "UNKNOWN";
}

let lastLoggedDatabaseError: { code: string; at: number } | null = null;

function logDatabaseFailure(stage: string, error: unknown) {
  const code = getDatabaseErrorCode(error);
  const now = Date.now();
  if (
    lastLoggedDatabaseError?.code === code &&
    now - lastLoggedDatabaseError.at < 60_000
  ) {
    return;
  }
  lastLoggedDatabaseError = { code, at: now };
  console.warn(`[Database] ${stage} failed; code=${code}`);
}

// Lazily initialize so tooling can run without a configured database. MySQL
// closes idle connections after roughly 340 seconds, so keep this pool shorter.
export async function getDb() {
  if (_db) return _db;
  const connectionString =
    process.env.DATABASE_URL || process.env.DRIZZLE_DATABASE_URL;
  if (!connectionString) return null;

  try {
    _pool = createPool({
      uri: connectionString,
      connectionLimit: 10,
      maxIdle: 5,
      idleTimeout: 240_000,
      enableKeepAlive: true,
      waitForConnections: true,
      queueLimit: 0,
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

const transientReadErrorCodes = new Set([
  "ECONNRESET",
  "ECONNREFUSED",
  "ETIMEDOUT",
  "EPIPE",
  "PROTOCOL_CONNECTION_LOST",
  "ER_SERVER_SHUTDOWN",
]);

function isTransientConnectionError(error: unknown) {
  // Drizzle wraps mysql2 errors in DrizzleQueryError.cause. Check the
  // underlying driver code, with bounded traversal for cycles/deep wrappers.
  let current = error;
  const seen = new Set<object>();
  for (let depth = 0; depth < 6; depth++) {
    if (!current || typeof current !== "object" || seen.has(current))
      return false;
    seen.add(current);
    const { code, cause } = current as { code?: unknown; cause?: unknown };
    if (typeof code === "string" && transientReadErrorCodes.has(code))
      return true;
    current = cause;
  }
  return false;
}

/** Retry a read once when a pooled connection was lost while idle. */
export async function retryRead<T>(operation: () => Promise<T>): Promise<T> {
  try {
    return await operation();
  } catch (error) {
    if (!isTransientConnectionError(error)) throw error;
    return operation();
  }
}

export async function pingDatabase() {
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

export async function closeDb() {
  const pool = _pool;
  _db = null;
  _pool = null;
  if (pool) {
    await new Promise<void>((resolve, reject) => {
      pool.end(error => (error ? reject(error) : resolve()));
    });
  }
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) {
    throw new Error("User openId is required for upsert");
  }

  const db = await getDb();
  if (!db) {
    throw new Error("Database is not available");
  }

  const values: InsertUser = { openId: user.openId };
  const updateSet: Record<string, unknown> = {};
  const textFields = ["name", "email", "loginMethod"] as const;
  type TextField = (typeof textFields)[number];

  const assignNullable = (field: TextField) => {
    const value = user[field];
    if (value === undefined) return;
    const normalized = value ?? null;
    values[field] = normalized;
    updateSet[field] = normalized;
  };

  textFields.forEach(assignNullable);
  if (user.lastSignedIn !== undefined) {
    values.lastSignedIn = user.lastSignedIn;
    updateSet.lastSignedIn = user.lastSignedIn;
  }
  if (user.role !== undefined) {
    values.role = user.role;
    updateSet.role = user.role;
  } else if (user.openId === ENV.ownerOpenId) {
    // Bootstrap the configured owner as admin only when inserting. Do not
    // silently restore a later database-backed role change on every login.
    values.role = "admin";
  }

  if (!values.lastSignedIn) values.lastSignedIn = new Date();
  if (Object.keys(updateSet).length === 0) {
    updateSet.lastSignedIn = new Date();
  }

  await db
    .insert(users)
    .values(values)
    .onDuplicateKeyUpdate({ set: updateSet });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await retryRead(() =>
    db.select().from(users).where(eq(users.openId, openId)).limit(1)
  );
  return result.length > 0 ? result[0] : undefined;
}

// Restrict account promotion to this explicit, finite administrative command.
export async function promoteSyncedUserByEmail(email: string) {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_UNAVAILABLE");

  const matches = await retryRead(() =>
    db
      .select({ id: users.id, role: users.role })
      .from(users)
      .where(sql`LOWER(${users.email}) = ${email}`)
  );
  if (matches.length !== 1) {
    throw new Error(
      matches.length === 0 ? "USER_NOT_FOUND" : "EMAIL_NOT_UNIQUE"
    );
  }
  const match = matches[0];
  if (match.role !== "admin") {
    await db.update(users).set({ role: "admin" }).where(eq(users.id, match.id));
  }
  return { id: match.id, changed: match.role !== "admin" };
}
