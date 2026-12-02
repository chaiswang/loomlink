export type Theme = "light" | "dark";
export const THEME_STORAGE_KEY = "theme";
export const THEME_COLORS: Record<Theme, string> = {
  light: "#0B5D57",
  dark: "#101C20",
};

export function readTheme(defaultTheme: Theme = "light"): Theme {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : defaultTheme;
  } catch {
    // SSR, private browsing or disabled storage must not break the app.
    return defaultTheme;
  }
}

export function saveTheme(theme: Theme): void {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Keep the selected mode in React memory even when persistence is unavailable.
  }
}

export function applyTheme(theme: Theme): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
  document.documentElement.style.colorScheme = theme;
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[theme]);
}
