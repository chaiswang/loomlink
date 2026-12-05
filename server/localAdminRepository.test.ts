import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  localAdminAccounts,
  localAdminSetup,
} from "../drizzle/localAdminSchema";
import { users } from "../drizzle/schema";

const databaseMocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  isLocalAdminMode: vi.fn(() => true),
}));
vi.mock("./db", () => ({
  getDb: databaseMocks.getDb,
  retryRead: async (operation: () => Promise<unknown>) => operation(),
}));
vi.mock("./_core/localAdminAuth", () => ({
  isLocalAdminMode: databaseMocks.isLocalAdminMode,
}));

import {
  LocalAdminError,
  canLocalAdminGrantPermissions,
  canNonSuperEditLocalAdminTarget,
  assertLocalPermissionInTransaction,
  createInitialLocalAdmin,
  hashLocalAdminPassword,
  isLocalAdminPasswordValid,
  normalizeUsername,
  verifyLocalAdminPassword,
} from "./localAdminRepository";
import { SUPER_ADMIN_USERNAME } from "../shared/adminPermissions";

type SetupDbState = {
  sentinelConsumed: boolean;
  sentinelPresent: boolean;
  superExists: boolean;
  lockEvents: string[];
  writes: Array<{ table: unknown; values: Record<string, unknown> }>;
  accountValues?: Record<string, unknown>;
  userValues?: Record<string, unknown>;
};

function makeSetupDb(state: SetupDbState) {
  const tx: Record<string, any> = {};
  tx.select = (selection?: Record<string, unknown>) => {
    let table: unknown;
    let joined = false;
    let locked = false;
    const query: any = {
      from(value: unknown) {
        table = value;
        return query;
      },
      innerJoin() {
        joined = true;
        return query;
      },
      where() {
        return query;
      },
      limit() {
        return query;
      },
      orderBy() {
        return query;
      },
      for(mode: string) {
        locked = mode === "update";
        if (table === localAdminSetup && locked)
          state.lockEvents.push("setup-for-update");
        if (table === localAdminAccounts && locked)
          state.lockEvents.push("accounts-for-update");
        return query;
      },
      then(
        resolve: (value: unknown) => unknown,
        reject: (error: unknown) => unknown
      ) {
        let result: unknown[] = [];
        if (table === localAdminSetup && state.sentinelPresent) {
          result = [
            { id: 1, consumed: state.sentinelConsumed, consumedAt: null },
          ];
        } else if (
          table === localAdminAccounts &&
          selection &&
          "userId" in selection
        ) {
          result = locked && state.superExists ? [{ userId: 7 }] : [];
        } else if (table === users && selection && "id" in selection) {
          result = [{ id: 42 }];
        } else if (
          table === localAdminAccounts &&
          joined &&
          selection &&
          "account" in selection
        ) {
          const now = new Date();
          const user = {
            id: 42,
            openId: state.userValues?.openId,
            name: state.userValues?.name,
            email: null,
            loginMethod: "local-password",
            role: "admin",
            createdAt: now,
            updatedAt: now,
            lastSignedIn: now,
          };
          const account = {
            ...state.accountValues,
            userId: 42,
            isSuperAdmin: true,
            permissions: [],
            mustChangePassword: state.accountValues?.mustChangePassword,
            sessionVersion: 0,
            disabledAt: null,
            failedAttempts: 0,
            lockedUntil: null,
            createdAt: now,
            updatedAt: now,
          };
          result = [{ account, user }];
        }
        return Promise.resolve(result).then(resolve, reject);
      },
    };
    return query;
  };
  tx.insert = (table: unknown) => ({
    values: async (values: Record<string, unknown>) => {
      state.writes.push({ table, values });
      if (table === users) state.userValues = values;
      if (table === localAdminAccounts) state.accountValues = values;
    },
  });
  tx.update = (table: unknown) => ({
    set: (values: Record<string, unknown>) => ({
      where: async () => {
        state.writes.push({ table, values });
        if (table === localAdminSetup && values.consumed === true) {
          state.sentinelConsumed = true;
        }
      },
    }),
  });
  const db = {
    transaction: async (
      operation: (transaction: typeof tx) => Promise<unknown>
    ) => operation(tx),
  };
  return db;
}

