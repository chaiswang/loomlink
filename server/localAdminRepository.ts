import {
  randomBytes,
  randomUUID,
  scrypt as scryptCallback,
  timingSafeEqual,
} from "node:crypto";
import { and, asc, eq, isNull, like, or } from "drizzle-orm";
import type {
  AdminPermission,
  LocalAdminIdentity,
} from "../shared/adminPermissions";
import {
  ADMIN_PERMISSIONS,
  SUPER_ADMIN_USERNAME,
  validPermissions,
} from "../shared/adminPermissions";
import {
  localAdminAccounts,
  localAdminSetup,
} from "../drizzle/localAdminSchema";
import { users } from "../drizzle/schema";
import { getDb, retryRead } from "./db";
import { isLocalAdminMode } from "./_core/localAdminAuth";

const SCRYPT_N = 32_768;
const SCRYPT_R = 8;
const SCRYPT_P = 3;
const SCRYPT_KEY_BYTES = 64;
const SCRYPT_MAXMEM = 128 * 1024 * 1024;
const LOGIN_FAILURE_LIMIT = 5;
const LOGIN_LOCK_MS = 15 * 60 * 1000;
const USERNAME_PATTERN = /^[a-z0-9_][a-z0-9_.-]{2,63}$/;
const USER_OPEN_ID_PREFIX = "local-admin:";

type Db = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type Transaction = Parameters<Parameters<Db["transaction"]>[0]>[0];
type AccountRow = typeof localAdminAccounts.$inferSelect;
type UserRow = typeof users.$inferSelect;
type JoinedRow = { account: AccountRow; user: UserRow };
type SafeAccountRow = Omit<AccountRow, "passwordHash">;
type SafeJoinedRow = { account: SafeAccountRow; user: UserRow };

export class LocalAdminError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string
  ) {
    super(code);
    this.name = "LocalAdminError";
  }
}

function unavailable(): LocalAdminError {
  return new LocalAdminError(503, "AUTHENTICATION_UNAVAILABLE");
}

function databaseError(error: unknown): never {
  if (error instanceof LocalAdminError) throw error;
  throw unavailable();
}

function normalizeUsername(value: unknown): string | null {
  if (typeof value !== "string") return null;
  if (!/^[A-Za-z0-9_.-]+$/.test(value)) return null;
  const normalized = value.toLowerCase();
  return USERNAME_PATTERN.test(normalized) ? normalized : null;
}

export { normalizeUsername };

export function isLocalAdminPasswordValid(value: unknown): value is string {
  return typeof value === "string" && value.length >= 12 && value.length <= 128;
}

export function validateLocalAdminName(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const name = value.trim();
  return name.length >= 1 && name.length <= 120 ? name : null;
}

function passwordHashParts(encoded: string) {
  const match =
    /^scrypt\$N=32768,r=8,p=3\$([A-Za-z0-9_-]{22})\$([A-Za-z0-9_-]{86})$/.exec(
      encoded
    );
  if (!match) return null;
  const salt = Buffer.from(match[1]!, "base64url");
  const key = Buffer.from(match[2]!, "base64url");
  if (salt.length !== 16 || key.length !== SCRYPT_KEY_BYTES) return null;
  return { salt, key };
}

export async function hashLocalAdminPassword(
  password: string
): Promise<string> {
  const salt = randomBytes(16);
  const key = await deriveKey(password, salt);
  return `scrypt$N=32768,r=8,p=3$${salt.toString("base64url")}$${key.toString("base64url")}`;
}

export async function verifyLocalAdminPassword(
  password: string,
  encoded: string
): Promise<boolean> {
  const parts = passwordHashParts(encoded);
  if (!parts) return false;
  const actual = await deriveKey(password, parts.salt, parts.key.length);
  return (
    actual.length === parts.key.length && timingSafeEqual(actual, parts.key)
  );
}

