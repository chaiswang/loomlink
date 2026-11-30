"use strict";

const requiredNames = [
  "DATABASE_URL",
  "MANUS_PROJECT_ID",
  "MANUS_JWT_SECRET",
  "MANUS_OAUTH_PORTAL_URL",
  "MANUS_OAUTH_API_URL",
  "MANUS_API_URL",
  "MANUS_API_KEY",
];

function validateEnvironment(
  env = process.env,
  nodeVersion = process.versions.node
) {
  const errors = [];
  const [major, minor] = nodeVersion.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 12))
    errors.push("Node.js >=22.12.0 is required");
  for (const name of requiredNames) {
    if (!env[name]?.trim()) errors.push(`${name}: missing`);
  }
  for (const name of [
    "MANUS_OAUTH_PORTAL_URL",
    "MANUS_OAUTH_API_URL",
    "MANUS_API_URL",
  ]) {
    if (!env[name]?.trim()) continue;
    try {
      const url = new URL(env[name]);
      if (url.protocol !== "https:" || url.username || url.password)
        throw new Error();
    } catch {
      errors.push(
        `${name}: expected an HTTPS URL without embedded credentials`
      );
    }
  }
  if (env.DATABASE_URL?.trim()) {
    try {
      const url = new URL(env.DATABASE_URL);
      if (url.protocol !== "mysql:" || !url.hostname || !url.pathname.slice(1))
        throw new Error();
    } catch {
      errors.push(
        "DATABASE_URL: expected a MySQL connection URL with a database name"
      );
    }
  }
  if (
    env.PORT &&
    (!/^\d+$/.test(env.PORT) ||
      Number(env.PORT) < 1 ||
      Number(env.PORT) > 65535)
  ) {
    errors.push(
      "PORT: expected an integer between 1 and 65535; normally leave unset for Passenger"
    );
  }
  return errors;
}

module.exports = { requiredNames, validateEnvironment };

if (require.main === module) {
  require("dotenv").config({
    path: require("node:path").join(__dirname, ".env"),
    quiet: true,
  });
  const errors = validateEnvironment();
  if (errors.length) {
    console.error(
      "cPanel configuration incomplete; values are not shown:\n" +
        errors.join("\n")
    );
    process.exitCode = 1;
  } else {
    console.log(
      "Required environment names/formats are present. Connectivity, OAuth redirects, schema/data, and storage permissions are NOT verified. No network requests or database writes performed."
    );
  }
}
