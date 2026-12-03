import { describe, expect, it } from "vitest";
import {
  firebaseAuthText,
  firebaseAuthTextDictionaries,
} from "./firebaseAuthText";
import type { Language } from "./i18n";

describe("Firebase password auth text", () => {
  it("provides every message key in the four supported languages", () => {
    const keys = Object.keys(firebaseAuthTextDictionaries.en);
    const languages: Language[] = ["lo", "th", "en", "vi"];
    for (const language of languages) {
      for (const key of keys as Array<
        keyof typeof firebaseAuthTextDictionaries.en
      >) {
        expect(firebaseAuthTextDictionaries[language][key].trim()).not.toBe("");
      }
    }
  });

  it("uses Lao copy when the locale has not been initialized", () => {
    expect(firebaseAuthText(undefined, "title")).toBe(
      firebaseAuthTextDictionaries.lo.title
    );
  });

  it("uses generic password-reset wording that does not reveal account existence", () => {
    for (const language of ["lo", "th", "en", "vi"] as const) {
      const message = firebaseAuthTextDictionaries[language].resetEmailSent;
      expect(message).toMatch(/if|ຖ້າ|หาก|nếu/i);
    }
  });
});
