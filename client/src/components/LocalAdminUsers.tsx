import { useMemo, useState, type FormEvent } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Plus,
  RefreshCw,
  Search,
  ShieldCheck,
  Pencil,
  UserX,
} from "lucide-react";
import { toast } from "sonner";
import {
  ADMIN_PERMISSIONS,
  type AdminPermission,
  type LocalAdminIdentity,
} from "@shared/adminPermissions";
import type { Language } from "@shared/i18n";
import { Modal } from "./ShopUI";
import {
  createLocalAdminUser,
  deactivateLocalAdminUser,
  fetchLocalAdminUsers,
  LocalAdminApiError,
  updateLocalAdminUser,
  type LocalAdminAccount,
  type LocalAdminAccountInput,
} from "../lib/localAdmin";
import { localAdminText, type LocalAdminTextKey } from "@shared/localAdminText";

type Props = {
  language: Language;
  viewer: LocalAdminIdentity;
  onAccountUpdated?: () => void | Promise<unknown>;
};
type Mode = "create" | "edit";

const groups: { label: LocalAdminTextKey; permissions: AdminPermission[] }[] = [
  { label: "orders", permissions: ["orders.view", "orders.manage"] },
  {
    label: "products",
    permissions: [
      "products.view",
      "products.create",
      "products.edit",
      "products.delete",
    ],
  },
  {
    label: "users",
    permissions: ["users.view", "users.create", "users.edit", "users.delete"],
  },
];

function permissionLabel(
  permission: AdminPermission,
  t: (key: LocalAdminTextKey) => string
) {
  if (permission.endsWith(".view")) return t("view");
  if (permission === "orders.manage") return t("manage");
  if (permission.endsWith(".create")) return t("createPermission");
  if (permission.endsWith(".edit")) return t("editPermission");
  return t("deletePermission");
}

function localErrorKey(error: unknown): LocalAdminTextKey {
  if (!(error instanceof LocalAdminApiError)) return "errorUnknown";
  const errors: Record<string, LocalAdminTextKey> = {
    INVALID_CREDENTIALS: "errorInvalidCredentials",
    RATE_LIMITED: "errorRateLimited",
    AUTHENTICATION_UNAVAILABLE: "errorAuthUnavailable",
    CSRF_REQUIRED: "errorCsrf",
    SETUP_CLOSED: "errorSetupClosed",
    INVALID_INPUT: "errorInvalidInput",
    USERNAME_TAKEN: "errorUsernameTaken",
    PERMISSION_DENIED: "errorPermissionDenied",
    SELF_DELETE_FORBIDDEN: "errorSelfDelete",
    LAST_SUPER_ADMIN: "errorLastSuperAdmin",
    PASSWORD_CHANGE_REQUIRED: "errorPasswordChangeRequired",
  };
  return errors[error.code] ?? "errorUnknown";
}