const savedEnvironment = new Map<string, string | undefined>();
beforeEach(() => {
  for (const key of ["MARKETMATE_AUTH_PROVIDER", "MARKETMATE_BASE_PATH"]) {
    savedEnvironment.set(key, process.env[key]);
  }
  process.env.MARKETMATE_AUTH_PROVIDER = "username-password";
  process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";
  databaseMocks.isLocalAdminMode.mockReturnValue(true);
});
afterEach(() => {
  for (const [key, value] of savedEnvironment) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  savedEnvironment.clear();
  vi.clearAllMocks();
});

describe("local administrator credential validation", () => {
  it("accepts only normalized lowercase ASCII usernames and 12–128 character passwords", () => {
    expect(normalizeUsername("Operator_1")).toBe("operator_1");
    expect(normalizeUsername("éclair_1")).toBeNull();
    expect(normalizeUsername("Kelvin_1")).toBeNull();
    expect(normalizeUsername("ab")).toBeNull();
    expect(normalizeUsername("A".repeat(65))).toBeNull();
    expect(isLocalAdminPasswordValid("short")).toBe(false);
    expect(isLocalAdminPasswordValid("x".repeat(12))).toBe(true);
    expect(isLocalAdminPasswordValid("x".repeat(128))).toBe(true);
    expect(isLocalAdminPasswordValid("x".repeat(129))).toBe(false);
  });

  it("stores salted scrypt hashes and verifies only the matching password", async () => {
    const password = "a-long-test-password-123";
    const first = await hashLocalAdminPassword(password);
    const second = await hashLocalAdminPassword(password);
    expect(first).toMatch(/^scrypt\$N=32768,r=8,p=3\$/);
    expect(first).not.toBe(second);
    expect(first).not.toContain(password);
    await expect(verifyLocalAdminPassword(password, first)).resolves.toBe(true);
    await expect(
      verifyLocalAdminPassword("incorrect-password", first)
    ).resolves.toBe(false);
  });
});

describe("local account privilege-grant policy", () => {
  const actor = {
    isSuperAdmin: false,
    permissions: ["products.view", "products.create"] as (
      | "products.view"
      | "products.create"
    )[],
  };

  it("limits non-super creators to a subset of their own non-user permissions", () => {
    expect(canLocalAdminGrantPermissions(actor, ["products.view"], false)).toBe(
      true
    );
    expect(
      canLocalAdminGrantPermissions(
        actor,
        ["products.view", "products.create"],
        false
      )
    ).toBe(true);
    expect(
      canLocalAdminGrantPermissions(actor, ["products.delete"], false)
    ).toBe(false);
    expect(canLocalAdminGrantPermissions(actor, ["users.view"], false)).toBe(
      false
    );
    expect(canLocalAdminGrantPermissions(actor, ["users.create"], false)).toBe(
      false
    );
    expect(canLocalAdminGrantPermissions(actor, ["products.view"], true)).toBe(
      false
    );
  });

  it("allows only a super administrator to assign arbitrary grants or super status", () => {
    expect(
      canLocalAdminGrantPermissions(
        { isSuperAdmin: true, permissions: [] },
        ["users.delete"],
        true
      )
    ).toBe(true);
  });

  it("restricts non-super edits to non-super targets without users.* grants and within actor permissions", () => {
    const editor = {
      permissions: ["users.view", "users.edit", "orders.view"] as (
        | "users.view"
        | "users.edit"
        | "orders.view"
      )[],
    };
    expect(
      canNonSuperEditLocalAdminTarget(editor, {
        isSuperAdmin: false,
        permissions: ["orders.view"],
      })
    ).toBe(true);
    expect(
      canNonSuperEditLocalAdminTarget(editor, {
        isSuperAdmin: true,
        permissions: ["orders.view"],
      })
    ).toBe(false);
    expect(
      canNonSuperEditLocalAdminTarget(editor, {
        isSuperAdmin: false,
        permissions: ["users.view", "users.edit"],
      })
    ).toBe(false);
    expect(
      canNonSuperEditLocalAdminTarget(editor, {
        isSuperAdmin: false,
        permissions: ["orders.view", "orders.manage"],
      })
    ).toBe(false);
  });

  it("does not inspect the transaction or reject legacy identities when local mode is off", async () => {
    databaseMocks.isLocalAdminMode.mockReturnValue(false);
    await expect(
      assertLocalPermissionInTransaction(
        {} as never,
        "legacy-manus-user",
        "users.delete"
      )
    ).resolves.toBeUndefined();
  });
});

