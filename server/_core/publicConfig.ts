import { normalizeServerBasePath } from "./basePath";

// Only browser-safe values may reach the client. Never serialize process.env.
const STAGING_BASE_PATH = "/marketmate-stage2";

export function publicPlatformConfig(env: NodeJS.ProcessEnv = process.env) {
  const firebasePasswordMode =
    env.MARKETMATE_BASE_PATH === STAGING_BASE_PATH &&
    env.MARKETMATE_AUTH_PROVIDER === "firebase-password";
  const localAdminPasswordMode =
    env.MARKETMATE_AUTH_PROVIDER === "username-password";
  const normalizedBasePath = normalizeServerBasePath(env.MARKETMATE_BASE_PATH);
  if (
    localAdminPasswordMode &&
    normalizedBasePath !== STAGING_BASE_PATH
  ) {
    throw new Error(
      "username-password authentication is only permitted at /marketmate-stage2",
    );
  }
  const firebase = firebasePasswordMode
    ? {
        apiKey: env.FIREBASE_WEB_API_KEY ?? "",
        authDomain: env.FIREBASE_AUTH_DOMAIN ?? "",
        projectId: env.FIREBASE_PROJECT_ID ?? "",
        appId: env.FIREBASE_WEB_APP_ID ?? "",
      }
    : null;

  return {
    projectId: env.MANUS_PROJECT_ID ?? "",
    oauthPortalUrl: env.MANUS_OAUTH_PORTAL_URL ?? "",
    apiUrl: env.MANUS_API_URL ?? "",
    apiBrowserKey: env.MANUS_API_BROWSER_KEY ?? "",
    authProvider: localAdminPasswordMode
      ? "username-password"
      : firebasePasswordMode
        ? "firebase-password"
        : "manus",
    firebase,
  } as const;
}

export function publicPlatformScript(
  env: NodeJS.ProcessEnv = process.env
): string {
  const json = JSON.stringify(publicPlatformConfig(env)).replaceAll(
    "<",
    "\\u003c"
  );
  return `window.__MANUS_CONFIG__=${json};`;
}
