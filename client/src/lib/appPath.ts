import {
  COOKIE_NAME,
  OAUTH_STATE_COOKIE,
  scopedCookieName,
} from "@shared/const";

export function normalizeAppBasePath(value: string): string {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "/") return "/";
  const clean = trimmed.replace(/^\/+|\/+$/g, "");
  if (
    !clean ||
    clean
      .split("/")
      .some(
        part =>
          part === "." || part === ".." || !/^[A-Za-z0-9._~-]+$/.test(part)
      )
  )
    throw new Error("Invalid application base path");
  return `/${clean}/`;
}

export const APP_BASE_PATH = normalizeAppBasePath(import.meta.env.BASE_URL);
export const APP_SESSION_COOKIE = scopedCookieName(COOKIE_NAME, APP_BASE_PATH);
export const APP_OAUTH_STATE_COOKIE = scopedCookieName(
  OAUTH_STATE_COOKIE,
  APP_BASE_PATH
);

export function createAppPath(basePath: string) {
  const base = normalizeAppBasePath(basePath);
  return (path = "/") => {
    if (/^(?:[a-z][a-z\d+.-]*:|\/\/|#)/i.test(path)) return path;
    const suffix = path.replace(/^\/+/, "");
    return suffix ? `${base}${suffix}` : base;
  };
}

export const appPath = createAppPath(APP_BASE_PATH);
