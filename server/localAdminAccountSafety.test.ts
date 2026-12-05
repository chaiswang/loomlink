import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import {
  localAdminAccounts,
  localAdminSetup,
} from "../drizzle/localAdminSchema";
import { users } from "../drizzle/schema";

const mocks = vi.hoisted(() => ({
  getDb: vi.fn(),
  isLocalAdminMode: vi.fn(() => true),
}));
vi.mock("./db", () => ({
  getDb: mocks.getDb,
  retryRead: async (operation: () => Promise<unknown>) => operation(),
}));
vi.mock("./_core/localAdminAuth", () => ({
  isLocalAdminMode: mocks.isLocalAdminMode,
}));

import {
  authenticateLocalAdmin,
  createLocalAdminAccount,
  disableLocalAdminAccount,
  hashLocalAdminPassword,
  patchLocalAdminAccount,
} from "./localAdminRepository";

type UserRow = Record<string, any> & { id: number; openId: string };
type AccountRow = Record<string, any> & { userId: number; username: string };
type State = {
  sentinel: Record<string, any>;
  users: UserRow[];
  accounts: AccountRow[];
  writes: Array<{ table: unknown; values: Record<string, unknown> }>;
  nextId: number;
};
type Seed = {
  username: string;
  openId?: string;
  name?: string;
  isSuperAdmin?: boolean;
  permissions?: string[];
  mustChangePassword?: boolean;
  disabledAt?: Date | null;
  failedAttempts?: number;
  lockedUntil?: Date | null;
  sessionVersion?: number;
};

let testPasswordHash = "";
const TEST_PASSWORD = "fake-test-password-123";
const WRONG_PASSWORD = "fake-wrong-password-456";
const NEW_PASSWORD = "fake-new-password-789";
const OWNER_OPEN_ID = "local-admin:test-owner";

beforeAll(async () => {
  testPasswordHash = await hashLocalAdminPassword(TEST_PASSWORD);
});
afterAll(() => vi.clearAllMocks());
beforeEach(() => {
  mocks.getDb.mockReset();
  mocks.isLocalAdminMode.mockReturnValue(true);
});

function makeState(
  seeds: Seed[] = [
    {
      username: "owner_admin",
      openId: OWNER_OPEN_ID,
      isSuperAdmin: true,
    },
  ]
) {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const state: State = {
    sentinel: { id: 1, consumed: true, consumedAt: now, updatedAt: now },
    users: [],
    accounts: [],
    writes: [],
    nextId: 1,
  };
  for (const seed of seeds) {
    const id = state.nextId++;
    const isSuperAdmin = seed.isSuperAdmin ?? false;
    state.users.push({
      id,
      openId: seed.openId ?? `local-admin:${seed.username}`,
      name: seed.name ?? seed.username,
      email: null,
      loginMethod: "local-password",
      role: isSuperAdmin ? "admin" : "staff",
      createdAt: now,
      updatedAt: now,
      lastSignedIn: now,
    });
    state.accounts.push({
      userId: id,
      username: seed.username,
      passwordHash: testPasswordHash,
      isSuperAdmin,
      permissions: [...(seed.permissions ?? [])],
      mustChangePassword: seed.mustChangePassword ?? false,
      sessionVersion: seed.sessionVersion ?? 0,
      disabledAt: seed.disabledAt ?? null,
      failedAttempts: seed.failedAttempts ?? 0,
      lockedUntil: seed.lockedUntil ?? null,
      createdAt: now,
      updatedAt: now,
    });
  }
  return state;
}

function cloneState(state: State): State {
  return {
    sentinel: { ...state.sentinel },
    users: state.users.map(row => ({ ...row })),
    accounts: state.accounts.map(row => ({
      ...row,
      permissions: [...row.permissions],
    })),
    writes: state.writes,
    nextId: state.nextId,
  };
}

function isColumn(value: any): value is { name: string; table?: unknown } {
  return Boolean(
    value &&
      typeof value === "object" &&
      typeof value.name === "string" &&
      value.constructor?.name?.startsWith("MySql")
  );
}

