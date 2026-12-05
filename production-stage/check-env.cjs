"use strict";

const STAGING_BASE_PATH = "/marketmate-stage2";
const requiredNames = [
  "DATABASE_URL",
  "MANUS_PROJECT_ID",
  "MANUS_JWT_SECRET",
  "MANUS_OAUTH_PORTAL_URL",
  "MANUS_OAUTH_API_URL",
  "MANUS_API_URL",
  "MANUS_API_KEY",
];
const commonNames = [
  "DATABASE_URL",
  "MANUS_PROJECT_ID",
  "MANUS_JWT_SECRET",
  "MANUS_API_URL",
  "MANUS_API_KEY",
];
const firebaseNames = [
  "FIREBASE_PROJECT_ID",
  "FIREBASE_CLIENT_EMAIL",
  "FIREBASE_PRIVATE_KEY",
  "FIREBASE_WEB_API_KEY",
  "FIREBASE_AUTH_DOMAIN",
  "FIREBASE_WEB_APP_ID",
  "MARKETMATE_PUBLIC_ORIGIN",
];

function validateEnvironment(
  env = process.env,
  nodeVersion = process.versions.node
) {
  const errors = [];
  const [major, minor] = nodeVersion.split(".").map(Number);
  if (major < 22 || (major === 22 && minor < 12))
    errors.push("Node.js >=22.12.0 is required");

  const provider = env.MARKETMATE_AUTH_PROVIDER?.trim() || "manus";
  if (
    !new Set(["manus", "firebase-password", "username-password"]).has(provider)
  ) {
    errors.push(
      "MARKETMATE_AUTH_PROVIDER: expected manus, firebase-password or username-password"
    );
  }
  for (const name of commonNames) {
    if (!env[name]?.trim()) errors.push(`${name}: missing`);
  }

  if (provider === "firebase-password") {
    if (env.MARKETMATE_BASE_PATH !== STAGING_BASE_PATH) {
      errors.push(
        "MARKETMATE_AUTH_PROVIDER: firebase-password is allowed only at /marketmate-stage2"
      );
    }
    for (const name of firebaseNames) {
      if (!env[name]?.trim()) errors.push(`${name}: missing`);
    }
    if (
      env.FIREBASE_CLIENT_EMAIL?.trim() &&
      !env.FIREBASE_CLIENT_EMAIL.includes("@")
    )
      errors.push("FIREBASE_CLIENT_EMAIL: expected a service-account email");
    if (
      env.FIREBASE_PRIVATE_KEY?.trim() &&
      !/^-----BEGIN PRIVATE KEY-----[\s\S]*-----END PRIVATE KEY-----\s*$/.test(
        env.FIREBASE_PRIVATE_KEY.replace(/\\n/g, "\n").trim()
      )
    ) {
      errors.push("FIREBASE_PRIVATE_KEY: expected a PEM private key");
    }
    if (
      env.FIREBASE_AUTH_DOMAIN?.trim() &&
      !/^[A-Za-z0-9.-]+(?::\d+)?$/.test(env.FIREBASE_AUTH_DOMAIN.trim())
    ) {
      errors.push(
        "FIREBASE_AUTH_DOMAIN: expected a host name without a URL path"
      );
    }
    if (env.MARKETMATE_PUBLIC_ORIGIN?.trim()) {
      try {
        const origin = new URL(env.MARKETMATE_PUBLIC_ORIGIN);
        if (
          origin.protocol !== "https:" ||
          origin.origin !== env.MARKETMATE_PUBLIC_ORIGIN ||
          origin.username ||
          origin.password ||
          origin.pathname !== "/" ||
          origin.search ||
          origin.hash
        )
          throw new Error();
      } catch {
        errors.push(
          "MARKETMATE_PUBLIC_ORIGIN: expected an HTTPS origin without path or credentials"
        );
      }
    }
  } else if (provider === "username-password") {
    if (env.MARKETMATE_BASE_PATH !== STAGING_BASE_PATH)
      errors.push(
        "MARKETMATE_AUTH_PROVIDER: username-password is allowed only at /marketmate-stage2"
      );
    for (const name of ["APP_ADMIN_SESSION_SECRET", "APP_ADMIN_SETUP_TOKEN"]) {
      if (!env[name] || env[name].length < 32)
        errors.push(
          `${name}: requires at least 32 characters; use an independent random secret`
        );
    }
    if (
      env.APP_ADMIN_SESSION_SECRET &&
      env.APP_ADMIN_SESSION_SECRET === env.APP_ADMIN_SETUP_TOKEN
    )
      errors.push(
        "APP_ADMIN_SETUP_TOKEN: must differ from session signing secret"
      );
    try {
      const origin = new URL(env.MARKETMATE_PUBLIC_ORIGIN || "");
      if (
        origin.protocol !== "https:" ||
        origin.origin !== env.MARKETMATE_PUBLIC_ORIGIN ||
        origin.username ||
        origin.password ||
        origin.pathname !== "/" ||
        origin.search ||
        origin.hash
      )
        throw new Error();
    } catch {
      errors.push(
        "MARKETMATE_PUBLIC_ORIGIN: expected an HTTPS origin without path or credentials"
      );
    }
    try {
      for (const name of [
        "DATABASE_URL",
        ...(env.DRIZZLE_DATABASE_URL ? ["DRIZZLE_DATABASE_URL"] : []),
      ]) {
        const url = new URL(env[name] || "");
        if (
          url.protocol !== "mysql:" ||
          !url.hostname ||
          decodeURIComponent(url.pathname.slice(1)) !==
            "ztcpszw1_marketmate_stage"
        )
          throw new Error();
        const dbPassword = decodeURIComponent(url.password);
        if (
          dbPassword &&
          (dbPassword === env.APP_ADMIN_SESSION_SECRET ||
            dbPassword === env.APP_ADMIN_SETUP_TOKEN)
        )
          errors.push(
            "APP_ADMIN_SESSION_SECRET/APP_ADMIN_SETUP_TOKEN: must not reuse the database password"
          );
      }
    } catch {
      errors.push(
        "DATABASE_URL: username-password requires exact Stage 2 database ztcpszw1_marketmate_stage (including any Drizzle alias)"
      );
    }
    if (
      env.MANUS_JWT_SECRET &&
      [env.APP_ADMIN_SESSION_SECRET, env.APP_ADMIN_SETUP_TOKEN].includes(
        env.MANUS_JWT_SECRET
      )
    )
      errors.push(
        "APP_ADMIN_SESSION_SECRET/APP_ADMIN_SETUP_TOKEN: must not reuse MANUS_JWT_SECRET"
      );
    const targets = [env.MARKETMATE_DEPLOYMENT_TARGET, env.MARKETMATE_ENV]
      .filter(Boolean)
      .join(" ")
      .toLowerCase()
      .split(/[^a-z0-9]+/);
    if (
      targets.some(
        token => token.startsWith("prod") || /^(live|main)\d*$/.test(token)
      )
    )
      errors.push(
        "MARKETMATE_DEPLOYMENT_TARGET/MARKETMATE_ENV: local admin is not allowed on a production target"
      );
  } else {
    for (const name of ["MANUS_OAUTH_PORTAL_URL", "MANUS_OAUTH_API_URL"]) {
      if (!env[name]?.trim()) errors.push(`${name}: missing`);
    }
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
      "Required environment names/formats are present. Provider enablement, connectivity, account provisioning, database contents, and storage permissions are NOT verified. No network requests or database writes performed."
    );
  }
}
