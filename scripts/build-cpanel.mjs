import { execFileSync } from "node:child_process";
import { access, cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "production");
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const run = (command, args, cwd = root) =>
  execFileSync(command, args, { cwd, stdio: "inherit" });

console.log(
  "Preparing the tracked-ready production/ app root only; no upload, deploy, restart, or database operation."
);
run("pnpm", ["exec", "vite", "build"]);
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
const runtimeDependencies = Object.fromEntries(
  runtimeDependencyNames.map(name => {
    const listed = JSON.parse(
      execFileSync("pnpm", ["list", name, "--depth", "-1", "--json"], {
        cwd: root,
        encoding: "utf8",
      })
    )[0];
    const descriptor =
      listed?.dependencies?.[name] ?? listed?.devDependencies?.[name];
    if (!descriptor?.version)
      throw new Error(`Unable to determine locked runtime version for ${name}`);
    return [name, descriptor.version];
  })
);
const runtimePackage = {
  name: "marketmate-cpanel-runtime",
  version: pkg.version,
  license: pkg.license,
  private: true,
  type: "commonjs",
  packageManager: undefined,
  engines: { node: ">=22.12.0" },
  scripts: { start: "node app.js", "check:env": "node check-env.cjs" },
  dependencies: runtimeDependencies,
};
await writeFile(
  path.join(output, "package.json"),
  JSON.stringify(runtimePackage, null, 2) + "\n"
);
run(
  "npm",
  ["install", "--package-lock-only", "--omit=dev", "--no-audit", "--no-fund"],
  output
);
for (const name of ["app.js", "check-env.cjs", "environment.example"]) {
  await cp(path.join(root, "deploy", "cpanel", name), path.join(output, name));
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
  "Prepared locally. NOT deployed. Requires hosting capability checks, supported OAuth/storage credentials, data migration planning, and explicit owner authorization before activation. No .env or node_modules are included.\n"
);
console.log(`cPanel Application Manager root prepared: ${output}`);
console.log(
  "Point Application Manager at this folder, select Node.js 22.12+, startup app.js, then enable npm dependencies on the target host. No migration, seed, role grant or deployment is included."
);
