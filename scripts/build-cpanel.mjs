import { execFileSync } from "node:child_process";
import {
  access,
  cp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const staging = process.argv.includes("--staging");
const appBasePath = staging ? "/marketmate-stage2/" : "/";
const output = path.join(root, staging ? "production-stage" : "production");
const existingStageLock = staging
  ? await readFile(path.join(output, "package-lock.json"), "utf8").catch(
      error => {
        if (error.code === "ENOENT") return null;
        throw error;
      }
    )
  : null;
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const run = (command, args, cwd = root) =>
  execFileSync(command, args, { cwd, stdio: "inherit" });

console.log(
  staging
    ? `Preparing isolated staging package at ${output} with base ${appBasePath}; production/ is not modified.`
    : "Preparing the tracked-ready production/ app root only; no upload, deploy, restart, or database operation."
);
run("pnpm", [
  "exec",
  "vite",
  "build",
  ...(staging ? ["--base", appBasePath] : []),
]);
await rm(output, { recursive: true, force: true });
await mkdir(path.join(output, "dist"), { recursive: true });
await cp(
  path.join(root, "dist", "public"),
  path.join(output, "dist", "public"),
  { recursive: true }
);
// On cPanel these paths must go to Express, never a stale build-time config file.
await rm(path.join(output, "dist", "public", "api"), {
  recursive: true,
  force: true,
});
await rm(path.join(output, "dist", "public", "__manus__"), {
  recursive: true,
  force: true,
});
await rm(path.join(output, "dist", "public", ".gitkeep"), { force: true });

if (staging) {
  const publicDir = path.join(output, "dist", "public");
  // Vite embeds RTL CSS in JS template literals with whitespace-only lines.
  // Trim only horizontal whitespace on otherwise-empty lines; this is CSS-neutral.
  const assetsDir = path.join(publicDir, "assets");
  for (const name of await readdir(assetsDir)) {
    if (name.endsWith(".css")) {
      const cssPath = path.join(assetsDir, name);
      const css = await readFile(cssPath, "utf8");
      // Stage 2 uses device fonts; do not request external font families on slow links.
      await writeFile(
        cssPath,
        css.replace(
          /@import\s*(?:url\([^;]*fonts\.googleapis\.com[^;]*\)|["'][^"']*fonts\.googleapis\.com[^"']*["'])[^;]*;/g,
          ""
        )
      );
      continue;
    }
    if (!name.endsWith(".js")) continue;
    const assetPath = path.join(assetsDir, name);
    const asset = await readFile(assetPath, "utf8");
    await writeFile(assetPath, asset.replace(/^[\t ]+$/gm, ""));
  }

  for (const name of ["manifest.json", "manifest.webmanifest"]) {
    const manifest = JSON.parse(
      await readFile(path.join(publicDir, name), "utf8")
    );
    manifest.id = appBasePath;
    manifest.start_url = appBasePath;
    manifest.scope = appBasePath;
    manifest.icons = manifest.icons.map(icon => ({
      ...icon,
      src: icon.src.startsWith("/")
        ? `${appBasePath}${icon.src.replace(/^\/+/, "")}`
        : icon.src,
    }));
    await writeFile(
      path.join(publicDir, name),
      `${JSON.stringify(manifest, null, 2)}\n`
    );
  }

  const indexPath = path.join(publicDir, "index.html");
  let html = await readFile(indexPath, "utf8");
  const prefixAttribute = (source, attribute, pathname) =>
    source.replaceAll(
      `${attribute}="${pathname}`,
      `${attribute}="${appBasePath}${pathname.replace(/^\/+/, "")}`
    );
  html = prefixAttribute(html, "href", "/manifest.json");
  html = prefixAttribute(html, "href", "/brand/");
  html = prefixAttribute(html, "src", "/brand/");
  html = prefixAttribute(html, "src", "/api/platform/config.js");
  html = html
    .replace(
      /<link\b[^>]*href=["']https:\/\/fonts\.(?:googleapis|gstatic)\.com[^>]*>/g,
      ""
    )
    .replace(/^[\t ]+$/gm, "");
  await writeFile(indexPath, html);

  const offlinePath = path.join(publicDir, "offline.html");
  let offline = await readFile(offlinePath, "utf8");
  offline = prefixAttribute(offline, "src", "/brand/");
  offline = prefixAttribute(offline, "href", "/");
  await writeFile(offlinePath, offline);

  await writeFile(
    path.join(output, "STAGING-BASE-PATH.txt"),
    `This package is built only for ${appBasePath}. Application URL and PWA scope must stay on this prefix. Do not use it as the production root package.\n`
  );
}

for (const name of [
  "index.html",
  "manifest.json",
  "manifest.webmanifest",
  "service-worker.js",
]) {
  await access(path.join(output, "dist", "public", name));
}

const result = await build({
  absWorkingDir: root,
  entryPoints: ["server/_core/index.ts"],
  outfile: path.join(output, "dist", "index.js"),
  platform: "node",
  target: "node22.12",
  packages: "external",
  bundle: true,
  format: "esm",
  define: { "process.env.NODE_ENV": '"production"' },
  metafile: true,
});
const imports = Object.values(result.metafile.outputs).flatMap(item =>
  item.imports.map(item => item.path)
);
if (
  imports.some(name =>
    /^(?:vite|@vitejs\/|@tailwindcss\/|@builder\.io\/)/.test(name)
  )
) {
  throw new Error(
    "cPanel runtime unexpectedly includes dev-only build dependencies"
  );
}
await writeFile(
  path.join(output, "dist", "package.json"),
  '{"type":"module"}\n'
);
// Passenger runs the CommonJS bootstrap; Express/backend bundle is a nested ESM package.
// Keep only packages that remain external in the server bundle. cPanel Application
// Manager uses npm, so generate an npm lockfile for reproducible host installation.
const runtimeDependencyNames = [
  "@trpc/server",
  "axios",
  "cookie",
  "dotenv",
  "drizzle-orm",
  "express",
  "jose",
  "mysql2",
  "sharp",
  "superjson",
  "zod",
];
if (staging) runtimeDependencyNames.push("firebase-admin");
const runtimeDependencies = Object.fromEntries(
  await Promise.all(
    runtimeDependencyNames.map(async name => {
      // Use the installed direct dependency, not a CLI listing that may omit it.
      const descriptor = JSON.parse(
        await readFile(
          path.join(root, "node_modules", name, "package.json"),
          "utf8"
        )
      );
      if (
        descriptor.name !== name ||
        typeof descriptor.version !== "string" ||
        !/^\d+\.\d+\.\d+(?:[-+][A-Za-z0-9.-]+)?$/.test(descriptor.version)
      )
        throw new Error(
          `Unable to determine installed runtime version for ${name}`
        );
      return [name, descriptor.version];
    })
  )
);
const runtimePackage = {
  name: staging
    ? "marketmate-cpanel-staging-runtime"
    : "marketmate-cpanel-runtime",
  version: pkg.version,
  license: pkg.license,
  private: true,
  type: "commonjs",
  packageManager: undefined,
  engines: { node: ">=22.12.0" },
  scripts: {
    start: "node app.js",
    "check:env": "node check-env.cjs",
    ...(staging
      ? {
          "db:migrate:staging": "node migrate-staging.cjs",
          "auth:provision-firebase": "node provision-firebase-user.cjs",
        }
      : {}),
  },
  dependencies: runtimeDependencies,
};
await writeFile(
  path.join(output, "package.json"),
  JSON.stringify(runtimePackage, null, 2) + "\n"
);
if (existingStageLock) {
  const lockedDependencies =
    JSON.parse(existingStageLock).packages?.[""]?.dependencies;
  const sameDependencies =
    lockedDependencies &&
    Object.keys(lockedDependencies).length ===
      Object.keys(runtimeDependencies).length &&
    Object.entries(runtimeDependencies).every(
      ([name, version]) => lockedDependencies[name] === version
    );
  // Retain the reviewed transitive versions when this is an app-only Stage 2 rebuild.
  if (sameDependencies)
    await writeFile(path.join(output, "package-lock.json"), existingStageLock);
}
run(
  "npm",
  ["install", "--package-lock-only", "--omit=dev", "--no-audit", "--no-fund"],
  output
);
for (const name of ["app.js", "check-env.cjs", "environment.example"]) {
  await cp(path.join(root, "deploy", "cpanel", name), path.join(output, name));
}
if (staging) {
  const bootstrapPath = path.join(output, "app.js");
  let bootstrap = await readFile(bootstrapPath, "utf8");
  const rootDefault = 'process.env.MARKETMATE_BASE_PATH ||= "/";';
  if (!bootstrap.includes(rootDefault))
    throw new Error("cPanel bootstrap base-path marker is missing");
  bootstrap = bootstrap.replace(
    rootDefault,
    'process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";'
  );
  await writeFile(bootstrapPath, bootstrap);
  await cp(
    path.join(root, "deploy/cpanel/migrate-staging.cjs"),
    path.join(output, "migrate-staging.cjs")
  );
  await cp(
    path.join(root, "deploy/cpanel/provision-firebase-user.cjs"),
    path.join(output, "provision-firebase-user.cjs")
  );
  await cp(path.join(root, "drizzle"), path.join(output, "drizzle"), {
    recursive: true,
  });
  // Local admin tables are additive but belong ONLY to the staging journal.
  // The root/production migration history deliberately stays unchanged.
  const localTag = "0003_local_admin";
  await cp(
    path.join(root, "drizzle/staging", `${localTag}.sql`),
    path.join(output, "drizzle", `${localTag}.sql`)
  );
  await rm(path.join(output, "drizzle/staging"), {
    recursive: true,
    force: true,
  });
  const journalPath = path.join(output, "drizzle/meta/_journal.json");
  const journal = JSON.parse(await readFile(journalPath, "utf8"));
  if (journal.entries.some(entry => entry.tag === localTag))
    throw new Error("Local admin migration must not appear in root journal");
  journal.entries.push({
    idx: journal.entries.length,
    version: "5",
    when: 1796446800000,
    tag: localTag,
    breakpoints: true,
  });
  await writeFile(journalPath, JSON.stringify(journal, null, 2) + "\n");
}
await cp(
  path.join(root, "docs", "cpanel-deployment.md"),
  path.join(output, "CPANEL-SETUP.md")
);
await mkdir(path.join(output, "public"), { recursive: true });
await writeFile(
  path.join(output, "public", "README.txt"),
  "Intentionally empty Passenger public directory. Requests are served by Express from dist/public. Do not copy repository source or .env here.\n"
);
await writeFile(
  path.join(output, "PREPARATION-ONLY.txt"),
  staging
    ? "Staging package only. This does not change the production root. Username/password is opt-in: review docs, independent signing/setup secrets, the app URL and target staging database before migration or restart. Firebase remains an alternative only when explicitly selected. The migration runner requires exact staging-name confirmation; independently verify database isolation in cPanel. Local admin migration creates a one-time setup lock, never a user/account/password. No seed, admin grant, order or payment report is included. NOT deployed.\n"
    : "Prepared locally. NOT deployed. Requires hosting capability checks, supported OAuth/storage credentials, data migration planning, and explicit owner authorization before activation. No .env or node_modules are included.\n"
);
console.log(`cPanel Application Manager root prepared: ${output}`);
console.log(
  staging
    ? `Staging only: URL path ${appBasePath}; guarded schema migration is manual; no restart, deploy, seed, admin grant or database write was performed.`
    : "Point Application Manager at this folder, select Node.js 22.12+, startup app.js, then enable npm dependencies on the target host. No migration, seed, role grant or deployment is included."
);
