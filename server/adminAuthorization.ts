import type { Request } from "express";
import type {
  AdminPermission,
  PermissionUser,
} from "../shared/adminPermissions";
import { hasAdminPermission } from "../shared/adminPermissions";

/** Reject foreign origins for cookie-backed staging mutations, before parsing. */
export function localAdminMutationOriginAllowed(req: Request): boolean {
  if (process.env.MARKETMATE_AUTH_PROVIDER !== "username-password") return true;
  const configured = process.env.MARKETMATE_PUBLIC_ORIGIN;
  if (!configured) return false;
  try {
    const origin = new URL(configured);
    return (
      origin.protocol === "https:" &&
      origin.origin === configured &&
      !origin.username &&
      !origin.password &&
      origin.pathname === "/" &&
      !origin.search &&
      !origin.hash &&
      req.get("Origin") === configured
    );
  } catch {
    return false;
  }
}

/** Local mode cannot inherit grants from legacy role rows or gateway identities. */
export function adminPermissionAllowed(
  user: PermissionUser,
  permission: AdminPermission | AdminPermission[]
): boolean {
  if (
    process.env.MARKETMATE_AUTH_PROVIDER === "username-password" &&
    !user.localAdmin
  )
    return false;
  return (Array.isArray(permission) ? permission : [permission]).some(item =>
    hasAdminPermission(user, item)
  );
}
