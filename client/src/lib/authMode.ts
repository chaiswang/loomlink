import { APP_BASE_PATH } from "./appPath";

/** Provider detection must not pull an unused authentication SDK into Admin. */
export function isFirebasePasswordClientMode(
  config: { authProvider?: string } | undefined = typeof window === "undefined"
    ? undefined
    : window.__MANUS_CONFIG__,
  basePath: string = APP_BASE_PATH
): boolean {
  return (
    basePath === "/marketmate-stage2/" &&
    config?.authProvider === "firebase-password"
  );
}