function deriveKey(password: string, salt: Buffer, length = SCRYPT_KEY_BYTES) {
  return new Promise<Buffer>((resolve, reject) => {
    scryptCallback(
      password,
      salt,
      length,
      { N: SCRYPT_N, r: SCRYPT_R, p: SCRYPT_P, maxmem: SCRYPT_MAXMEM },
      (error, derived) => (error ? reject(error) : resolve(derived as Buffer))
    );
  });
}

const DUMMY_PASSWORD_HASH =
  "scrypt$N=32768,r=8,p=3$bWt0bWF0ZS1kdW1teS12MQ$IgVaBVDtPSq8EaJXfkUaMQM4UQXxXyGBKPHkftiAddCPtejKsO0-RGx60t4sFM06v9dlRM8MEYnvni6JbSK0Dg";

async function database() {
  const db = await getDb();
  if (!db) throw unavailable();
  return db;
}

/** All local-account mutations and permission checks take this first. */
async function lockSetupSentinel(tx: Transaction) {
  const [sentinel] = await tx
    .select()
    .from(localAdminSetup)
    .where(eq(localAdminSetup.id, 1))
    .limit(1)
    .for("update");
  if (!sentinel) throw unavailable();
  return sentinel;
}

async function findJoinedByOpenId(
  tx: Pick<Transaction, "select">,
  openId: string,
  lock = false
): Promise<JoinedRow | undefined> {
  let query = tx
    .select({ account: localAdminAccounts, user: users })
    .from(localAdminAccounts)
    .innerJoin(users, eq(users.id, localAdminAccounts.userId))
    .where(eq(users.openId, openId))
    .limit(1);
  if (lock) query = query.for("update") as typeof query;
  const rows = await query;
  return rows[0] as JoinedRow | undefined;
}

async function findJoinedByUsername(
  tx: Pick<Transaction, "select">,
  username: string,
  lock = false
): Promise<JoinedRow | undefined> {
  let query = tx
    .select({ account: localAdminAccounts, user: users })
    .from(localAdminAccounts)
    .innerJoin(users, eq(users.id, localAdminAccounts.userId))
    .where(eq(localAdminAccounts.username, username))
    .limit(1);
  if (lock) query = query.for("update") as typeof query;
  const rows = await query;
  return rows[0] as JoinedRow | undefined;
}

function normalizedPermissions(value: unknown): AdminPermission[] {
  if (!validPermissions(value)) throw unavailable();
  return [...value];
}

function toLocalIdentity(account: AccountRow): LocalAdminIdentity {
  return {
    username: account.username,
    isSuperAdmin: account.isSuperAdmin,
    permissions: normalizedPermissions(account.permissions),
    mustChangePassword: account.mustChangePassword,
  };
}

function withoutPasswordHash(row: JoinedRow): SafeJoinedRow {
  const { passwordHash: _passwordHash, ...account } = row.account;
  return { account, user: row.user };
}

function hasPermission(account: AccountRow, permission: AdminPermission) {
  if (account.mustChangePassword) return false;
  return (
    account.isSuperAdmin ||
    normalizedPermissions(account.permissions).includes(permission)
  );
}

function nextSessionVersion(version: number) {
  if (!Number.isSafeInteger(version) || version < 0 || version >= 0xffff_fffe)
    throw unavailable();
  return version + 1;
}

function openIdForNewUser() {
  return `${USER_OPEN_ID_PREFIX}${randomUUID()}`;
}

function duplicateEntry(error: unknown) {
  let current = error;
  for (
    let depth = 0;
    depth < 5 && current && typeof current === "object";
    depth++
  ) {
    const detail = current as { code?: unknown; cause?: unknown };
    if (detail.code === "ER_DUP_ENTRY") return true;
    current = detail.cause;
  }
  return false;
}

