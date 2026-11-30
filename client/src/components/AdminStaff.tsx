import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Search, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import type { Language } from "@shared/i18n";
import type { AccountRole } from "@shared/orders";
import {
  AdminApiError,
  fetchAdminStaff,
  updateAdminStaffRole,
} from "../lib/adminApi";
import { orderAdminText as t } from "../lib/orderAdminText";

type Props = { language: Language; onRoleUpdated?: () => void | Promise<void> };
const roles: AccountRole[] = ["user", "staff", "admin"];

function roleLabel(language: Language, role: AccountRole) {
  return t(
    language,
    role === "user" ? "roleUser" : role === "staff" ? "roleStaff" : "roleAdmin"
  );
}
function signedInDate(language: Language, value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(language, {
        dateStyle: "medium",
        timeStyle: "short",
      }).format(date);
}

export default function AdminStaff({ language, onRoleUpdated }: Props) {
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [savingId, setSavingId] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const accountsQuery = useQuery({
    queryKey: ["admin-staff", search],
    queryFn: () => fetchAdminStaff(search),
    retry: false,
    refetchOnWindowFocus: false,
  });

  async function changeRole(
    id: number,
    name: string,
    oldRole: AccountRole,
    newRole: AccountRole
  ) {
    if (newRole === oldRole) return;
    const prompt = `${t(language, "confirmRole")} ${roleLabel(language, oldRole)} ${t(language, "to")} ${roleLabel(language, newRole)}?\n\n${name}`;
    if (!window.confirm(prompt)) return;
    setSavingId(id);
    setErrorMessage(null);
    try {
      await updateAdminStaffRole(id, newRole);
      await queryClient.invalidateQueries({ queryKey: ["admin-staff"] });
      try {
        await onRoleUpdated?.();
      } catch {
        /* The role update succeeded; a later session refresh can reconcile the UI. */
      }
      toast.success(t(language, "roleChanged"));
    } catch (error) {
      const lastAdmin =
        error instanceof AdminApiError && /LAST_ADMIN/i.test(error.code);
      setErrorMessage(
        lastAdmin ? t(language, "lastAdmin") : t(language, "accountUpdateError")
      );
      await accountsQuery.refetch();
    } finally {
      setSavingId(null);
    }
  }

  const accounts = accountsQuery.data?.accounts ?? [];
  return (
    <section
      className="admin-panel as-root"
      aria-label={t(language, "staffAccessTitle")}
    >
      <header className="as-heading">
        <div>
          <span className="eyebrow">
            <ShieldCheck size={14} /> {t(language, "syncedAccount")}
          </span>
          <h2>{t(language, "staffAccessTitle")}</h2>
        </div>
        <button
          className="admin-icon-button"
          aria-label={t(language, "refresh")}
          disabled={accountsQuery.isFetching || savingId !== null}
          onClick={() => void accountsQuery.refetch()}
        >
          <RefreshCw
            size={17}
            className={accountsQuery.isFetching ? "admin-spinner" : ""}
          />
        </button>
      </header>
      <div className="as-body">
        <p className="as-instruction">{t(language, "staffInstructions")}</p>
        {errorMessage && (
          <div className="admin-error" role="alert">
            {errorMessage}
          </div>
        )}
        <label className="oa-search as-search">
          <Search size={17} />
          <input
            type="search"
            placeholder={t(language, "staffSearch")}
            aria-label={t(language, "staffSearch")}
            value={search}
            onChange={event => setSearch(event.target.value)}
          />
        </label>
        {accountsQuery.isPending ? (
          <p className="oa-message" role="status">
            {t(language, "loading")}
          </p>
        ) : accountsQuery.isError ? (
          <div className="admin-error" role="alert">
            <p>{t(language, "staffError")}</p>
            <button
              className="admin-text-action"
              onClick={() => void accountsQuery.refetch()}
            >
              {t(language, "retry")}
            </button>
          </div>
        ) : !accounts.length ? (
          <p className="oa-message">{t(language, "noAccounts")}</p>
        ) : (
          <div className="as-account-list">
            {accounts.map(account => {
              const displayName =
                account.name ||
                account.email ||
                `${t(language, "syncedAccount")} #${account.id}`;
              return (
                <article className="as-account" key={account.id}>
                  <div className="as-account-identity">
                    <strong>
                      {account.name || account.email || displayName}
                    </strong>
                    <span>{account.email || "—"}</span>
                    <small>
                      {t(language, "lastSignedIn")}:{" "}
                      {signedInDate(language, account.lastSignedIn)}
                    </small>
                  </div>
                  <label className="admin-field as-role-field">
                    <span>
                      {t(language, "currentRole")}:{" "}
                      <b>{roleLabel(language, account.role)}</b>
                    </span>
                    <select
                      aria-label={`${t(language, "role")} · ${displayName}`}
                      value={account.role}
                      disabled={savingId !== null}
                      onChange={event =>
                        void changeRole(
                          account.id,
                          displayName,
                          account.role,
                          event.target.value as AccountRole
                        )
                      }
                    >
                      {roles.map(role => (
                        <option key={role} value={role}>
                          {roleLabel(language, role)}
                        </option>
                      ))}
                    </select>
                  </label>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
