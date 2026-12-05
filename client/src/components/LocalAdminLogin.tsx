import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Language } from "@shared/i18n";
import { SUPER_ADMIN_USERNAME } from "@shared/adminPermissions";
import {
  changeLocalAdminPassword,
  fetchLocalAdminStatus,
  LocalAdminApiError,
  loginLocalAdmin,
  setupLocalAdmin,
  type LocalAdminStatus,
} from "../lib/localAdmin";
import { localAdminText, type LocalAdminTextKey } from "@shared/localAdminText";

type Props = {
  language: Language;
  onSignedIn: () => void | Promise<unknown>;
  mode?: "login" | "password-change";
  passwordChangeRequired?: boolean;
  onPasswordChanged?: () => void | Promise<unknown>;
  onCancel?: () => void;
};

function errorKey(error: unknown): LocalAdminTextKey {
  if (!(error instanceof LocalAdminApiError)) return "errorAuthUnavailable";
  const keys: Record<string, LocalAdminTextKey> = {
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
  return keys[error.code] ?? "errorUnknown";
}

export default function LocalAdminLogin({
  language,
  onSignedIn,
  mode = "login",
  passwordChangeRequired = false,
  onPasswordChanged,
  onCancel,
}: Props) {
  const t = (key: LocalAdminTextKey) => localAdminText(language, key);
  const [status, setStatus] = useState<LocalAdminStatus | null>(null);
  const [statusLoading, setStatusLoading] = useState(mode === "login");
  const [statusError, setStatusError] = useState(false);
  const [view, setView] = useState<"login" | "setup">("login");
  const [username, setUsername] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [setupToken, setSetupToken] = useState("");
  const [setupPassword, setSetupPassword] = useState("");
  const [setupConfirm, setSetupConfirm] = useState("");
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [newPasswordConfirm, setNewPasswordConfirm] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<LocalAdminTextKey | null>(null);
  const [notice, setNotice] = useState<LocalAdminTextKey | null>(null);
  const mounted = useRef(false);
  const pendingRef = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  async function loadStatus() {
    setStatusLoading(true);
    setStatusError(false);
    setError(null);
    try {
      const result = await fetchLocalAdminStatus();
      if (mounted.current) setStatus(result);
    } catch {
      if (mounted.current) setStatusError(true);
    } finally {
      if (mounted.current) setStatusLoading(false);
    }
  }

  useEffect(() => {
    if (mode === "login") void loadStatus();
    // Status is only needed for the login/setup switch; password-change uses an authenticated session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  function clearSecrets() {
    setUsername("");
    setLoginPassword("");
    setSetupToken("");
    setSetupPassword("");
    setSetupConfirm("");
    setCurrentPassword("");
    setNewPassword("");
    setNewPasswordConfirm("");
  }

  async function submitLogin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    pendingRef.current = true;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await loginLocalAdmin(username.trim(), loginPassword);
      clearSecrets();
      await onSignedIn();
    } catch (caught) {
      if (mounted.current) setError(errorKey(caught));
    } finally {
      clearSecrets();
      pendingRef.current = false;
      if (mounted.current) setPending(false);
    }
  }

  async function submitSetup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    if (setupPassword.length < 12 || setupPassword.length > 128) {
      setError("errorInvalidInput");
      return;
    }
    if (setupPassword !== setupConfirm) {
      setError("errorInvalidInput");
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await setupLocalAdmin(setupToken, setupPassword);
      clearSecrets();
      if (mounted.current) {
        setStatus({ setupRequired: false, username: SUPER_ADMIN_USERNAME });
      }
      await onSignedIn();
      if (mounted.current) {
        setView("login");
        setNotice("setupComplete");
      }
    } catch (caught) {
      if (mounted.current) setError(errorKey(caught));
    } finally {
      clearSecrets();
      pendingRef.current = false;
      if (mounted.current) setPending(false);
    }
  }

  async function submitPasswordChange(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pendingRef.current) return;
    if (newPassword.length < 12 || newPassword.length > 128) {
      setError("errorInvalidInput");
      return;
    }
    if (newPassword !== newPasswordConfirm) {
      setError("errorInvalidInput");
      return;
    }
    pendingRef.current = true;
    setPending(true);
    setError(null);
    setNotice(null);
    try {
      await changeLocalAdminPassword(currentPassword, newPassword);
      clearSecrets();
      await (onPasswordChanged ?? onSignedIn)();
      if (mounted.current) setNotice("passwordChanged");
    } catch (caught) {
      if (mounted.current) setError(errorKey(caught));
    } finally {
      clearSecrets();
      pendingRef.current = false;
      if (mounted.current) setPending(false);
    }
  }

  const changingPassword = mode === "password-change";
  const canShowSetup = mode === "login" && status?.setupRequired === true;
  const formDisabled = pending || statusLoading;
  return (
    <section className="admin-access admin-panel local-admin-access">
      {changingPassword ? (
        <>
          <h2>{t("changePasswordTitle")}</h2>
          {passwordChangeRequired && <p>{t("errorPasswordChangeRequired")}</p>}
          <form
            className="local-admin-form"
            onSubmit={event => void submitPasswordChange(event)}
          >
            <label className="admin-field">
              {t("currentPassword")}
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                required
                value={currentPassword}
                disabled={pending}
                onChange={event => {
                  setCurrentPassword(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            <label className="admin-field">
              {t("newPassword")}
              <input
                type="password"
                name="newPassword"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={newPassword}
                disabled={pending}
                onChange={event => {
                  setNewPassword(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            <label className="admin-field">
              {t("confirmNewPassword")}
              <input
                type="password"
                name="confirmNewPassword"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={newPasswordConfirm}
                disabled={pending}
                onChange={event => {
                  setNewPasswordConfirm(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            <p className="local-admin-help">{t("minimumPassword")}</p>
            <div className="local-admin-actions">
              {onCancel && (
                <button
                  className="button button-outline"
                  type="button"
                  disabled={pending}
                  onClick={onCancel}
                >
                  {t("cancel")}
                </button>
              )}
              <button
                className="button button-orange"
                type="submit"
                disabled={pending}
              >
                {pending ? t("changingPassword") : t("changePassword")}
              </button>
            </div>
          </form>
        </>
      ) : view === "setup" ? (
        <>
          <h2>{t("setupTitle")}</h2>
          <p>{t("setupHint")}</p>
          <form
            className="local-admin-form"
            onSubmit={event => void submitSetup(event)}
          >
            <div className="local-admin-fixed-username">
              <span>{t("username")}</span>
              <strong>{SUPER_ADMIN_USERNAME}</strong>
            </div>
            <label className="admin-field">
              {t("setupToken")}
              <input
                type="password"
                name="setupToken"
                autoComplete="off"
                required
                value={setupToken}
                disabled={formDisabled}
                onChange={event => {
                  setSetupToken(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            <label className="admin-field">
              {t("newPassword")}
              <input
                type="password"
                name="setupPassword"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={setupPassword}
                disabled={formDisabled}
                onChange={event => {
                  setSetupPassword(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            <label className="admin-field">
              {t("confirmPassword")}
              <input
                type="password"
                name="setupConfirm"
                autoComplete="new-password"
                minLength={12}
                maxLength={128}
                required
                value={setupConfirm}
                disabled={formDisabled}
                onChange={event => {
                  setSetupConfirm(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            <p className="local-admin-help">{t("minimumPassword")}</p>
            <button
              className="button button-orange"
              type="submit"
              disabled={formDisabled}
            >
              {pending ? t("settingUp") : t("setupAccount")}
            </button>
          </form>
          <button
            className="admin-text-action"
            type="button"
            disabled={formDisabled}
            onClick={() => {
              clearSecrets();
              setView("login");
              setError(null);
              setNotice(null);
            }}
          >
            {t("backToLogin")}
          </button>
        </>
      ) : (
        <>
          <h2>{t("localLoginTitle")}</h2>
          <p>{t("localLoginHint")}</p>
          <form
            className="local-admin-form"
            onSubmit={event => void submitLogin(event)}
          >
            <label className="admin-field">
              {t("username")}
              <input
                type="text"
                name="username"
                autoComplete="username"
                autoCapitalize="none"
                spellCheck={false}
                required
                value={username}
                disabled={formDisabled}
                onChange={event => {
                  setUsername(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            <label className="admin-field">
              {t("password")}
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                value={loginPassword}
                disabled={formDisabled}
                onChange={event => {
                  setLoginPassword(event.currentTarget.value);
                  setError(null);
                }}
              />
            </label>
            {statusError && (
              <div className="admin-error" role="alert">
                {t("setupUnavailable")}
                <button
                  className="admin-text-action"
                  type="button"
                  onClick={() => void loadStatus()}
                >
                  {t("tryAgain")}
                </button>
              </div>
            )}
            <button
              className="button button-orange"
              type="submit"
              disabled={formDisabled}
            >
              {pending ? t("signingIn") : t("signIn")}
            </button>
          </form>
          {statusLoading && (
            <p className="local-admin-help" role="status">
              {t("statusLoading")}
            </p>
          )}
          {canShowSetup && (
            <button
              className="admin-text-action"
              type="button"
              disabled={formDisabled}
              onClick={() => {
                clearSecrets();
                setView("setup");
                setError(null);
                setNotice(null);
              }}
            >
              {t("setupTitle")}
            </button>
          )}
        </>
      )}
      {error && (
        <div className="admin-error" role="alert" aria-live="polite">
          {t(error)}
        </div>
      )}
      {notice && (
        <p className="local-admin-notice" role="status" aria-live="polite">
          {t(notice)}
        </p>
      )}
    </section>
  );
}
