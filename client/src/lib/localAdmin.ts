import { ADMIN_PERMISSIONS, type AdminPermission } from "@shared/adminPermissions";
import { appPath, APP_BASE_PATH } from "./appPath";

export const LOCAL_ADMIN_BASE_PATH = "/marketmate-stage2/";
export const LOCAL_ADMIN_PROVIDER = "username-password" as const;

export interface LocalAdminRuntimeConfig {
  authProvider?: string;
}

export interface LocalAdminStatus {
  setupRequired: boolean;
  username: string;
}

export interface LocalAdminLoginResult {
  ok: true;
  mustChangePassword: boolean;
}

export interface LocalAdminAccount {
  id: string | number;
  username: string;
  name: string | null;
  isSuperAdmin: boolean;
  permissions: AdminPermission[];
  mustChangePassword: boolean;
  disabled: boolean;
  lastSignedIn: string | null;
}

export interface LocalAdminAccountInput {
  username: string;
  name: string;
  password: string;
  permissions?: AdminPermission[];
  isSuperAdmin?: boolean;
}

export type LocalAdminErrorCode =
  | "INVALID_CREDENTIALS"
  | "RATE_LIMITED"
  | "AUTHENTICATION_UNAVAILABLE"
  | "CSRF_REQUIRED"
  | "SETUP_CLOSED"
  | "INVALID_INPUT"
  | "USERNAME_TAKEN"
  | "PERMISSION_DENIED"
  | "SELF_DELETE_FORBIDDEN"
  | "LAST_SUPER_ADMIN"
  | "PASSWORD_CHANGE_REQUIRED"
  | string;

export class LocalAdminApiError extends Error {
  constructor(
    readonly code: LocalAdminErrorCode,
    readonly status: number
  ) {
    super(code);
    this.name = "LocalAdminApiError";
  }
}

/** True only for the explicitly configured Stage 2 deployment. */
export function isLocalAdminClientMode(
  config: LocalAdminRuntimeConfig | undefined = runtimeConfig(),
  basePath: string = APP_BASE_PATH
): boolean {
  return (
    config?.authProvider === LOCAL_ADMIN_PROVIDER &&
    basePath === LOCAL_ADMIN_BASE_PATH
  );
}

function runtimeConfig(): LocalAdminRuntimeConfig | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as Window & { __MANUS_CONFIG__?: LocalAdminRuntimeConfig })
    .__MANUS_CONFIG__;
}

function endpoint(path: string): string {
  return appPath(path);
}

async function responseJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorCode(body: unknown, status: number): LocalAdminErrorCode {
  if (
    body &&
    typeof body === "object" &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  if (status === 429) return "RATE_LIMITED";
  if (status === 403) return "PERMISSION_DENIED";
  if (status === 401) return "INVALID_CREDENTIALS";
  return "AUTHENTICATION_UNAVAILABLE";
}

async function checkedJson<T>(response: Response): Promise<T> {
  const body = await responseJson(response);
  if (!response.ok) throw new LocalAdminApiError(errorCode(body, response.status), response.status);
  return body as T;
}

async function getCsrfToken(): Promise<string> {
  const response = await fetch(endpoint("/api/auth/local/csrf"), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "X-MarketMate-Auth": "1",
    },
  });
  const body = await checkedJson<{ csrfToken?: unknown }>(response);
  if (typeof body?.csrfToken !== "string" || !body.csrfToken) {
    throw new LocalAdminApiError("CSRF_REQUIRED", response.status);
  }
  return body.csrfToken;
}

async function localMutation<T>(
  path: string,
  method: "POST" | "PATCH" | "DELETE",
  body?: unknown
): Promise<T> {
  const csrfToken = await getCsrfToken();
  const headers = new Headers({
    Accept: "application/json",
    "X-MarketMate-Auth": "1",
    "X-CSRF-Token": csrfToken,
  });
  const options: RequestInit = {
    method,
    credentials: "include",
    cache: "no-store",
    headers,
  };
  if (body !== undefined) {
    headers.set("Content-Type", "application/json");
    options.body = JSON.stringify(body);
  }
  const response = await fetch(endpoint(path), options);
  if (response.status === 204) return undefined as T;
  return checkedJson<T>(response);
}

export async function fetchLocalAdminStatus(): Promise<LocalAdminStatus> {
  const response = await fetch(endpoint("/api/auth/local/status"), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "X-MarketMate-Auth": "1",
    },
  });
  return checkedJson<LocalAdminStatus>(response);
}

export function loginLocalAdmin(
  username: string,
  password: string
): Promise<LocalAdminLoginResult> {
  return localMutation("/api/auth/local/login", "POST", { username, password });
}

export function setupLocalAdmin(
  setupToken: string,
  password: string
): Promise<{ ok: true }> {
  return localMutation("/api/auth/local/setup", "POST", { setupToken, password });
}

export function changeLocalAdminPassword(
  currentPassword: string,
  password: string
): Promise<{ ok: true }> {
  return localMutation("/api/auth/local/change-password", "POST", {
    currentPassword,
    password,
  });
}

export function logoutLocalAdmin(): Promise<void> {
  return localMutation("/api/auth/local/logout", "POST");
}

export async function fetchLocalAdminUsers(search = ""): Promise<{ accounts: LocalAdminAccount[] }> {
  const query = search.trim()
    ? `?search=${encodeURIComponent(search.trim())}`
    : "";
  const response = await fetch(endpoint(`/api/admin/users${query}`), {
    method: "GET",
    credentials: "include",
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "X-MarketMate-Auth": "1",
    },
  });
  return checkedJson<{ accounts: LocalAdminAccount[] }>(response);
}

export function createLocalAdminUser(
  account: LocalAdminAccountInput
): Promise<{ account: LocalAdminAccount }> {
  return localMutation("/api/admin/users", "POST", account);
}

export type LocalAdminAccountPatch = Partial<
  Pick<LocalAdminAccount, "name" | "permissions" | "isSuperAdmin">
> & { password?: string };

export function updateLocalAdminUser(
  id: string | number,
  patch: LocalAdminAccountPatch
): Promise<{ account: LocalAdminAccount }> {
  return localMutation(
    `/api/admin/users/${encodeURIComponent(String(id))}`,
    "PATCH",
    patch
  );
}

export function deactivateLocalAdminUser(id: string | number): Promise<void> {
  return localMutation(
    `/api/admin/users/${encodeURIComponent(String(id))}`,
    "DELETE"
  );
}

export function isAdminPermission(value: string): value is AdminPermission {
  return ADMIN_PERMISSIONS.includes(value as AdminPermission);
}