describe("one-time local administrator setup", () => {
  it("locks the migration-created singleton and consumes it in the same transaction as the first super account", async () => {
    const state: SetupDbState = {
      sentinelConsumed: false,
      sentinelPresent: true,
      superExists: false,
      lockEvents: [],
      writes: [],
    };
    databaseMocks.getDb.mockResolvedValue(makeSetupDb(state));
    const created = await createInitialLocalAdmin(
      SUPER_ADMIN_USERNAME,
      "a-long-test-password-123"
    );
    expect(created.user.openId).toMatch(/^local-admin:/);
    expect(created.account.isSuperAdmin).toBe(true);
    expect(created.account.mustChangePassword).toBe(false);
    expect(created.account).not.toHaveProperty("passwordHash");
    expect(state.lockEvents.slice(0, 2)).toEqual([
      "setup-for-update",
      "accounts-for-update",
    ]);
    expect(
      state.writes.some(
        write => write.table === users && write.values.role === "admin"
      )
    ).toBe(true);
    expect(
      state.writes.some(
        write =>
          write.table === localAdminAccounts &&
          write.values.isSuperAdmin === true
      )
    ).toBe(true);
    expect(
      state.writes.some(
        write =>
          write.table === localAdminSetup && write.values.consumed === true
      )
    ).toBe(true);
    expect(state.sentinelConsumed).toBe(true);
  });

  it("refuses setup after the migration sentinel is consumed and never creates a second account", async () => {
    const state: SetupDbState = {
      sentinelConsumed: true,
      sentinelPresent: true,
      superExists: false,
      lockEvents: [],
      writes: [],
    };
    databaseMocks.getDb.mockResolvedValue(makeSetupDb(state));
    await expect(
      createInitialLocalAdmin(SUPER_ADMIN_USERNAME, "a-long-test-password-123")
    ).rejects.toMatchObject({ status: 409, code: "SETUP_CLOSED" });
    expect(state.lockEvents[0]).toBe("setup-for-update");
    expect(
      state.writes.filter(
        write => write.table === users || write.table === localAdminAccounts
      )
    ).toHaveLength(0);
  });

  it("refuses setup if any super account exists even when the sentinel is unconsumed", async () => {
    const state: SetupDbState = {
      sentinelConsumed: false,
      sentinelPresent: true,
      superExists: true,
      lockEvents: [],
      writes: [],
    };
    databaseMocks.getDb.mockResolvedValue(makeSetupDb(state));
    await expect(
      createInitialLocalAdmin(SUPER_ADMIN_USERNAME, "a-long-test-password-123")
    ).rejects.toMatchObject({ status: 409, code: "SETUP_CLOSED" });
    expect(state.lockEvents).toEqual([
      "setup-for-update",
      "accounts-for-update",
    ]);
    expect(state.writes).toHaveLength(0);
  });

  it("fails unavailable when the migration-created sentinel is missing instead of auto-initializing it", async () => {
    const state: SetupDbState = {
      sentinelConsumed: false,
      sentinelPresent: false,
      superExists: false,
      lockEvents: [],
      writes: [],
    };
    databaseMocks.getDb.mockResolvedValue(makeSetupDb(state));
    await expect(
      createInitialLocalAdmin(SUPER_ADMIN_USERNAME, "a-long-test-password-123")
    ).rejects.toBeInstanceOf(LocalAdminError);
    expect(state.writes).toHaveLength(0);
  });
});
