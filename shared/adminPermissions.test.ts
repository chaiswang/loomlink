import { describe, expect, it } from "vitest";
import {
  ADMIN_PERMISSIONS,
  hasAdminPermission,
  validPermissions,
  type PermissionUser,
  type AdminPermission,
} from "./adminPermissions";
const local = (permissions: AdminPermission[], extra = {}): PermissionUser => ({
  role: "admin",
  localAdmin: {
    username: "test-only",
    isSuperAdmin: false,
    permissions,
    mustChangePassword: false,
    ...extra,
  },
});
describe("local admin permission boundaries", () => {
  it("never inherits admin/staff role grants for local identities", () => {
    const reader = local(["orders.view"]);
    expect(hasAdminPermission(reader, "orders.view")).toBe(true);
    for (const permission of ADMIN_PERMISSIONS.filter(p => p !== "orders.view"))
      expect(hasAdminPermission(reader, permission)).toBe(false);
  });
  it("gates temporary-password sessions even for Super Admin", () => {
    for (const permission of ADMIN_PERMISSIONS) {
      expect(
        hasAdminPermission(local([], { isSuperAdmin: true }), permission)
      ).toBe(true);
      expect(
        hasAdminPermission(
          local([], { isSuperAdmin: true, mustChangePassword: true }),
          permission
        )
      ).toBe(false);
    }
  });
  it("preserves legacy roles and rejects anonymous users", () => {
    expect(hasAdminPermission({ role: "staff" }, "orders.manage")).toBe(true);
    expect(hasAdminPermission({ role: "staff" }, "products.create")).toBe(
      false
    );
    expect(hasAdminPermission({ role: "admin" }, "users.edit")).toBe(true);
    expect(hasAdminPermission(null, "orders.view")).toBe(false);
  });
  it("requires view alongside mutations and refuses duplicates/unknown permissions", () => {
    expect(validPermissions(["orders.manage"])).toBe(false);
    expect(validPermissions(["orders.view", "orders.manage"])).toBe(true);
    expect(validPermissions(["users.view", "users.create"])).toBe(true);
    expect(validPermissions(["users.view", "users.view"])).toBe(false);
    expect(validPermissions(["superadmin"])).toBe(false);
    expect(validPermissions([])).toBe(true);
  });
});