async function insertLocalAccount(
  tx: Transaction,
  input: {
    username: string;
    name: string;
    passwordHash: string;
    permissions: AdminPermission[];
    isSuperAdmin: boolean;
    mustChangePassword: boolean;
  }
) {
  const now = new Date();
  const openId = openIdForNewUser();
  await tx.insert(users).values({
    openId,
    name: input.name,
    email: null,
    loginMethod: "local-password",
    role: input.isSuperAdmin ? "admin" : "staff",
    createdAt: now,
    updatedAt: now,
    lastSignedIn: now,
  });
  const [createdUser] = await tx
    .select({ id: users.id })
    .from(users)
    .where(eq(users.openId, openId))
    .limit(1);
  if (!createdUser) throw unavailable();
  const [duplicate] = await tx
    .select({ userId: localAdminAccounts.userId })
    .from(localAdminAccounts)
    .where(eq(localAdminAccounts.username, input.username))
    .limit(1);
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
    updatedAt: now,
  });
  const joined = await findJoinedByOpenId(tx, openId);
  if (!joined) throw unavailable();
  return joined;
}

export async function getLocalAdminSetupStatus() {
  try {
    const db = await database();
    const [sentinel] = await retryRead(() =>
      db
        .select()
        .from(localAdminSetup)
        .where(eq(localAdminSetup.id, 1))
        .limit(1)
    );
    if (!sentinel) throw unavailable();
    const [superAccount] = await retryRead(() =>
      db
        .select({ userId: localAdminAccounts.userId })
        .from(localAdminAccounts)
        .where(eq(localAdminAccounts.isSuperAdmin, true))
        .limit(1)
    );
    return {
      setupRequired: !sentinel.consumed && !superAccount,
      username: SUPER_ADMIN_USERNAME,
    };
  } catch (error) {
    return databaseError(error);
  }
}

export async function createInitialLocalAdmin(
  usernameInput: unknown,
  password: string
) {
  const username = normalizeUsername(usernameInput);
  if (username !== SUPER_ADMIN_USERNAME || !isLocalAdminPasswordValid(password))
    throw new LocalAdminError(400, "INVALID_INPUT");
  const passwordHash = await hashLocalAdminPassword(password);
  try {
    const db = await database();
    return await db.transaction(async tx => {
      const sentinel = await lockSetupSentinel(tx);
      const [existingSuper] = await tx
        .select({ userId: localAdminAccounts.userId })
        .from(localAdminAccounts)
        .where(eq(localAdminAccounts.isSuperAdmin, true))
        .limit(1)
        .for("update");
      if (sentinel.consumed || existingSuper)
        throw new LocalAdminError(409, "SETUP_CLOSED");
      const joined = await insertLocalAccount(tx, {
        username,
        name: username,
        passwordHash,
        permissions: [],
        isSuperAdmin: true,
        mustChangePassword: false,
      });
      await tx
        .update(localAdminSetup)
        .set({ consumed: true, consumedAt: new Date(), updatedAt: new Date() })
        .where(eq(localAdminSetup.id, 1));
      return withoutPasswordHash(joined);
    });
  } catch (error) {
    if (error instanceof LocalAdminError) throw error;
    if (duplicateEntry(error)) throw new LocalAdminError(409, "SETUP_CLOSED");
    return databaseError(error);
  }
}

