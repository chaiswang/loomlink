import { readFileSync } from "node:fs";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import ProductEditor from "./ProductEditor";
import LocalAdminLogin from "./LocalAdminLogin";
import type { AdminProduct } from "../lib/adminApi";
import { isFirebasePasswordClientMode } from "../lib/authMode";
import { liteAdminText } from "../lib/liteAdminText";

beforeAll(() => vi.stubGlobal("React", React));
afterAll(() => vi.unstubAllGlobals());

vi.mock("../contexts/LanguageContext", () => ({
  useLanguage: () => ({ language: "en", t: (key: string) => key }),
}));

const product: AdminProduct = {
  id: "10000000-0000-4000-8000-000000000001",
  names: { en: "Test shirt", th: "เสื้อ", lo: "ເສື້ອ", vi: "Áo" },
  descriptions: { en: "Cotton shirt", th: "ผ้าฝ้าย", lo: "ຝ້າຍ", vi: "Cotton" },
  category: "men",
  prices: [100000, 90000, 80000, 70000],
  imageKey: "products/test.webp",
  image: "/manus-storage/products/test.webp",
  color: "#ffffff",
  bestSeller: false,
  newArrival: false,
  published: true,
  createdAt: "2026-12-09T00:00:00Z",
  updatedAt: "2026-12-09T00:00:00Z",
};

function editor(showStoredImage: boolean) {
  return renderToStaticMarkup(
    createElement(ProductEditor, {
      product,
      showStoredImage,
      compactUploads: true,
      onSaved: () => undefined,
      onDirty: () => undefined,
      onBusy: () => undefined,
    })
  );
}

describe("lightweight Stage 2 admin", () => {
  it("does not fetch a stored product photo until explicitly requested", () => {
    const html = editor(false);
    expect(html).not.toContain('src="/manus-storage/products/test.webp"');
    expect(html).toContain("Show photos");
    expect(html).toContain('type="file"');
    expect(html).toContain('value="100000"');
    expect(html).toContain('value="70000"');
    expect(html).toContain('type="submit"');
  });

  it("keeps normal image preview available when enabled", () => {
    expect(editor(true)).toContain('src="/manus-storage/products/test.webp"');
  });

  it("renders username/password login without email or Manus OAuth", () => {
    const html = renderToStaticMarkup(
      createElement(LocalAdminLogin, {
        language: "th",
        onSignedIn: () => undefined,
      })
    );
    expect(html).toContain('name="username"');
    expect(html).toContain('autoComplete="username"');
    expect(html).toContain('name="password"');
    expect(html).not.toContain('type="email"');
    expect(html).not.toContain("Manus");
    expect(html).toContain("เข้าสู่ระบบ");
  });

  it("retains required password-change UI and does not permit email login", () => {
    const html = renderToStaticMarkup(
      createElement(LocalAdminLogin, {
        language: "en",
        mode: "password-change",
        passwordChangeRequired: true,
        onSignedIn: () => undefined,
      })
    );
    expect(html).toContain('name="currentPassword"');
    expect(html).toContain('name="newPassword"');
    expect(html).toContain('minLength="12"');
    expect(html).not.toContain('type="email"');
  });

  it("does not mistake local username/password or root paths for Firebase", () => {
    expect(
      isFirebasePasswordClientMode(
        { authProvider: "username-password" },
        "/marketmate-stage2/"
      )
    ).toBe(false);
    expect(
      isFirebasePasswordClientMode({ authProvider: "firebase-password" }, "/")
    ).toBe(false);
    expect(
      isFirebasePasswordClientMode(
        { authProvider: "firebase-password" },
        "/marketmate-stage2/"
      )
    ).toBe(true);
  });

  it("keeps storefront and unused Firebase SDK out of eager Admin imports", () => {
    const app = readFileSync(new URL("../App.tsx", import.meta.url), "utf8");
    const admin = readFileSync(
      new URL("../pages/Admin.tsx", import.meta.url),
      "utf8"
    );
    const auth = readFileSync(
      new URL("../_core/hooks/useAuth.ts", import.meta.url),
      "utf8"
    );
    expect(app).toContain('lazy(() => import("./pages/Home"))');
    expect(admin).not.toMatch(/^import .*FirebasePasswordLogin.* from/m);
    expect(auth).not.toMatch(
      /^import[\s\S]*?from ["']@\/lib\/firebasePassword["']/m
    );
    expect(admin).toContain("useState(!localAdminMode)");
    expect(admin).toContain('loading="lazy"');
    expect(admin).toContain("showStoredImage={showImages}");
    expect(admin).toContain('invalidateQueries({ queryKey: ["catalog"] })');
  });

  it("provides data-saver labels in every supported language", () => {
    for (const language of ["en", "th", "lo", "vi"] as const) {
      expect(liteAdminText(language, "dataHint").length).toBeGreaterThan(10);
      expect(liteAdminText(language, "showImages").length).toBeGreaterThan(2);
    }
  });
});