function formatSignedIn(language: Language, value: string | null): string {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

function initialPermissions(viewer: LocalAdminIdentity): AdminPermission[] {
  return ADMIN_PERMISSIONS.filter(permission =>
    viewer.isSuperAdmin
      ? false
      : !permission.startsWith("users.") &&
        viewer.permissions.includes(permission)
  );
}

export default function LocalAdminUsers({
  language,
  viewer,
  onAccountUpdated,
}: Props) {
  const t = (key: LocalAdminTextKey) => localAdminText(language, key);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [mode, setMode] = useState<Mode | null>(null);
  const [editing, setEditing] = useState<LocalAdminAccount | null>(null);
  const [deactivating, setDeactivating] = useState<LocalAdminAccount | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const [errorKey, setErrorKey] = useState<LocalAdminTextKey | null>(null);
  const [username, setUsername] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [permissions, setPermissions] = useState<AdminPermission[]>([]);
  const [superAdmin, setSuperAdmin] = useState(false);

  const accountsQuery = useQuery({
    queryKey: ["local-admin-users", viewer.username, search],
    queryFn: () => fetchLocalAdminUsers(search),
    retry: false,
    refetchOnWindowFocus: false,
  });
  const allAccountsQuery = useQuery({
    queryKey: ["local-admin-users", viewer.username, "super-admin-count"],
    queryFn: () => fetchLocalAdminUsers(""),
    enabled: viewer.isSuperAdmin,
    retry: false,
    refetchOnWindowFocus: false,
  });
  const accounts = accountsQuery.data?.accounts ?? [];
  const activeSuperAdminCount = useMemo(
    () =>
      (viewer.isSuperAdmin
        ? (allAccountsQuery.data?.accounts ?? [])
        : accounts
      ).filter(account => account.isSuperAdmin && !account.disabled).length,
    [accounts, allAccountsQuery.data, viewer.isSuperAdmin]
  );

  function resetForm() {
    setMode(null);
    setEditing(null);
    setUsername("");
    setName("");
    setPassword("");
    setPermissions([]);
    setSuperAdmin(false);
    setErrorKey(null);
  }

  function openCreate() {
    setEditing(null);
    setMode("create");
    setUsername("");
    setName("");
    setPassword("");
    setPermissions(initialPermissions(viewer));
    setSuperAdmin(false);
    setErrorKey(null);
  }

  function openEdit(account: LocalAdminAccount) {
    setEditing(account);
    setMode("edit");
    setUsername(account.username);
    setName(account.name ?? "");
    setPassword("");
    setPermissions(account.permissions);
    setSuperAdmin(account.isSuperAdmin);
    setErrorKey(null);
  }

  function togglePermission(permission: AdminPermission, checked: boolean) {
    setPermissions(current => {
      const next = new Set(current);
      const viewPermission =
        `${permission.split(".")[0]}.view` as AdminPermission;
      if (checked) {
        next.add(permission);
        if (permission !== viewPermission) next.add(viewPermission);
      } else {
        next.delete(permission);
        if (permission === viewPermission) {
          for (const item of ADMIN_PERMISSIONS) {
            if (item.startsWith(`${permission.split(".")[0]}.`))
              next.delete(item);
          }
        }
      }
      return ADMIN_PERMISSIONS.filter(item => next.has(item));
    });
  }

  function canSetPermission(permission: AdminPermission) {
    if (viewer.isSuperAdmin) return true;
    return (
      !permission.startsWith("users.") &&
      viewer.permissions.includes(permission)
    );
  }
  function canManageTarget(account: LocalAdminAccount) {
    return (
      viewer.isSuperAdmin ||
      (!account.isSuperAdmin &&
        !account.permissions.some(permission =>
          permission.startsWith("users.")
        ) &&
        account.permissions.every(permission =>
          viewer.permissions.includes(permission)
        ))
    );
  }

  async function saveAccount(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!mode || busy) return;
    if (mode === "create" && (password.length < 12 || password.length > 128)) {
      setErrorKey("errorInvalidInput");
      return;
    }
    if (password && (password.length < 12 || password.length > 128)) {
      setErrorKey("errorInvalidInput");
      return;
    }
    setBusy(true);
    setErrorKey(null);
    try {
      if (mode === "create") {
        const payload: LocalAdminAccountInput = {
          username: username.trim(),
          name: name.trim(),
          password,
          permissions,
          ...(viewer.isSuperAdmin ? { isSuperAdmin: superAdmin } : {}),
        };
        await createLocalAdminUser(payload);
        toast.success(t("accountCreated"));
      } else if (editing) {
        const patch: {
          name?: string;
          password?: string;
          permissions?: AdminPermission[];
          isSuperAdmin?: boolean;
        } = { name: name.trim() };
        if (password) patch.password = password;
        if (viewer.isSuperAdmin) {
          patch.permissions = permissions;
          patch.isSuperAdmin = superAdmin;
        }
        await updateLocalAdminUser(editing.id, patch);
        toast.success(t("accountUpdated"));
      }
      setPassword("");
      resetForm();
      await queryClient.invalidateQueries({ queryKey: ["local-admin-users"] });
      await onAccountUpdated?.();
    } catch (caught) {
      setErrorKey(localErrorKey(caught));
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  async function deactivateAccount() {
    if (!deactivating || busy) return;
    setBusy(true);
    setErrorKey(null);
    try {
      await deactivateLocalAdminUser(deactivating.id);
      setDeactivating(null);
      toast.success(t("accountDeactivated"));
      await queryClient.invalidateQueries({ queryKey: ["local-admin-users"] });
    } catch (caught) {
      setErrorKey(localErrorKey(caught));
    } finally {
      setBusy(false);
    }
  }

  const currentSuperCannotBeChanged = Boolean(
    mode === "edit" &&
      editing?.isSuperAdmin &&
      !editing.disabled &&
      activeSuperAdminCount <= 1
  );
  const modalOpen = mode !== null;
  return (
    <section
      className="admin-panel local-users-root"
      aria-label={t("accountsTitle")}
    >
      <header className="as-heading">
        <div>
          <span className="eyebrow">
            <ShieldCheck size={14} /> {t("accountsTitle")}
          </span>
          <h2>{t("accountsTitle")}</h2>
        </div>
        <button
          className="admin-icon-button"
          aria-label={t("refresh")}
          disabled={accountsQuery.isFetching || busy}
          onClick={() => void accountsQuery.refetch()}
        >
          <RefreshCw
            size={17}
            className={accountsQuery.isFetching ? "admin-spinner" : ""}
          />
        </button>
      </header>
      <div className="as-body">
        <div className="local-users-toolbar">
          <p className="as-instruction">{t("accountsHint")}</p>
          {viewer.permissions.includes("users.create") ||
          viewer.isSuperAdmin ? (
            <button
              className="button button-orange"
              type="button"
              onClick={openCreate}
            >
              <Plus size={16} /> {t("createUser")}
            </button>
          ) : null}
        </div>
        {errorKey && !modalOpen && (
          <div className="admin-error" role="alert">
            {t(errorKey)}
          </div>
        )}
        <label className="oa-search as-search">
          <Search size={17} />
          <input
            type="search"
            placeholder={t("searchUsers")}
            aria-label={t("searchUsers")}
            value={search}
            onChange={event => setSearch(event.currentTarget.value)}
          />
        </label>
        {accountsQuery.isPending ? (
          <p className="oa-message" role="status">
            {t("statusLoading")}
          </p>
        ) : accountsQuery.isError ? (
          <div className="admin-error" role="alert">
            <p>{t("usersLoadError")}</p>
            <button
              className="admin-text-action"
              onClick={() => void accountsQuery.refetch()}
            >
              {t("retry")}
            </button>
          </div>
        ) : !accounts.length ? (
          <p className="oa-message">{t("noUsers")}</p>
        ) : (
          <div className="local-user-list">
            {accounts.map(account => {
              const isSelf = account.username === viewer.username;
              const protectedLastSuper =
                account.isSuperAdmin &&
                !account.disabled &&
                activeSuperAdminCount <= 1;
              return (
                <article
                  className={`local-user-card ${account.disabled ? "is-disabled" : ""}`}
                  key={account.id}
                >
                  <div className="local-user-identity">
                    <div className="local-user-heading">
                      <strong>{account.name || account.username}</strong>
                      <span
                        className={`admin-status ${account.disabled ? "" : "visible"}`}
                      >
                        {account.disabled ? t("disabled") : t("enabled")}
                      </span>
                    </div>
                    <span className="local-user-username">
                      {account.username}
                    </span>
                    <small>
                      {account.isSuperAdmin
                        ? t("superAdmin")
                        : t("standardAccount")}
                    </small>
                    {account.mustChangePassword && (
                      <small>{t("requirePasswordChange")}</small>
                    )}
                    <small>
                      {t("lastSignedIn")}:{" "}
                      {formatSignedIn(language, account.lastSignedIn)}
                    </small>
                  </div>
                  <div className="local-user-actions">
                    {!account.disabled &&
                    canManageTarget(account) &&
                    (viewer.permissions.includes("users.edit") ||
                      viewer.isSuperAdmin) ? (
                      <button
                        className="button button-outline"
                        type="button"
                        disabled={busy}
                        onClick={() => openEdit(account)}
                      >
                        <Pencil size={15} /> {t("editUser")}
                      </button>
                    ) : null}
                    {(viewer.permissions.includes("users.delete") ||
                      viewer.isSuperAdmin) &&
                      !account.disabled &&
                      canManageTarget(account) && (
                        <button
                          className="button admin-danger"
                          type="button"
                          disabled={busy || isSelf || protectedLastSuper}
                          title={
                            isSelf
                              ? t("errorSelfDelete")
                              : protectedLastSuper
                                ? t("errorLastSuperAdmin")
                                : undefined
                          }
                          onClick={() => {
                            setErrorKey(null);
                            setDeactivating(account);
                          }}
                        >
                          <UserX size={15} /> {t("deactivate")}
                        </button>
                      )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      <Modal
        open={modalOpen}
        onClose={() => {
          if (!busy) resetForm();
        }}
        title={mode === "create" ? t("createUser") : t("editUser")}
      >
        {modalOpen && (
          <form
            className="local-users-form"
            onSubmit={event => void saveAccount(event)}
          >
            <label className="admin-field">
              {t("username")}
              <input
                type="text"
                name="username"
                autoComplete="off"
                autoCapitalize="none"
                spellCheck={false}
                required
                maxLength={64}
                value={username}
                disabled={busy || mode === "edit"}
                onChange={event => setUsername(event.currentTarget.value)}
              />
              {mode === "edit" && <small>{t("usernameFixed")}</small>}
            </label>
            <label className="admin-field">
              {t("name")}
              <input
                type="text"
                name="name"
                maxLength={120}
                required
                value={name}
                disabled={busy}
                onChange={event => setName(event.currentTarget.value)}
              />
            </label>
            <label className="admin-field">
              {mode === "create"
                ? t("temporaryPassword")
                : t("temporaryPassword")}
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required={mode === "create"}
                value={password}
                disabled={busy}
                onChange={event => setPassword(event.currentTarget.value)}
              />
              <small>
                {t("minimumPassword")}
                {mode === "edit" && ` ${t("requirePasswordChange")}`}
              </small>
            </label>
            {viewer.isSuperAdmin && (
              <>
                <label className="local-admin-check local-admin-super-toggle">
                  <input
                    type="checkbox"
                    checked={superAdmin}
                    disabled={
                      busy || (currentSuperCannotBeChanged && superAdmin)
                    }
                    onChange={event => {
                      const checked = event.currentTarget.checked;
                      setSuperAdmin(checked);
                      if (checked) setPermissions([]);
                    }}
                  />
                  <span>
                    <strong>{t("superAdmin")}</strong>
                  </span>
                </label>
              </>
            )}
            {(mode === "create" || viewer.isSuperAdmin) && !superAdmin && (
              <>
                <p className="local-permission-help">{t("permissions")}</p>
                <div className="local-permission-groups">
                  {groups.map(group => {
                    const visiblePermissions =
                      group.permissions.filter(canSetPermission);
                    if (!visiblePermissions.length) return null;
                    return (
                      <fieldset
                        className="local-permission-group"
                        key={group.label}
                        disabled={busy}
                      >
                        <legend>{t(group.label)}</legend>
                        <div>
                          {visiblePermissions.map(permission => {
                            const viewPermission =
                              `${permission.split(".")[0]}.view` as AdminPermission;
                            const viewSelected =
                              permissions.includes(viewPermission);
                            const disabled =
                              !permission.endsWith(".view") && !viewSelected;
                            return (
                              <label
                                className="local-admin-check"
                                key={permission}
                              >
                                <input
                                  type="checkbox"
                                  checked={permissions.includes(permission)}
                                  disabled={disabled}
                                  onChange={event =>
                                    togglePermission(
                                      permission,
                                      event.currentTarget.checked
                                    )
                                  }
                                />
                                <span>{permissionLabel(permission, t)}</span>
                              </label>
                            );
                          })}
                        </div>
                      </fieldset>
                    );
                  })}
                </div>
                {currentSuperCannotBeChanged && (
                  <p className="local-permission-help">
                    {t("errorLastSuperAdmin")}
                  </p>
                )}
              </>
            )}
            {errorKey && (
              <div className="admin-error" role="alert">
                {t(errorKey)}
              </div>
            )}
            <div className="local-admin-actions">
              <button
                className="button button-outline"
                type="button"
                disabled={busy}
                onClick={resetForm}
              >
                {t("cancel")}
              </button>
              <button
                className="button button-orange"
                type="submit"
                disabled={busy || (currentSuperCannotBeChanged && !superAdmin)}
              >
                {busy
                  ? t("saving")
                  : mode === "create"
                    ? t("create")
                    : t("save")}
              </button>
            </div>
          </form>
        )}
      </Modal>

      <Modal
        open={Boolean(deactivating)}
        onClose={() => {
          if (!busy) setDeactivating(null);
        }}
        title={t("deactivateTitle")}
      >
        {deactivating && (
          <div className="admin-delete-confirm">
            <strong>{deactivating.name || deactivating.username}</strong>
            <p>{t("deactivateHint")}</p>
            {errorKey && (
              <div className="admin-error" role="alert">
                {t(errorKey)}
              </div>
            )}
            <div>
              <button
                className="button button-outline"
                type="button"
                disabled={busy}
                onClick={() => setDeactivating(null)}
              >
                {t("cancel")}
              </button>
              <button
                className="button admin-danger"
                type="button"
                disabled={busy}
                onClick={() => void deactivateAccount()}
              >
                {busy ? t("deactivating") : t("confirmDeactivate")}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}