function evaluateSql(
  expression: any,
  context: { account?: AccountRow; user?: UserRow }
): boolean {
  const chunks = expression?.queryChunks;
  if (!Array.isArray(chunks)) return true;
  const nested = chunks.filter((chunk: any) =>
    Array.isArray(chunk?.queryChunks)
  );
  if (nested.length)
    return nested.every((child: any) => evaluateSql(child, context));

  const column = chunks.find(isColumn);
  if (!column) return true;
  const source =
    column.table === localAdminAccounts
      ? context.account
      : column.table === users
        ? context.user
        : context.account?.[column.name] !== undefined
          ? context.account
          : context.user;
  const actual = source?.[column.name];
  const sqlText = chunks
    .filter((chunk: any) => chunk?.constructor?.name === "StringChunk")
    .flatMap((chunk: any) => chunk.value ?? [])
    .join("")
    .toLowerCase();
  if (sqlText.includes("is null")) return actual == null;
  if (sqlText.includes("is not null")) return actual != null;
  const parameter = chunks.find(
    (chunk: any) => chunk?.constructor?.name === "Param"
  );
  if (!parameter) return true;
  return actual === parameter.value;
}

function selectResult(
  selection: any,
  table: unknown,
  row: any,
  joined: boolean
) {
  if (joined && selection && "account" in selection && "user" in selection) {
    return { account: row.account, user: row.user };
  }
  if (!selection) return row;
  return Object.fromEntries(
    Object.entries(selection).map(([key, selected]: [string, any]) => {
      if (selected === localAdminAccounts) return [key, row.account ?? row];
      if (selected === users) return [key, row.user ?? row];
      if (isColumn(selected)) {
        const source =
          selected.table === localAdminAccounts
            ? (row.account ?? row)
            : selected.table === users
              ? (row.user ?? row)
              : row;
        return [key, source[selected.name]];
      }
      return [key, undefined];
    })
  );
}

function makeDatabase(state: State) {
  const executeTransaction = async (
    operation: (tx: any) => Promise<unknown>
  ) => {
    const draft = cloneState(state);

    const joinedRows = () =>
      draft.accounts.flatMap(account => {
        const user = draft.users.find(
          candidate => candidate.id === account.userId
        );
        return user ? [{ account, user }] : [];
      });

    const tx: any = {
      select(selection?: Record<string, unknown>) {
        let table: unknown;
        let joined = false;
        let predicate: any;
        let limit: number | undefined;
        const query: any = {
          from(value: unknown) {
            table = value;
            return query;
          },
          innerJoin() {
            joined = true;
            return query;
          },
          where(value: unknown) {
            predicate = value;
            return query;
          },
          limit(value: number) {
            limit = value;
            return query;
          },
          orderBy() {
            return query;
          },
          for() {
            return query;
          },
          then(
            resolve: (value: unknown) => unknown,
            reject: (error: unknown) => unknown
          ) {
            let sourceRows: any[];
            if (joined) sourceRows = joinedRows();
            else if (table === localAdminSetup) sourceRows = [draft.sentinel];
            else if (table === localAdminAccounts)
              sourceRows = draft.accounts.map(account => ({ account }));
            else if (table === users)
              sourceRows = draft.users.map(user => ({ user }));
            else sourceRows = [];
            const matching = sourceRows.filter(row => {
              if (table === localAdminSetup)
                return evaluateSql(predicate, { account: row, user: row });
              if (joined) return evaluateSql(predicate, row);
              return evaluateSql(predicate, {
                account: row.account,
                user: row.user,
              });
            });
            const results = matching.slice(0, limit).map(row => {
              if (table === localAdminSetup) return row;
              return selectResult(
                selection,
                table,
                joined ? row : (row.account ?? row.user),
                joined
              );
            });
            return Promise.resolve(results).then(resolve, reject);
          },
        };
        return query;
      },
      update(table: unknown) {
        return {
          set(values: Record<string, unknown>) {
            return {
              async where(predicate: unknown) {
                state.writes.push({ table, values: { ...values } });
                const records =
                  table === localAdminAccounts
                    ? draft.accounts
                    : table === users
                      ? draft.users
                      : table === localAdminSetup
                        ? [draft.sentinel]
                        : [];
                for (const record of records) {
                  const account =
                    table === localAdminAccounts
                      ? (record as AccountRow)
                      : undefined;
                  const user =
                    table === users ? (record as UserRow) : undefined;
                  if (evaluateSql(predicate, { account, user }))
                    Object.assign(record, values);
                }
              },
            };
          },
        };
      },
      insert(table: unknown) {
        return {
          async values(values: Record<string, any>) {
            state.writes.push({ table, values: { ...values } });
            if (table === users) {
              const id = draft.nextId++;
              draft.users.push({ id, ...values } as UserRow);
            } else if (table === localAdminAccounts) {
              draft.accounts.push({ ...values } as AccountRow);
            }
          },
        };
      },
    };

    const result = await operation(tx);
    state.sentinel = draft.sentinel;
    state.users = draft.users;
    state.accounts = draft.accounts;
    state.nextId = draft.nextId;
    return result;
  };
  return { transaction: executeTransaction };
}