export async function authenticateLocalAdmin(
  usernameInput: unknown,
  password: string
): Promise<SafeJoinedRow | null> {
  const username = normalizeUsername(usernameInput);
  const safeUsername = username ?? "";
  try {
    const db = await database();
    return await db.transaction(async tx => {
      await lockSetupSentinel(tx);
      const row = username
        ? await findJoinedByUsername(tx, safeUsername, true)
        : undefined;
      if (!row) {
        await verifyLocalAdminPassword(password, DUMMY_PASSWORD_HASH);
        return null;
      }
      const passwordMatches = await verifyLocalAdminPassword(
        password,
        row.account.passwordHash
      );
      const now = new Date();
      const locked =
        row.account.lockedUntil !== null &&
        row.account.lockedUntil.getTime() > now.getTime();
      if (!passwordMatches || locked || row.account.disabledAt) {
        if (!locked && !row.account.disabledAt) {
          const failedAttempts = Math.min(
            row.account.failedAttempts + 1,
            LOGIN_FAILURE_LIMIT
          );
          await tx
            .update(localAdminAccounts)
            .set({
              failedAttempts,
              lockedUntil:
                failedAttempts >= LOGIN_FAILURE_LIMIT
                  ? new Date(now.getTime() + LOGIN_LOCK_MS)
                  : null,
              updatedAt: now,
            })
            .where(eq(localAdminAccounts.userId, row.account.userId));
        }
        return null;
      }
      await tx
        .update(localAdminAccounts)
        .set({ failedAttempts: 0, lockedUntil: null, updatedAt: now })
        .where(eq(localAdminAccounts.userId, row.account.userId));
      await tx
        .update(users)
        .set({ lastSignedIn: now })
        .where(eq(users.id, row.user.id));
      return withoutPasswordHash({
        account: {
          ...row.account,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        },
        user: { ...row.user, lastSignedIn: now },
      });
    });
  } catch (error) {
    return databaseError(error);
  }
}

