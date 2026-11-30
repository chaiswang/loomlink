#!/usr/bin/env node
import { createRequire } from "node:module";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  ".."
);
const outputPath = process.argv[2];
if (!outputPath) {
  console.error("Usage: node scripts/bundle-static-demo.mjs <output.js>");
  process.exit(2);
}

const require = createRequire(path.join(projectRoot, "package.json"));
const esbuild = require("esbuild");
const sourcePath = path.join(projectRoot, "client/src/staticDemo.tsx");
const source = await fs.readFile(sourcePath, "utf8");
const result = await esbuild.build({
  stdin: {
    contents: source,
    resolveDir: path.join(projectRoot, "client/src"),
    sourcefile: "staticDemo.tsx",
    loader: "tsx",
  },
  bundle: true,
  write: false,
  minify: true,
  format: "iife",
  target: ["es2022"],
  jsx: "automatic",
  // The exporter inlines dist/public's complete stylesheet separately.
  loader: { ".css": "empty" },
  alias: {
    "@": path.join(projectRoot, "client/src"),
    "@shared": path.join(projectRoot, "shared"),
  },
  define: {
    "process.env.NODE_ENV": '"production"',
    "import.meta.env": '{"VITE_WHATSAPP_NUMBER":""}',
  },
});

await fs.mkdir(path.dirname(path.resolve(outputPath)), { recursive: true });
await fs.writeFile(path.resolve(outputPath), result.outputFiles[0].contents);
console.log(
  `Standalone demo JS compiled: ${result.outputFiles[0].contents.length} bytes`
);