function useState(state: State) {
  mocks.getDb.mockResolvedValue(makeDatabase(state));
}
function accountFor(state: State, username: string) {
  const account = state.accounts.find(row => row.username === username);
  if (!account) throw new Error(`Missing test account: ${username}`);
  return account;
}
function userFor(state: State, username: string) {
  const account = accountFor(state, username);
  const user = state.users.find(row => row.id === account.userId);
  if (!user) throw new Error(`Missing user for test account: ${username}`);
  return user;
}

const userManagerPermissions = [
  "users.view",
  "users.create",
  "users.edit",
  "users.delete",
];

describe("local admin account safety: authentication and lockout", () => {
  it("authenticates a correct password and returns no password hash", async () => {
    const state = makeState([
      {
        username: "login_admin",
        failedAttempts: 2,
        lockedUntil: new Date(Date.now() - 60_000),
      },
    ]);
    useState(state);

    const authenticated = await authenticateLocalAdmin(
      "LOGIN_ADMIN",
      TEST_PASSWORD
    );
    expect(authenticated?.account.username).toBe("login_admin");
    expect(authenticated?.account).not.toHaveProperty("passwordHash");
    expect(authenticated?.account.failedAttempts).toBe(0);
    expect(authenticated?.account.lockedUntil).toBeNull();
    expect(accountFor(state, "login_admin").failedAttempts).toBe(0);
    expect(userFor(state, "login_admin").lastSignedIn).toBeInstanceOf(Date);
  });

  it("returns the same null result for a wrong password and an unknown username", async () => {
    const state = makeState([{ username: "known_admin" }]);
    useState(state);

    const wrongPassword = await authenticateLocalAdmin(
      "known_admin",
      WRONG_PASSWORD
    );
    const absentUser = await authenticateLocalAdmin(
      "missing_admin",
      WRONG_PASSWORD
    );
    expect(wrongPassword).toBeNull();
    expect(absentUser).toBeNull();
  });

  it("persists five failed attempts, locks the account, and continues to return null", async () => {
    const state = makeState([{ username: "lock_admin" }]);
    useState(state);

    for (let attempt = 0; attempt < 5; attempt++) {
      await expect(
        authenticateLocalAdmin("lock_admin", WRONG_PASSWORD)
      ).resolves.toBeNull();
      expect(accountFor(state, "lock_admin").failedAttempts).toBe(attempt + 1);
    }
    const lockedUntil = accountFor(state, "lock_admin").lockedUntil;
    expect(lockedUntil).toBeInstanceOf(Date);
    expect(lockedUntil!.getTime()).toBeGreaterThan(Date.now());
    await expect(
      authenticateLocalAdmin("lock_admin", TEST_PASSWORD)
    ).resolves.toBeNull();
    expect(accountFor(state, "lock_admin").failedAttempts).toBe(5);
    expect(accountFor(state, "lock_admin").lockedUntil).toEqual(lockedUntil);
  });

  it("does not authenticate disabled accounts or change their failed-attempt state", async () => {
    const state = makeState([
      {
        username: "disabled_admin",
        disabledAt: new Date("2026-01-02T00:00:00.000Z"),
        failedAttempts: 3,
      },
    ]);
    useState(state);

    await expect(
      authenticateLocalAdmin("disabled_admin", TEST_PASSWORD)
    ).resolves.toBeNull();
    expect(accountFor(state, "disabled_admin").failedAttempts).toBe(3);
    expect(state.writes).toHaveLength(0);
  });
});

