import * as React from "react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import type { Language } from "@shared/i18n";
import {
  FirebasePasswordFlowError,
  exchangeFirebasePasswordSession,
  getFirebasePasswordWebConfig,
  isFirebasePasswordClientMode,
  sendFirebasePasswordReset,
  sendFirebasePasswordVerification,
  signInWithFirebasePassword,
  signOutFirebasePassword,
  type FirebasePasswordFlowReason,
} from "../lib/firebasePassword";
import {
  firebaseAuthText,
  type FirebaseAuthTextKey,
} from "@shared/firebaseAuthText";

export interface FirebasePasswordLoginProps {
  language: Language;
  onSignedIn: () => void | Promise<unknown>;
}

function flowReason(error: unknown): FirebasePasswordFlowReason | null {
  return error instanceof FirebasePasswordFlowError ? error.reason : null;
}

function firebaseAuthErrorKey(error: unknown): FirebaseAuthTextKey {
  const code =
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : "";
  if (
    code === "auth/invalid-credential" ||
    code === "auth/user-not-found" ||
    code === "auth/wrong-password" ||
    code === "auth/invalid-email"
  ) {
    return "invalidCredentials";
  }
  if (code === "auth/too-many-requests") return "tooManyRequests";
  return "unavailable";
}

function isResetAccountPrivacyError(error: unknown): boolean {
  const code =
    error &&
    typeof error === "object" &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code
      : "";
  return [
    "auth/user-not-found",
    "auth/email-not-found",
    "auth/user-disabled",
    "auth/invalid-email",
  ].includes(code);
}

function errorTextKey(error: unknown): FirebaseAuthTextKey {
  const reason = flowReason(error);
  if (reason === "missingEmail") return "emailRequired";
  if (reason) return reason;
  return firebaseAuthErrorKey(error);
}

export function FirebasePasswordLogin({
  language,
  onSignedIn,
}: FirebasePasswordLoginProps) {
  const locale = language ?? "lo";
  const t = (key: FirebaseAuthTextKey) => firebaseAuthText(locale, key);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState(false);
  const [verificationPending, setVerificationPending] = useState(false);
  const [resetPending, setResetPending] = useState(false);
  const [needsVerification, setNeedsVerification] = useState(false);
  const [errorKey, setErrorKey] = useState<FirebaseAuthTextKey | null>(null);
  const [noticeKey, setNoticeKey] = useState<FirebaseAuthTextKey | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    const clearFirebaseUser = () => {
      void signOutFirebasePassword().catch(() => undefined);
    };
    window.addEventListener("pagehide", clearFirebaseUser);
    return () => {
      mounted.current = false;
      window.removeEventListener("pagehide", clearFirebaseUser);
      clearFirebaseUser();
    };
  }, []);

  const ready =
    isFirebasePasswordClientMode() && Boolean(getFirebasePasswordWebConfig());
  if (!ready) {
    return (
      <section
        className="admin-access admin-panel"
        aria-labelledby="firebase-password-title"
      >
        <h2 id="firebase-password-title">{t("title")}</h2>
        <p role="status" aria-live="polite">
          {t("setupPending")}
        </p>
      </section>
    );
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    setErrorKey(null);
    setNoticeKey(null);
    setNeedsVerification(false);
    let sessionExchangeAttempted = false;
    try {
      const credential = await signInWithFirebasePassword(
        email.trim(),
        password
      );
      setPassword("");
      if (!credential.user.emailVerified) {
        setNeedsVerification(true);
        setErrorKey("verificationRequired");
        return;
      }

      sessionExchangeAttempted = true;
      await exchangeFirebasePasswordSession(credential.user);
      await signOutFirebasePassword();
      await onSignedIn();
      if (mounted.current) {
        setEmail("");
        setPassword("");
        setNeedsVerification(false);
        setNoticeKey("signedIn");
      }
    } catch (error) {
      if (mounted.current) setErrorKey(errorTextKey(error));
    } finally {
      // A verified Firebase identity is only held long enough to exchange it
      // for the server session; an unverified user remains in-memory only so
      // the explicit verification-email action can use it.
      if (sessionExchangeAttempted) {
        await signOutFirebasePassword().catch(() => undefined);
      }
      if (mounted.current) setPassword("");
      if (mounted.current) setPending(false);
    }
  }

  async function sendVerification() {
    setVerificationPending(true);
    setErrorKey(null);
    setNoticeKey(null);
    try {
      await sendFirebasePasswordVerification();
      if (mounted.current) setNoticeKey("verificationSent");
    } catch (error) {
      if (mounted.current) setErrorKey(errorTextKey(error));
    } finally {
      if (mounted.current) setVerificationPending(false);
    }
  }

  async function resetPassword() {
    setResetPending(true);
    setErrorKey(null);
    setNoticeKey(null);
    try {
      if (!email.trim()) throw new FirebasePasswordFlowError("missingEmail");
      await sendFirebasePasswordReset(email.trim());
      if (mounted.current) setNoticeKey("resetEmailSent");
    } catch (error) {
      if (mounted.current) {
        if (isResetAccountPrivacyError(error)) setNoticeKey("resetEmailSent");
        else setErrorKey(errorTextKey(error));
      }
    } finally {
      if (mounted.current) setResetPending(false);
    }
  }

  const disabled = pending || verificationPending || resetPending;
  return (
    <section
      className="admin-access admin-panel"
      aria-labelledby="firebase-password-title"
    >
      <h2 id="firebase-password-title">{t("title")}</h2>
      <p>{t("hint")}</p>
      <form
        className="grid w-full max-w-md gap-4 text-left"
        onSubmit={event => void submit(event)}
      >
        <div className="grid gap-2">
          <label htmlFor="firebase-password-email">{t("email")}</label>
          <input
            id="firebase-password-email"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-foreground"
            type="email"
            name="email"
            autoComplete="username"
            required
            value={email}
            disabled={disabled}
            onChange={event => setEmail(event.currentTarget.value)}
          />
        </div>
        <div className="grid gap-2">
          <label htmlFor="firebase-password-password">{t("password")}</label>
          <input
            id="firebase-password-password"
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-foreground"
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            disabled={disabled}
            onChange={event => setPassword(event.currentTarget.value)}
          />
        </div>
        <button
          className="button button-orange"
          type="submit"
          disabled={disabled}
        >
          {pending ? t("signingIn") : t("signIn")}
        </button>
      </form>
      <button
        className="admin-text-action"
        type="button"
        onClick={() => void resetPassword()}
        disabled={disabled}
      >
        {resetPending ? t("sendingReset") : t("resetPassword")}
      </button>
      {needsVerification && (
        <button
          className="admin-text-action"
          type="button"
          onClick={() => void sendVerification()}
          disabled={disabled}
        >
          {verificationPending
            ? t("sendingVerification")
            : t("sendVerification")}
        </button>
      )}
      {errorKey && (
        <p role="alert" aria-live="polite">
          {t(errorKey)}
        </p>
      )}
      {noticeKey && (
        <p role="status" aria-live="polite">
          {t(noticeKey)}
        </p>
      )}
    </section>
  );
}

export default FirebasePasswordLogin;
