import { COOKIE_NAME } from "@shared/const";
import type { Category } from "@shared/shop";
import type { Language } from "@shared/i18n";

export type AdminProduct = {
  id: string;
  names: Record<Language, string>;
  descriptions: Record<Language, string>;
  category: Category;
  prices: [number, number, number, number];
  imageKey: string | null;
  image: string | null;
  color: string;
  bestSeller: boolean;
  newArrival: boolean;
  published: boolean;
  revision?: number;
  isSample?: boolean;
  createdAt: string;
  updatedAt: string;
};
export type ProductInput = Pick<
  AdminProduct,
  | "names"
  | "descriptions"
  | "category"
  | "prices"
  | "imageKey"
  | "color"
  | "bestSeller"
  | "newArrival"
  | "published"
>;

export class AdminApiError extends Error {
  constructor(
    public status: number,
    public code: string
  ) {
    super(code);
  }
}

export async function adminApi<T>(
  url: string,
  init: RequestInit = {}
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.method && init.method !== "GET")
    headers.set("X-LoomLink-Admin", "1");
  try {
    const prefix = `${COOKIE_NAME}=`;
    const pair = sessionStorage
      .getItem("manus-cookie")
      ?.split(";")
      .find(s => s.trim().startsWith(prefix));
    const token = pair?.trim().slice(prefix.length);
    if (token) headers.set("Authorization", `Bearer ${token}`);
  } catch {
    /* Cookie authentication still works when storage is unavailable. */
  }
  const response = await fetch(url, {
    ...init,
    headers,
    credentials: "include",
  });
  if (!response.ok) {
    const body = await response.json().catch(() => ({}));
    throw new AdminApiError(
      response.status,
      typeof body.error === "string" ? body.error : "REQUEST_FAILED"
    );
  }
  return response.status === 204 ? (undefined as T) : response.json();
}