describe("local admin account safety: privilege and account mutations", () => {
  it("rejects demoting the last enabled super administrator without writes", async () => {
    const state = makeState([{ username: "sole_super", isSuperAdmin: true }]);
    useState(state);
    const before = { ...accountFor(state, "sole_super") };

    await expect(
      patchLocalAdminAccount(
        userFor(state, "sole_super").openId,
        before.userId,
        { isSuperAdmin: false }
      )
    ).rejects.toMatchObject({ status: 409, code: "LAST_SUPER_ADMIN" });
    expect(state.writes).toHaveLength(0);
    expect(accountFor(state, "sole_super")).toMatchObject({
      isSuperAdmin: true,
      sessionVersion: 0,
    });
  });

  it("does not disable a sole super account and rejects self-deletion, with no writes", async () => {
    const soleSuper = makeState([
      { username: "sole_super", isSuperAdmin: true },
      { username: "ordinary_manager", permissions: userManagerPermissions },
    ]);
    useState(soleSuper);
    await expect(
      disableLocalAdminAccount(
        "local-admin:ordinary_manager",
        accountFor(soleSuper, "sole_super").userId
      )
    ).rejects.toMatchObject({ status: 403, code: "PERMISSION_DENIED" });
    expect(soleSuper.writes).toHaveLength(0);
    expect(accountFor(soleSuper, "sole_super").disabledAt).toBeNull();

    const self = makeState([{ username: "self_super", isSuperAdmin: true }]);
    useState(self);
    await expect(
      disableLocalAdminAccount(
        "local-admin:self_super",
        accountFor(self, "self_super").userId
      )
    ).rejects.toMatchObject({ status: 403, code: "SELF_DELETE_FORBIDDEN" });
    expect(self.writes).toHaveLength(0);
    expect(accountFor(self, "self_super").disabledAt).toBeNull();
  });

  it("rejects non-super permission patches and password resets for users.* or super targets", async () => {
    const protectedUser = makeState([
      { username: "editor", permissions: userManagerPermissions },
      { username: "protected_user", permissions: ["users.view"] },
    ]);
    useState(protectedUser);
    const protectedId = accountFor(protectedUser, "protected_user").userId;

    await expect(
      patchLocalAdminAccount("local-admin:editor", protectedId, {
        permissions: ["users.view"],
      })
    ).rejects.toMatchObject({ status: 403, code: "PERMISSION_DENIED" });
    expect(protectedUser.writes).toHaveLength(0);
    await expect(
      patchLocalAdminAccount("local-admin:editor", protectedId, {
        password: NEW_PASSWORD,
      })
    ).rejects.toMatchObject({ status: 403, code: "PERMISSION_DENIED" });
    expect(protectedUser.writes).toHaveLength(0);

    const protectedSuper = makeState([
      { username: "editor", permissions: userManagerPermissions },
      { username: "protected_super", isSuperAdmin: true },
    ]);
    useState(protectedSuper);
    await expect(
      patchLocalAdminAccount(
        "local-admin:editor",
        accountFor(protectedSuper, "protected_super").userId,
        { password: NEW_PASSWORD }
      )
    ).rejects.toMatchObject({ status: 403, code: "PERMISSION_DENIED" });
    expect(protectedSuper.writes).toHaveLength(0);
  });

  it("rejects non-super deactivation of broader or user-management targets without writes", async () => {
    for (const targetPermissions of [
      ["users.view"],
      ["orders.view", "orders.manage"],
    ]) {
      const state = makeState([
        {
          username: "deleter",
          permissions: ["users.view", "users.delete", "orders.view"],
        },
        { username: "protected_target", permissions: targetPermissions },
      ]);
      useState(state);
      await expect(
        disableLocalAdminAccount(
          "local-admin:deleter",
          accountFor(state, "protected_target").userId
        )
      ).rejects.toMatchObject({ status: 403, code: "PERMISSION_DENIED" });
      expect(state.writes).toHaveLength(0);
      expect(accountFor(state, "protected_target").disabledAt).toBeNull();
    }
  });
  it("increments the target session version when a super administrator changes permissions", async () => {
    const state = makeState([
      { username: "root_admin", openId: OWNER_OPEN_ID, isSuperAdmin: true },
      {
        username: "target_admin",
        permissions: ["products.view"],
        sessionVersion: 7,
      },
    ]);
    useState(state);
    const targetId = accountFor(state, "target_admin").userId;

    const patched = await patchLocalAdminAccount(OWNER_OPEN_ID, targetId, {
      permissions: ["orders.view"],
    });
    expect(patched.account.permissions).toEqual(["orders.view"]);
    expect(accountFor(state, "target_admin")).toMatchObject({
      permissions: ["orders.view"],
      sessionVersion: 8,
    });
    expect(state.writes).toHaveLength(1);
  });

  it("creates an ordinary administrator with mustChangePassword enabled", async () => {
    const state = makeState([
      { username: "root_admin", openId: OWNER_OPEN_ID, isSuperAdmin: true },
    ]);
    useState(state);

    const created = await createLocalAdminAccount(OWNER_OPEN_ID, {
      username: "new_operator",
      name: "New operator",
      password: NEW_PASSWORD,
      permissions: ["orders.view"],
      isSuperAdmin: false,
    });
    expect(created.account.username).toBe("new_operator");
    expect(created.account.isSuperAdmin).toBe(false);
    expect(created.account.mustChangePassword).toBe(true);
    expect(created.account).not.toHaveProperty("passwordHash");
    expect(accountFor(state, "new_operator").mustChangePassword).toBe(true);
    expect(state.writes).toHaveLength(2);
  });
});
