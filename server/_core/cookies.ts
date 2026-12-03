import type { CookieOptions, Request } from "express";
import { getServerBasePath } from "./basePath";

export function getSessionCookieOptions(_req: Request): CookieOptions {
  // Preview is public HTTPS in a cross-site frame even when the upstream request is HTTP.
  const basePath = getServerBasePath();
  return {
    httpOnly: true,
    path: basePath ? `${basePath}/` : "/",
    sameSite: "none",
    secure: true,
  };
}
