export const ADMIN_PERMISSIONS = [
  "orders.view",
  "orders.manage",
  "products.view",
  "products.create",
  "products.edit",
  "products.delete",
  "users.view",
  "users.create",
  "users.edit",
  "users.delete",
] as const;
export type AdminPermission = (typeof ADMIN_PERMISSIONS)[number];
export interface LocalAdminIdentity {
  username: string;
  isSuperAdmin: boolean;
  permissions: AdminPermission[];
  mustChangePassword: boolean;
}
export interface PermissionUser {
  role: "user" | "staff" | "admin";
  localAdmin?: LocalAdminIdentity;
}
export const SUPER_ADMIN_USERNAME = "ztcpszw1_mangostorelao";

/** Legacy roles keep their behavior; local identities never inherit role grants. */
export function hasAdminPermission(
  user: PermissionUser | null | undefined,
  permission: AdminPermission
): boolean {
  if (!user) return false;
  if (user.localAdmin) {
    if (user.localAdmin.mustChangePassword) return false;
    return (
      user.localAdmin.isSuperAdmin ||
      user.localAdmin.permissions.includes(permission)
    );
  }
  return (
    user.role === "admin" ||
    (user.role === "staff" && permission.startsWith("orders."))
  );
}
export function validPermissions(value: unknown): value is AdminPermission[] {
  return (
    Array.isArray(value) &&
    value.length <= ADMIN_PERMISSIONS.length &&
    new Set(value).size === value.length &&
    value.every(item => ADMIN_PERMISSIONS.includes(item as AdminPermission)) &&
    value.every(
      item =>
        item.endsWith(".view") || value.includes(`${item.split(".")[0]}.view`)
    )
  );
}
