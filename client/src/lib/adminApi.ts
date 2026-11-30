import { COOKIE_NAME } from "@shared/const";
import type { Language } from "@shared/i18n";
import type {
  AccountRole,
  AdminOrder,
  FulfillmentState,
  OrderSales,
  PaymentState,
  StaffAccount,
} from "@shared/orders";
import type { Category } from "@shared/shop";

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

export type AdminOrdersResponse = {
  orders: AdminOrder[];
  sales: OrderSales;
  page: number;
  hasMore: boolean;
};
export type AdminOrderFilters = {
  search: string;
  payment: PaymentState | "";
  fulfillment: FulfillmentState | "";
  page: number;
};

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

const jsonRequest = (method: "POST" | "PATCH", body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export function fetchAdminOrders(filters: AdminOrderFilters) {
  const query = new URLSearchParams({
    search: filters.search,
    payment: filters.payment,
    fulfillment: filters.fulfillment,
    page: String(filters.page),
  });
  return adminApi<AdminOrdersResponse>(`/api/admin/orders?${query}`);
}

export function fetchAdminOrder(id: string) {
  return adminApi<{ order: AdminOrder }>(
    `/api/admin/orders/${encodeURIComponent(id)}`
  );
}

export function reviewAdminPayment(
  id: string,
  decision: "verified" | "rejected",
  note: string
) {
  return adminApi<{ order: AdminOrder }>(
    `/api/admin/orders/${encodeURIComponent(id)}/payment`,
    jsonRequest("POST", { decision, note })
  );
}

export function updateAdminFulfillment(
  id: string,
  state: FulfillmentState,
  note?: string
) {
  return adminApi<{ order: AdminOrder }>(
    `/api/admin/orders/${encodeURIComponent(id)}/fulfillment`,
    jsonRequest("POST", { state, ...(note ? { note } : {}) })
  );
}

export function updateAdminShipping(
  id: string,
  shippingLak: number | null,
  note?: string
) {
  return adminApi<{ order: AdminOrder }>(
    `/api/admin/orders/${encodeURIComponent(id)}/shipping`,
    jsonRequest("PATCH", {
      shippingLak,
      ...(note ? { note } : {}),
    })
  );
}

export function fetchAdminStaff(search: string) {
  const query = new URLSearchParams({ search });
  return adminApi<{ accounts: StaffAccount[] }>(`/api/admin/staff?${query}`);
}

export function updateAdminStaffRole(id: number, role: AccountRole) {
  return adminApi<{ account: StaffAccount }>(
    `/api/admin/staff/${encodeURIComponent(String(id))}`,
    jsonRequest("PATCH", { role })
  );
}
