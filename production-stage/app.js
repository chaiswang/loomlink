"use strict";

// This file is copied into a package with type: commonjs; the backend stays ESM.
// Do not point Passenger at this source-template directory.
process.chdir(__dirname);
process.env.NODE_ENV = "production";
process.env.MARKETMATE_BASE_PATH = "/marketmate-stage2";
require("dotenv").config({
  path: require("node:path").join(__dirname, ".env"),
  quiet: true,
});
const { validateEnvironment } = require("./check-env.cjs");
const errors = validateEnvironment();
if (errors.length) {
  console.error(
    "MarketMate configuration incomplete; run node check-env.cjs.\n" +
      errors.join("\n")
  );
  process.exit(1);
}
// The cPanel package explicitly opts in. Manus Preview does not use this wrapper.
process.env.MARKETMATE_EXTERNAL_STORAGE_PROXY = "1";
import("./dist/index.js").catch(() => {
  console.error(
    "MarketMate failed to load. Check production dependencies and server logs."
  );
  process.exit(1);
});
