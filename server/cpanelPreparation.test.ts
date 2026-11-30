import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const { validateEnvironment, requiredNames } = createRequire(import.meta.url)(
  path.join(root, "deploy/cpanel/check-env.cjs")
) as {
  validateEnvironment: (
    env: NodeJS.ProcessEnv,
    nodeVersion?: string
  ) => string[];
  requiredNames: string[];
};
const valid = {
  DATABASE_URL: "mysql://test:password-not-real@127.0.0.1:1/test",
  MANUS_PROJECT_ID: "test-only-project",
  MANUS_JWT_SECRET: "test-only-secret",
  MANUS_OAUTH_PORTAL_URL: "https://oauth.example.invalid",
  MANUS_OAUTH_API_URL: "https://oauth-api.example.invalid",
  MANUS_API_URL: "https://api.example.invalid",
  MANUS_API_KEY: "test-only-api-key",
};

describe("cPanel preparation safety", () => {
  it("validates names/formats without requiring a network or a real database", () => {
    expect(validateEnvironment(valid, "22.12.0")).toEqual([]);
    expect(validateEnvironment(valid, "24.0.0")).toEqual([]);
    expect(validateEnvironment(valid, "22.11.0")).toContain(
      "Node.js >=22.12.0 is required"
    );
    expect(validateEnvironment({}, "22.12.0")).toHaveLength(
      requiredNames.length
    );
  });
  it("does not expose invalid secret values in errors", () => {
    const errors = validateEnvironment(
      {
        ...valid,
        DATABASE_URL: "SECRET-WRONG-DSN",
        MANUS_API_URL: "http://user:SECRET@host",
        PORT: "socket-or-secret",
      },
      "22.12.0"
    );
    expect(errors).toHaveLength(3);
    expect(errors.join("\n")).not.toContain("SECRET");
    expect(errors.join("\n")).not.toContain("socket-or-secret");
  });
  it("allows only a no-op cPanel task, no copy/build/restart target", () => {
    const yaml = fs.readFileSync(path.join(root, ".cpanel.yml"), "utf8");
    const tasks = yaml.split("\n").filter(line => /^\s+- /.test(line));
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toMatch(/- \/bin\/echo /);
    expect(tasks[0]).not.toContain("/home/");
  });
  it("keeps production serving out of dev-only Vite and makes external storage opt-in", () => {
    const bootstrap = fs.readFileSync(
      path.join(root, "server/_core/index.ts"),
      "utf8"
    );
    expect(bootstrap).toContain('import { serveStatic } from "./static"');
    expect(bootstrap).toContain('await import("./vite")');
    expect(bootstrap).toContain(
      'process.env.MARKETMATE_EXTERNAL_STORAGE_PROXY === "1"'
    );
    const staticSource = fs.readFileSync(
      path.join(root, "server/_core/static.ts"),
      "utf8"
    );
    expect(staticSource).not.toContain('from "vite"');
    expect(staticSource).toContain('dotfiles: "deny"');
    expect(staticSource).toContain('"manifest.json"');
    expect(staticSource).toContain(
      'res.setHeader("Cache-Control", "no-cache")'
    );
  });
  it("keeps the cPanel dist tree in Git without unignoring root build outputs", () => {
    const ignore = fs.readFileSync(path.join(root, ".gitignore"), "utf8");
    expect(ignore.split("\n")).toContain("dist/");
    expect(ignore.split("\n")).toContain("!production/dist/");
    expect(ignore.split("\n")).toContain("!production/dist/**");
    expect(ignore.split("\n")).toContain("**/node_modules");
    expect(ignore.split("\n")).toContain(".env");
  });
});
