import { execFileSync } from "node:child_process";
import { cp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const output = path.join(root, "build", "cpanel-production");
const pkg = JSON.parse(await readFile(path.join(root, "package.json"), "utf8"));
const run = (command, args) =>
  execFileSync(command, args, { cwd: root, stdio: "inherit" });

console.log(
  "Preparing local cPanel artifact only; no push, upload, deploy, restart, or database operation."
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
// Keep dependency declarations identical so the source pnpm lockfile stays valid.
// Development tools are declared but NOT installed by --prod --frozen-lockfile.
const runtimePackage = {
  ...pkg,
  private: true,
  type: "commonjs",
  engines: { node: ">=22.12.0" },
  scripts: { start: "node app.js", "check:env": "node check-env.cjs" },
};
await writeFile(
  path.join(output, "package.json"),
  JSON.stringify(runtimePackage, null, 2) + "\n"
);
for (const name of ["pnpm-lock.yaml", "pnpm-workspace.yaml", "patches"]) {
  await cp(path.join(root, name), path.join(output, name), { recursive: true });
}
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
console.log(`cPanel package prepared: ${output}`);
console.log(
  "Install target-OS dependencies later with pnpm@10.18.0 install --prod --frozen-lockfile. No migration, seed, role grant or deployment is included."
);
