import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Language } from "@shared/i18n";
import FirebasePasswordLogin from "./FirebasePasswordLogin";

const firebaseMock = vi.hoisted(() => ({
  mode: true,
  webConfig: {
    apiKey: "test-api-key",
    authDomain: "test.example.firebaseapp.com",
    projectId: "marketmate-test",
  } as null | { apiKey: string; authDomain: string; projectId: string },
}));

vi.mock("../lib/firebasePassword", () => ({
  FirebasePasswordFlowError: class FirebasePasswordFlowError extends Error {
    constructor(readonly reason: string) {
      super(reason);
    }
  },
  exchangeFirebasePasswordSession: vi.fn(),
  getFirebasePasswordWebConfig: () => firebaseMock.webConfig,
  isFirebasePasswordClientMode: () => firebaseMock.mode,
  sendFirebasePasswordReset: vi.fn(),
  sendFirebasePasswordVerification: vi.fn(),
  signInWithFirebasePassword: vi.fn(),
  signOutFirebasePassword: vi.fn().mockResolvedValue(undefined),
}));

const renderLogin = (language: Language) =>
  renderToStaticMarkup(
    createElement(FirebasePasswordLogin, {
      language,
      onSignedIn: () => undefined,
    })
  );

beforeEach(() => {
  firebaseMock.mode = true;
  firebaseMock.webConfig = {
    apiKey: "test-api-key",
    authDomain: "test.example.firebaseapp.com",
    projectId: "marketmate-test",
  };
});

describe("FirebasePasswordLogin", () => {
  it("renders required, labeled email/password fields with safe autocomplete", () => {
    const html = renderLogin("en");
    expect(html).toContain('type="email"');
    expect(html).toContain('autoComplete="username"');
    expect(html).toContain('type="password"');
    expect(html).toContain('autoComplete="current-password"');
    expect(html).toContain("required");
    expect(html).toContain('for="firebase-password-email"');
    expect(html).toContain('for="firebase-password-password"');
    expect(html).toContain("separate from your Gmail");
    expect(html).not.toMatch(/sign up|create account|register/i);
  });

  it("has localized form copy in Lao, Thai, English, and Vietnamese", () => {
    const locales: Language[] = ["lo", "th", "en", "vi"];
    for (const language of locales) {
      const html = renderLogin(language);
      expect(html).toContain('type="password"');
      expect(html).toContain('type="submit"');
      expect(html).toContain('type="button"');
    }
    expect(renderLogin("lo")).toContain("MarketMate");
    expect(renderLogin("th")).toContain("เข้าสู่ระบบ");
    expect(renderLogin("vi")).toContain("Đăng nhập");
  });

  it("shows a not-ready status and no credentials form when web config is missing", () => {
    firebaseMock.webConfig = null;
    const html = renderLogin("en");
    expect(html).toContain('role="status"');
    expect(html).toContain("not ready on this staging site yet");
    expect(html).not.toContain('type="password"');
  });
});
