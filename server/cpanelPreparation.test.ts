import { createRequire } from "node:module";
import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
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

  it("keeps a separate stage package and explicit path-prefix configuration", () => {
    const buildScript = fs.readFileSync(
      path.join(root, "scripts/build-cpanel.mjs"),
      "utf8"
    );
    const bootstrap = fs.readFileSync(
      path.join(root, "deploy/cpanel/app.js"),
      "utf8"
    );
    expect(buildScript).toContain('"production-stage"');
    expect(buildScript).toContain('"/marketmate-stage2/"');
    expect(buildScript).toContain("production/ is not modified");
    expect(buildScript).toContain('"db:migrate:staging"');
    expect(bootstrap).toContain('process.env.MARKETMATE_BASE_PATH ||= "/"');
    expect(fs.readFileSync(path.join(root, ".gitignore"), "utf8")).toContain(
      "!production-stage/dist/**"
    );
  });

  it("ships an isolated stage artifact with matching manifest aliases and prefixed PWA assets", () => {
    const stageRoot = path.join(root, "production-stage");
    const publicRoot = path.join(stageRoot, "dist/public");
    const manifest = JSON.parse(
      fs.readFileSync(path.join(publicRoot, "manifest.json"), "utf8")
    );
    const alias = JSON.parse(
      fs.readFileSync(path.join(publicRoot, "manifest.webmanifest"), "utf8")
    );
    const html = fs.readFileSync(path.join(publicRoot, "index.html"), "utf8");
    const packageJson = JSON.parse(
      fs.readFileSync(path.join(stageRoot, "package.json"), "utf8")
    );
    const mainBundleName = fs
      .readdirSync(path.join(publicRoot, "assets"))
      .find(name => /^index-.*\.js$/.test(name));

    expect(alias).toEqual(manifest);
    expect(mainBundleName).toBeTruthy();
    expect(
      fs.readFileSync(path.join(publicRoot, "assets", mainBundleName!), "utf8")
    ).not.toMatch(/^[\t ]+$/m);
    expect(manifest).toMatchObject({
      id: "/marketmate-stage2/",
      start_url: "/marketmate-stage2/",
      scope: "/marketmate-stage2/",
      display: "standalone",
    });
    expect(
      manifest.icons.every((icon: { src: string }) =>
        icon.src.startsWith("/marketmate-stage2/brand/")
      )
    ).toBe(true);
    expect(html).toContain('href="/marketmate-stage2/manifest.json"');
    expect(html).toContain('src="/marketmate-stage2/api/platform/config.js"');
    expect(packageJson.scripts["db:migrate:staging"]).toBe(
      "node migrate-staging.cjs"
    );
    expect(fs.readFileSync(path.join(stageRoot, "app.js"), "utf8")).toContain(
      'process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";'
    );
    expect(fs.existsSync(path.join(stageRoot, "migrate-staging.cjs"))).toBe(
      true
    );
    expect(fs.existsSync(path.join(stageRoot, "node_modules"))).toBe(false);
  });

  it("refuses production-like database tokens and requires exact staging-name confirmation without leaking URL credentials", () => {
    const runner = path.join(root, "deploy/cpanel/migrate-staging.cjs");
    const secret = "MIGRATION_TEST_SECRET_DO_NOT_PRINT";
    const refused = spawnSync(process.execPath, [runner], {
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: `mysql://user:${secret}@127.0.0.1/marketmate_prod`,
      },
    });
    expect(refused.status).toBe(1);
    expect(`${refused.stdout}${refused.stderr}`).toContain(
      "must not contain a production-like token"
    );
    expect(`${refused.stdout}${refused.stderr}`).not.toContain(secret);

    const compoundProductionName = "marketmate_prodbackup_stage2";
    const compoundRefused = spawnSync(
      process.execPath,
      [runner, `--confirm-staging=${compoundProductionName}`],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          DATABASE_URL: `mysql://user:${secret}@127.0.0.1/${compoundProductionName}`,
        },
      }
    );
    expect(compoundRefused.status).toBe(1);
    expect(`${compoundRefused.stdout}${compoundRefused.stderr}`).toContain(
      "production-like token"
    );
    expect(`${compoundRefused.stdout}${compoundRefused.stderr}`).not.toContain(
      secret
    );

    const unconfirmed = spawnSync(process.execPath, [runner], {
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: `mysql://user:${secret}@127.0.0.1/marketmate_stage2`,
      },
    });
    expect(unconfirmed.status).toBe(1);
    expect(`${unconfirmed.stdout}${unconfirmed.stderr}`).toContain(
      "--confirm-staging=<exact_database_name>"
    );
    expect(`${unconfirmed.stdout}${unconfirmed.stderr}`).not.toContain(secret);

    const wrongConfirmation = spawnSync(
      process.execPath,
      [runner, "--confirm-staging=marketmate_other_stage"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          DATABASE_URL: `mysql://user:${secret}@127.0.0.1/marketmate_stage2`,
        },
      }
    );
    expect(wrongConfirmation.status).toBe(1);
    expect(`${wrongConfirmation.stdout}${wrongConfirmation.stderr}`).toContain(
      "does not match DATABASE_URL"
    );
    expect(
      `${wrongConfirmation.stdout}${wrongConfirmation.stderr}`
    ).not.toContain(secret);
  });
});
