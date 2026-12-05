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
  it("requires Firebase secrets and public config only when explicitly selected on staging", () => {
    const firebaseOnly: NodeJS.ProcessEnv = {
      ...valid,
      MARKETMATE_AUTH_PROVIDER: "firebase-password",
      MARKETMATE_BASE_PATH: "/marketmate-stage2",
      MARKETMATE_PUBLIC_ORIGIN: "https://marketmate.la",
      FIREBASE_PROJECT_ID: "marketmate-stage",
      FIREBASE_CLIENT_EMAIL: "firebase-admin@example.invalid",
      FIREBASE_PRIVATE_KEY:
        "-----BEGIN PRIVATE KEY-----\\nfake-key\\n-----END PRIVATE KEY-----",
      FIREBASE_WEB_API_KEY: "public-web-key",
      FIREBASE_AUTH_DOMAIN: "marketmate-stage.firebaseapp.com",
      FIREBASE_WEB_APP_ID: "1:123:web:abc",
    };
    delete firebaseOnly.MANUS_OAUTH_PORTAL_URL;
    delete firebaseOnly.MANUS_OAUTH_API_URL;
    expect(validateEnvironment(firebaseOnly, "22.12.0")).toEqual([]);
    expect(
      validateEnvironment(
        { ...firebaseOnly, MARKETMATE_BASE_PATH: "/" },
        "22.12.0"
      )
    ).toContain(
      "MARKETMATE_AUTH_PROVIDER: firebase-password is allowed only at /marketmate-stage2"
    );
    expect(
      validateEnvironment(
        { ...firebaseOnly, MARKETMATE_PUBLIC_ORIGIN: "http://marketmate.la" },
        "22.12.0"
      )
    ).toContain(
      "MARKETMATE_PUBLIC_ORIGIN: expected an HTTPS origin without path or credentials"
    );
  });
  it("requires independent local auth secrets, HTTPS origin and a staging database only", () => {
    const local: NodeJS.ProcessEnv = {
      ...valid,
      DATABASE_URL: "mysql://unit:fake@127.0.0.1:1/ztcpszw1_marketmate_stage",
      MARKETMATE_AUTH_PROVIDER: "username-password",
      MARKETMATE_BASE_PATH: "/marketmate-stage2",
      MARKETMATE_PUBLIC_ORIGIN: "https://marketmate.la",
      APP_ADMIN_SESSION_SECRET: "s".repeat(40),
      APP_ADMIN_SETUP_TOKEN: "t".repeat(40),
    };
    delete local.MANUS_OAUTH_API_URL;
    delete local.MANUS_OAUTH_PORTAL_URL;
    expect(validateEnvironment(local, "22.12.0")).toEqual([]);
    expect(
      validateEnvironment({ ...local, MARKETMATE_BASE_PATH: "/" }, "22.12.0")
    ).toContain(
      "MARKETMATE_AUTH_PROVIDER: username-password is allowed only at /marketmate-stage2"
    );
    expect(
      validateEnvironment(
        {
          ...local,
          DATABASE_URL: "mysql://unit:fake@127.0.0.1/marketmate_prod_stage",
        },
        "22.12.0"
      )
    ).toContain(
      "DATABASE_URL: username-password requires exact Stage 2 database ztcpszw1_marketmate_stage (including any Drizzle alias)"
    );
    expect(
      validateEnvironment(
        { ...local, APP_ADMIN_SETUP_TOKEN: local.APP_ADMIN_SESSION_SECRET },
        "22.12.0"
      )
    ).toContain(
      "APP_ADMIN_SETUP_TOKEN: must differ from session signing secret"
    );
    const errors = validateEnvironment(
      {
        ...local,
        APP_ADMIN_SESSION_SECRET: "SHORT_SECRET",
        MARKETMATE_PUBLIC_ORIGIN: "http://marketmate.la",
      },
      "22.12.0"
    );
    expect(errors.join("\n")).not.toContain("SHORT_SECRET");
    expect(errors.length).toBe(2);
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
  it("limits the existing cPanel task to a guarded stage2 Passenger restart", () => {
    const yaml = fs.readFileSync(path.join(root, ".cpanel.yml"), "utf8");
    const tasks = yaml.split("\n").filter(line => /^\s+- /.test(line));
    expect(tasks).toHaveLength(1);
    expect(tasks[0]).toBe("    - |");
    expect(yaml).toContain(
      "APP_ROOT=/home/ztcpszw1/repositories/loomlink/production-stage"
    );
    expect(yaml).toContain('test "$(pwd -P)" = "$APP_ROOT"');
    expect(yaml).toContain("touch tmp/restart.txt");
    expect(yaml).toContain("test ! -L tmp/restart.txt");
    expect(yaml).not.toMatch(
      /(?:pnpm|npm) (?:run|ci|install)|\brsync\b|\bcp\s+-|db:migrate|db:seed/
    );
    expect(yaml).not.toMatch(/APP_ROOT=.*\/production\s/);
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
    expect(buildScript).toContain('"auth:provision-firebase"');
    expect(buildScript).toContain(
      'if (staging) runtimeDependencyNames.push("firebase-admin")'
    );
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
    expect(packageJson.scripts["auth:provision-firebase"]).toBe(
      "node provision-firebase-user.cjs"
    );
    expect(packageJson.dependencies["firebase-admin"]).toBeTruthy();
    expect(fs.readFileSync(path.join(stageRoot, "app.js"), "utf8")).toContain(
      'process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";'
    );
    expect(fs.existsSync(path.join(stageRoot, "migrate-staging.cjs"))).toBe(
      true
    );
    expect(
      fs.existsSync(path.join(stageRoot, "provision-firebase-user.cjs"))
    ).toBe(true);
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

  it("overlays the local admin migration only in the staging artifact", () => {
    const rootJournal = JSON.parse(
      fs.readFileSync(path.join(root, "drizzle/meta/_journal.json"), "utf8")
    );
    const stageJournal = JSON.parse(
      fs.readFileSync(
        path.join(root, "production-stage/drizzle/meta/_journal.json"),
        "utf8"
      )
    );
    expect(
      rootJournal.entries.some(
        (entry: { tag: string }) => entry.tag === "0003_local_admin"
      )
    ).toBe(false);
    expect(stageJournal.entries.at(-1).tag).toBe("0003_local_admin");
    expect(
      fs.existsSync(
        path.join(root, "production-stage/drizzle/0003_local_admin.sql")
      )
    ).toBe(true);
    expect(
      fs.existsSync(path.join(root, "production/drizzle/0003_local_admin.sql"))
    ).toBe(false);
  });
  it("fails Firebase UID provisioning closed without exact staging and explicit account/role arguments", () => {
    const runner = path.join(root, "deploy/cpanel/provision-firebase-user.cjs");
    const secret = "FIREBASE_PROVISION_TEST_SECRET_DO_NOT_PRINT";
    const missingArgs = spawnSync(process.execPath, [runner], {
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: `mysql://user:${secret}@db/marketmate_stage`,
      },
    });
    expect(missingArgs.status).toBe(1);
    expect(`${missingArgs.stdout}${missingArgs.stderr}`).toContain(
      "--confirm-staging=<exact_database_name>"
    );
    expect(`${missingArgs.stdout}${missingArgs.stderr}`).not.toContain(secret);

    const baseArgs = [
      runner,
      "--confirm-staging=marketmate_stage",
      "--email=owner@example.invalid",
      "--role=admin",
    ];
    const wrongMount = spawnSync(process.execPath, baseArgs, {
      encoding: "utf8",
      env: {
        ...process.env,
        DATABASE_URL: `mysql://user:${secret}@db/marketmate_stage`,
        MARKETMATE_AUTH_PROVIDER: "firebase-password",
        MARKETMATE_BASE_PATH: "/",
      },
    });
    expect(wrongMount.status).toBe(1);
    expect(`${wrongMount.stdout}${wrongMount.stderr}`).toContain(
      "must be enabled on /marketmate-stage2 only"
    );
    expect(`${wrongMount.stdout}${wrongMount.stderr}`).not.toContain(secret);

    const productionLike = spawnSync(
      process.execPath,
      [
        runner,
        "--confirm-staging=marketmate_prodbackup_stage",
        "--email=owner@example.invalid",
        "--role=admin",
      ],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          DATABASE_URL: `mysql://user:${secret}@db/marketmate_prodbackup_stage`,
          MARKETMATE_AUTH_PROVIDER: "firebase-password",
          MARKETMATE_BASE_PATH: "/marketmate-stage2",
          FIREBASE_PROJECT_ID: "test-project",
          FIREBASE_CLIENT_EMAIL: "firebase-admin@example.invalid",
          FIREBASE_PRIVATE_KEY:
            "-----BEGIN PRIVATE KEY-----\\nfake-key\\n-----END PRIVATE KEY-----",
        },
      }
    );
    expect(productionLike.status).toBe(1);
    expect(`${productionLike.stdout}${productionLike.stderr}`).toContain(
      "database name is not an approved staging name"
    );
    expect(`${productionLike.stdout}${productionLike.stderr}`).not.toContain(
      secret
    );

    const safeStagingEnv: NodeJS.ProcessEnv = {
      ...process.env,
      DATABASE_URL: `mysql://user:${secret}@db/marketmate_stage`,
      MARKETMATE_AUTH_PROVIDER: "firebase-password",
      MARKETMATE_BASE_PATH: "/marketmate-stage2",
      FIREBASE_PROJECT_ID: "test-project",
      FIREBASE_CLIENT_EMAIL: "firebase-admin@example.invalid",
      FIREBASE_PRIVATE_KEY:
        "-----BEGIN PRIVATE KEY-----\\nfake-key\\n-----END PRIVATE KEY-----",
    };
    const wrongConfirmation = spawnSync(
      process.execPath,
      [
        runner,
        "--confirm-staging=marketmate_other_stage",
        "--email=owner@example.invalid",
        "--role=admin",
      ],
      { encoding: "utf8", env: safeStagingEnv }
    );
    expect(wrongConfirmation.status).toBe(1);
    expect(`${wrongConfirmation.stdout}${wrongConfirmation.stderr}`).toContain(
      "exact staging database confirmation does not match"
    );
    expect(
      `${wrongConfirmation.stdout}${wrongConfirmation.stderr}`
    ).not.toContain(secret);

    const invalidRole = spawnSync(
      process.execPath,
      [
        runner,
        "--confirm-staging=marketmate_stage",
        "--email=owner@example.invalid",
        "--role=owner",
      ],
      { encoding: "utf8", env: safeStagingEnv }
    );
    expect(invalidRole.status).toBe(1);
    expect(`${invalidRole.stdout}${invalidRole.stderr}`).toContain(
      "explicit admin or staff role"
    );
    expect(`${invalidRole.stdout}${invalidRole.stderr}`).not.toContain(secret);
  });
});
