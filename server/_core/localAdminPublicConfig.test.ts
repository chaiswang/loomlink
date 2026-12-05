import { describe, expect, it } from "vitest";
import { publicPlatformConfig, publicPlatformScript } from "./publicConfig";

const localStageEnv = {
  MANUS_PROJECT_ID: "safe-project-id",
  MARKETMATE_BASE_PATH: "/marketmate-stage2",
  MARKETMATE_AUTH_PROVIDER: "username-password",
  APP_ADMIN_SESSION_SECRET: "server-session-secret-must-not-be-public-123456",
  APP_ADMIN_SETUP_TOKEN: "one-time-setup-secret-must-not-be-public-123456",
  DATABASE_URL: "mysql://user:database-secret@db.invalid/ztcpszw1_marketmate_stage",
  MARKETMATE_PUBLIC_ORIGIN: "https://marketmate.example",
};

describe("public local-auth runtime config", () => {
  it("exposes only the safe username-password provider at the exact Stage2 base path", () => {
    const config = publicPlatformConfig(localStageEnv);
    expect(config.authProvider).toBe("username-password");
    expect(config.firebase).toBeNull();
    const serialized = JSON.stringify(config);
    for (const secret of [
      localStageEnv.APP_ADMIN_SESSION_SECRET,
      localStageEnv.APP_ADMIN_SETUP_TOKEN,
      localStageEnv.DATABASE_URL,
      "database-secret",
    ]) expect(serialized).not.toContain(secret);
  });

  it("fails closed instead of falling back to OAuth outside Stage2", () => {
    expect(() => publicPlatformConfig({
      ...localStageEnv,
      MARKETMATE_BASE_PATH: "/",
    })).toThrow(/only permitted at \/marketmate-stage2/);
  });

  it("uses the same normalized base-path semantics as server auth dispatch", () => {
    expect(publicPlatformConfig({
      ...localStageEnv,
      MARKETMATE_BASE_PATH: "/marketmate-stage2/",
    }).authProvider).toBe("username-password");
  });

  it("keeps public script escaping and never injects setup-token or session-secret fields", () => {
    const script = publicPlatformScript({
      ...localStageEnv,
      MANUS_PROJECT_ID: "<not-html>",
    });
    expect(script).toContain("username-password");
    expect(script).not.toContain("APP_ADMIN_SETUP_TOKEN");
    expect(script).not.toContain(localStageEnv.APP_ADMIN_SETUP_TOKEN);
    expect(script).not.toContain(localStageEnv.APP_ADMIN_SESSION_SECRET);
    expect(script).toContain("\\u003cnot-html>");
  });
});
