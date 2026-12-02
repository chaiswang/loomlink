import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  applyTheme,
  readTheme,
  saveTheme,
  THEME_COLORS,
  THEME_STORAGE_KEY,
} from "./theme";
import { themeText } from "../components/ThemeToggle";

describe("MarketMate theme helpers", () => {
  let values: Map<string, string>;
  let toggleClass: ReturnType<typeof vi.fn>;
  let setMeta: ReturnType<typeof vi.fn>;
  let rootStyle: { colorScheme?: string };

  beforeEach(() => {
    values = new Map();
    toggleClass = vi.fn();
    setMeta = vi.fn();
    rootStyle = {};
    vi.stubGlobal("window", {
      localStorage: {
        getItem: vi.fn((key: string) => values.get(key) ?? null),
        setItem: vi.fn((key: string, value: string) => values.set(key, value)),
      },
    });
    vi.stubGlobal("document", {
      documentElement: {
        classList: { toggle: toggleClass },
        style: rootStyle,
      },
      querySelector: vi.fn(() => ({ setAttribute: setMeta })),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("defaults to light when no preference exists", () => {
    expect(readTheme()).toBe("light");
  });

  it("accepts only supported saved theme values", () => {
    values.set(THEME_STORAGE_KEY, "dark");
    expect(readTheme()).toBe("dark");
    values.set(THEME_STORAGE_KEY, "system");
    expect(readTheme()).toBe("light");
    expect(readTheme("dark")).toBe("dark");
  });

  it("persists the selected mode using the existing theme key", () => {
    saveTheme("dark");
    expect(values.get(THEME_STORAGE_KEY)).toBe("dark");
  });

  it("provides state and action labels in all four supported languages", () => {
    expect(Object.keys(themeText).sort()).toEqual(["en", "lo", "th", "vi"]);
    for (const copy of Object.values(themeText)) {
      expect(copy.dark).toBeTruthy();
      expect(copy.light).toBeTruthy();
      expect(copy.label).toBeTruthy();
      expect(copy.enable).toBeTruthy();
      expect(copy.disable).toBeTruthy();
    }
    expect(themeText.lo.dark).toBe("ໂໝດມືດ");
    expect(themeText.th.dark).toBe("โหมดมืด");
    expect(themeText.en.dark).toBe("Dark");
    expect(themeText.vi.dark).toBe("Tối");
  });

  it("does not throw when localStorage is blocked", () => {
    vi.stubGlobal("window", {
      localStorage: {
        getItem: () => {
          throw new Error("storage denied");
        },
        setItem: () => {
          throw new Error("storage denied");
        },
      },
    });
    expect(readTheme()).toBe("light");
    expect(() => saveTheme("dark")).not.toThrow();
  });

  it("is safe to read and save during server rendering without window", () => {
    vi.stubGlobal("window", undefined);
    expect(readTheme()).toBe("light");
    expect(() => saveTheme("dark")).not.toThrow();
  });

  it("updates the root class, native color scheme and PWA theme color", () => {
    applyTheme("dark");
    expect(toggleClass).toHaveBeenCalledWith("dark", true);
    expect(rootStyle.colorScheme).toBe("dark");
    expect(setMeta).toHaveBeenCalledWith("content", THEME_COLORS.dark);

    applyTheme("light");
    expect(toggleClass).toHaveBeenLastCalledWith("dark", false);
    expect(setMeta).toHaveBeenLastCalledWith("content", THEME_COLORS.light);
  });
});
