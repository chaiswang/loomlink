import { describe, expect, it } from "vitest";
import { publicPlatformConfig, publicPlatformScript } from "./publicConfig";

const firebaseStageEnv = {
  MANUS_PROJECT_ID: "manus-public-id",
  MANUS_OAUTH_PORTAL_URL: "https://oauth.example.invalid",
  MANUS_API_URL: "https://api.example.invalid",
  MANUS_API_BROWSER_KEY: "browser-key",
  MARKETMATE_BASE_PATH: "/marketmate-stage2",
  MARKETMATE_AUTH_PROVIDER: "firebase-password",
  FIREBASE_PROJECT_ID: "marketmate-stage",
  FIREBASE_API_KEY: "public-web-key",
  FIREBASE_WEB_API_KEY: "public-web-key",
  FIREBASE_AUTH_DOMAIN: "marketmate-stage.firebaseapp.com",
  FIREBASE_WEB_APP_ID: "1:123:web:abc",
  FIREBASE_CLIENT_EMAIL: "firebase-admin@example.invalid",
  FIREBASE_PRIVATE_KEY: "PRIVATE_KEY_MUST_NOT_REACH_BROWSER",
};

describe("public Firebase auth configuration", () => {
  it("exposes only the public Web config in the explicit staging password mode", () => {
    const config = publicPlatformConfig(firebaseStageEnv);
    expect(config.authProvider).toBe("firebase-password");
    expect(config.firebase).toEqual({
      apiKey: "public-web-key",
      authDomain: "marketmate-stage.firebaseapp.com",
      projectId: "marketmate-stage",
      appId: "1:123:web:abc",
    });
    const serialized = JSON.stringify(config);
    expect(serialized).not.toContain(firebaseStageEnv.FIREBASE_CLIENT_EMAIL);
    expect(serialized).not.toContain(firebaseStageEnv.FIREBASE_PRIVATE_KEY);
  });

  it("does not enable Firebase mode outside the staging base path", () => {
    const config = publicPlatformConfig({
      ...firebaseStageEnv,
      MARKETMATE_BASE_PATH: "/",
    });
    expect(config.authProvider).toBe("manus");
    expect(config.firebase).toBeNull();
    expect(JSON.stringify(config)).not.toContain(
      firebaseStageEnv.FIREBASE_WEB_API_KEY
    );
  });

  it("keeps Firebase selected but reports incomplete public fields as empty, never OAuth fallback", () => {
    const config = publicPlatformConfig({
      MARKETMATE_BASE_PATH: "/marketmate-stage2",
      MARKETMATE_AUTH_PROVIDER: "firebase-password",
    });
    expect(config.authProvider).toBe("firebase-password");
    expect(config.firebase).toEqual({
      apiKey: "",
      authDomain: "",
      projectId: "",
      appId: "",
    });
  });

  it("escapes HTML-sensitive characters in the inline runtime config", () => {
    const script = publicPlatformScript({
      MANUS_PROJECT_ID: "<script>",
      MARKETMATE_BASE_PATH: "/marketmate-stage2",
      MARKETMATE_AUTH_PROVIDER: "firebase-password",
      FIREBASE_WEB_API_KEY: "<public>",
    });
    expect(script).not.toContain("<script>");
    expect(script).toContain("\\u003cscript>");
  });
});