/** Live database lookup performed for every signed local-admin request. */
export async function getActiveLocalAdminByOpenId(openId: string) {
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

async function activeActorInTransaction(tx: Transaction, actorOpenId: string) {
  const row = await findJoinedByOpenId(tx, actorOpenId, true);
  if (!row || row.account.disabledAt)
    throw new LocalAdminError(403, "PERMISSION_DENIED");
  return row;
}

/** Call before taking user/order/product locks to keep lock ordering stable. */
export async function assertLocalPermissionInTransaction(
  tx: Transaction,
  actorOpenId: string,
  permission: AdminPermission
): Promise<void> {
  if (!isLocalAdminMode()) return;
  await lockSetupSentinel(tx);
  const actor = await activeActorInTransaction(tx, actorOpenId);
  if (actor.account.mustChangePassword)
    throw new LocalAdminError(403, "PASSWORD_CHANGE_REQUIRED");
  if (!hasPermission(actor.account, permission))
    throw new LocalAdminError(403, "PERMISSION_DENIED");
}

async function requirePermissionInTransaction(
  tx: Transaction,
  actorOpenId: string,
  permission: AdminPermission
) {
  const actor = await activeActorInTransaction(tx, actorOpenId);
  if (actor.account.mustChangePassword)
    throw new LocalAdminError(403, "PASSWORD_CHANGE_REQUIRED");
  if (!hasPermission(actor.account, permission))
    throw new LocalAdminError(403, "PERMISSION_DENIED");
  return actor;
}

function containsUserManagementPermission(permissions: AdminPermission[]) {
  return permissions.some(permission => permission.startsWith("users."));
}

export function canLocalAdminGrantPermissions(
  actor: Pick<AccountRow, "isSuperAdmin" | "permissions">,
  requested: AdminPermission[],
  isSuperAdmin: boolean
) {
  if (actor.isSuperAdmin) return true;
  const own = normalizedPermissions(actor.permissions);
  return (
    !isSuperAdmin &&
    !containsUserManagementPermission(requested) &&
    requested.every(permission => own.includes(permission))
  );
}

export function canNonSuperEditLocalAdminTarget(
  actor: Pick<AccountRow, "permissions">,
  target: Pick<AccountRow, "isSuperAdmin" | "permissions">
) {
  const actorPermissions = normalizedPermissions(actor.permissions);
  const targetPermissions = normalizedPermissions(target.permissions);
  return (
    !target.isSuperAdmin &&
    !containsUserManagementPermission(targetPermissions) &&
    targetPermissions.every(permission => actorPermissions.includes(permission))
  );
}

export type CreateLocalAdminAccountInput = {
  username: unknown;
  name: unknown;
  password: unknown;
  permissions: unknown;
  isSuperAdmin: unknown;
};

export async function createLocalAdminAccount(
  actorOpenId: string,
  input: CreateLocalAdminAccountInput
) {
  const username = normalizeUsername(input.username);
  const name = validateLocalAdminName(input.name);
  if (
    !username ||
    !name ||
    !isLocalAdminPasswordValid(input.password) ||
    !validPermissions(input.permissions) ||
    (input.isSuperAdmin !== undefined &&
      typeof input.isSuperAdmin !== "boolean")
  )
    throw new LocalAdminError(400, "INVALID_INPUT");
  const passwordHash = await hashLocalAdminPassword(input.password);
  const requestedSuper = input.isSuperAdmin === true;
  try {
    const db = await database();
    return await db.transaction(async tx => {
      await lockSetupSentinel(tx);
      const actor = await requirePermissionInTransaction(
        tx,
        actorOpenId,
        "users.create"
      );
      const requested = [...(input.permissions as AdminPermission[])];
      if (
        !canLocalAdminGrantPermissions(actor.account, requested, requestedSuper)
      )
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      return withoutPasswordHash(
        await insertLocalAccount(tx, {
          username,
          name,
          passwordHash,
          permissions: requested,
          isSuperAdmin: requestedSuper,
          mustChangePassword: true,
        })
      );
    });
  } catch (error) {
    if (error instanceof LocalAdminError) throw error;
    if (duplicateEntry(error)) throw new LocalAdminError(409, "USERNAME_TAKEN");
    return databaseError(error);
  }
}

export type PatchLocalAdminAccountInput = {
  name?: unknown;
  permissions?: unknown;
  isSuperAdmin?: unknown;
  password?: unknown;
};

export async function patchLocalAdminAccount(
  actorOpenId: string,
  targetUserId: number,
  input: PatchLocalAdminAccountInput
) {
  const keys = Object.keys(input);
  if (
    !keys.length ||
    keys.some(
      key => !["name", "permissions", "isSuperAdmin", "password"].includes(key)
    )
  )
    throw new LocalAdminError(400, "INVALID_INPUT");
  const name =
    input.name === undefined ? undefined : validateLocalAdminName(input.name);
  if (input.name !== undefined && !name)
    throw new LocalAdminError(400, "INVALID_INPUT");
  if (input.permissions !== undefined && !validPermissions(input.permissions))
    throw new LocalAdminError(400, "INVALID_INPUT");
  if (
    input.isSuperAdmin !== undefined &&
    typeof input.isSuperAdmin !== "boolean"
  )
    throw new LocalAdminError(400, "INVALID_INPUT");
  if (
    input.password !== undefined &&
    !isLocalAdminPasswordValid(input.password)
  )
    throw new LocalAdminError(400, "INVALID_INPUT");
  const requestedPermissions =
    input.permissions === undefined
      ? undefined
      : [...(input.permissions as AdminPermission[])];
  const requestedSuper = input.isSuperAdmin as boolean | undefined;
  const passwordHash =
    typeof input.password === "string"
      ? await hashLocalAdminPassword(input.password)
      : undefined;

  try {
    const db = await database();
    return await db.transaction(async tx => {
      await lockSetupSentinel(tx);
      const actor = await requirePermissionInTransaction(
        tx,
        actorOpenId,
        "users.edit"
      );
      const [target] = await tx
        .select({ account: localAdminAccounts, user: users })
        .from(localAdminAccounts)
        .innerJoin(users, eq(users.id, localAdminAccounts.userId))
        .where(eq(localAdminAccounts.userId, targetUserId))
        .limit(1)
        .for("update");
      if (!target) throw new LocalAdminError(404, "INVALID_INPUT");
      if (target.account.disabledAt)
        throw new LocalAdminError(409, "PERMISSION_DENIED");
      if (!actor.account.isSuperAdmin) {
        if (
          !canNonSuperEditLocalAdminTarget(actor.account, target.account) ||
          input.permissions !== undefined ||
          input.isSuperAdmin !== undefined
        )
          throw new LocalAdminError(403, "PERMISSION_DENIED");
      }
      if (requestedPermissions !== undefined && !actor.account.isSuperAdmin)
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      if (requestedSuper === true && !actor.account.isSuperAdmin)
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      const nextIsSuper = requestedSuper ?? target.account.isSuperAdmin;
      if (target.account.isSuperAdmin && !nextIsSuper) {
        const supers = await tx
          .select({ userId: localAdminAccounts.userId })
          .from(localAdminAccounts)
          .where(
            and(
              eq(localAdminAccounts.isSuperAdmin, true),
              isNull(localAdminAccounts.disabledAt)
            )
          )
          .for("update");
        if (supers.length <= 1)
          throw new LocalAdminError(409, "LAST_SUPER_ADMIN");
      }
      const patch: Partial<AccountRow> = { updatedAt: new Date() };
      if (requestedPermissions !== undefined)
        patch.permissions = requestedPermissions;
      if (requestedSuper !== undefined) patch.isSuperAdmin = requestedSuper;
      if (requestedPermissions !== undefined || requestedSuper !== undefined) {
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
      await tx
        .update(localAdminAccounts)
        .set(patch)
        .where(eq(localAdminAccounts.userId, targetUserId));
      if (name !== undefined || requestedSuper !== undefined) {
        await tx
          .update(users)
          .set({
            ...(name !== undefined ? { name } : {}),
            ...(requestedSuper !== undefined
              ? { role: requestedSuper ? "admin" : "staff" }
              : {}),
            updatedAt: new Date(),
          })
          .where(eq(users.id, targetUserId));
      }
      const updated = await findJoinedByOpenId(tx, target.user.openId);
      if (!updated) throw unavailable();
      // Used only for target account API projections; never return passwordHash.
      return withoutPasswordHash(updated);
    });
  } catch (error) {
    return databaseError(error);
  }
}

export async function disableLocalAdminAccount(
  actorOpenId: string,
  targetUserId: number
) {
  try {
    const db = await database();
    await db.transaction(async tx => {
      await lockSetupSentinel(tx);
      const actor = await requirePermissionInTransaction(
        tx,
        actorOpenId,
        "users.delete"
      );
      const [target] = await tx
        .select({ account: localAdminAccounts, user: users })
        .from(localAdminAccounts)
        .innerJoin(users, eq(users.id, localAdminAccounts.userId))
        .where(eq(localAdminAccounts.userId, targetUserId))
        .limit(1)
        .for("update");
      if (!target) throw new LocalAdminError(404, "INVALID_INPUT");
      if (target.user.openId === actorOpenId)
        throw new LocalAdminError(403, "SELF_DELETE_FORBIDDEN");
      if (target.account.disabledAt) return;
      if (
        !actor.account.isSuperAdmin &&
        !canNonSuperEditLocalAdminTarget(actor.account, target.account)
      )
        throw new LocalAdminError(403, "PERMISSION_DENIED");
      if (target.account.isSuperAdmin) {
        if (!actor.account.isSuperAdmin)
          throw new LocalAdminError(403, "PERMISSION_DENIED");
        const supers = await tx
          .select({ userId: localAdminAccounts.userId })
          .from(localAdminAccounts)
          .where(
            and(
              eq(localAdminAccounts.isSuperAdmin, true),
              isNull(localAdminAccounts.disabledAt)
            )
          )
          .for("update");
        if (supers.length <= 1)
          throw new LocalAdminError(409, "LAST_SUPER_ADMIN");
      }
      const now = new Date();
      await tx
        .update(localAdminAccounts)
        .set({
          disabledAt: now,
          sessionVersion: nextSessionVersion(target.account.sessionVersion),
          updatedAt: now,
        })
        .where(eq(localAdminAccounts.userId, targetUserId));
      await tx
        .update(users)
        .set({ role: "user", updatedAt: now })
        .where(eq(users.id, targetUserId));
    });
  } catch (error) {
    return databaseError(error);
  }
}

export async function listLocalAdminAccounts(searchInput = "") {
  const search = searchInput.trim();
  try {
    const db = await database();
    const where = search
      ? or(
          like(
            localAdminAccounts.username,
            `%${search.replace(/[\\%_]/g, "\\$&")}%`
          ),
          like(users.name, `%${search.replace(/[\\%_]/g, "\\$&")}%`)
        )
      : undefined;
    const rows = await retryRead(() =>
      db
        .select({ account: localAdminAccounts, user: users })
        .from(localAdminAccounts)
        .innerJoin(users, eq(users.id, localAdminAccounts.userId))
        .where(where)
        .orderBy(asc(localAdminAccounts.username))
        .limit(500)
    );
    return rows.map(({ account, user }) => ({
      id: user.id,
      username: account.username,
      name: user.name ?? "",
      isSuperAdmin: account.isSuperAdmin,
      permissions: normalizedPermissions(account.permissions),
      mustChangePassword: account.mustChangePassword,
      disabled: Boolean(account.disabledAt),
      lastSignedIn:
        user.lastSignedIn instanceof Date
          ? user.lastSignedIn.toISOString()
          : new Date(user.lastSignedIn).toISOString(),
    }));
  } catch (error) {
    return databaseError(error);
  }
}

export async function changeLocalAdminPassword(
  actorOpenId: string,
  currentPassword: string,
  newPassword: string
) {
  if (
    !isLocalAdminPasswordValid(currentPassword) ||
    !isLocalAdminPasswordValid(newPassword)
  )
    throw new LocalAdminError(400, "INVALID_INPUT");
  const newHash = await hashLocalAdminPassword(newPassword);
  try {
    const db = await database();
    return await db.transaction(async tx => {
      await lockSetupSentinel(tx);
      const actor = await activeActorInTransaction(tx, actorOpenId);
      if (
        !(await verifyLocalAdminPassword(
          currentPassword,
          actor.account.passwordHash
        ))
      )
        throw new LocalAdminError(401, "INVALID_CREDENTIALS");
      if (
        await verifyLocalAdminPassword(newPassword, actor.account.passwordHash)
      )
        throw new LocalAdminError(400, "INVALID_INPUT");
      const now = new Date();
      const sessionVersion = nextSessionVersion(actor.account.sessionVersion);
      await tx
        .update(localAdminAccounts)
        .set({
          passwordHash: newHash,
          mustChangePassword: false,
          sessionVersion,
          failedAttempts: 0,
          lockedUntil: null,
          updatedAt: now,
        })
        .where(eq(localAdminAccounts.userId, actor.account.userId));
      return {
        openId: actor.user.openId,
        userId: actor.user.id,
        sessionVersion,
        user: actor.user,
        localAdmin: {
          username: actor.account.username,
          isSuperAdmin: actor.account.isSuperAdmin,
          permissions: normalizedPermissions(actor.account.permissions),
          mustChangePassword: false,
        } satisfies LocalAdminIdentity,
      };
    });
  } catch (error) {
    return databaseError(error);
  }
}

export async function revokeLocalAdminSession(
  openId: string,
  expectedVersion: number
) {
  try {
    const db = await database();
    await db.transaction(async tx => {
      await lockSetupSentinel(tx);
      const row = await findJoinedByOpenId(tx, openId, true);
      if (
        !row ||
        row.account.disabledAt ||
        row.account.sessionVersion !== expectedVersion
      )
        return;
      await tx
        .update(localAdminAccounts)
        .set({
          sessionVersion: nextSessionVersion(row.account.sessionVersion),
          updatedAt: new Date(),
        })
        .where(eq(localAdminAccounts.userId, row.account.userId));
    });
  } catch (error) {
    return databaseError(error);
  }
}

export function localAdminPermissions() {
  return [...ADMIN_PERMISSIONS];
}
