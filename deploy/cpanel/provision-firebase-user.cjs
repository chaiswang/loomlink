"use strict";

const { createHash } = require("node:crypto");
const STAGING_BASE_PATH = "/marketmate-stage2";
const ADMIN_APP_NAME = "marketmate-firebase-password-marketmate-stage2";

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

function parseArguments(args) {
  const options = {};
  for (const arg of args) {
    const match = /^--(confirm-staging|email|role)=(.+)$/.exec(arg);
    if (!match || options[match[1]]) return null;
    options[match[1]] = match[2];
  }
  if (
    Object.keys(options).length !== 3 ||
    !options["confirm-staging"] ||
    !options.email ||
    !options.role
  )
    return null;
  return options;
}

function getConfirmedDatabase(connectionString, confirmation) {
  let url;
  try {
    url = new URL(connectionString);
  } catch {
    throw new Error("DATABASE_URL is invalid");
  }
  if (url.protocol !== "mysql:" || !url.hostname) {
    throw new Error("DATABASE_URL must point to MySQL");
  }
  let database;
  try {
    database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch {
    throw new Error("database name is invalid");
  }
  const tokens = database.toLowerCase().split(/[_-]+/);
  const hasStage = tokens.some(token =>
    /^(?:stage|staging|test)\d*$/.test(token)
  );
  const hasProduction = tokens.some(
    token =>
      (token.startsWith("prod") && !/^products?$/.test(token)) ||
      /^(?:live|main)\d*$/.test(token)
  );
  if (!hasStage || hasProduction) {
    throw new Error("database name is not an approved staging name");
  }
  if (confirmation !== database) {
    throw new Error("exact staging database confirmation does not match");
  }
  return database;
}

function firebaseOpenId(projectId, uid) {
  const digest = createHash("sha256")
    .update("marketmate/firebase-user-openid/v1\0", "utf8")
    .update(projectId, "utf8")
    .update("\0", "utf8")
    .update(uid, "utf8")
    .digest("hex")
    .slice(0, 48);
  return `firebase:${digest}`;
}

async function main() {
  const args = parseArguments(process.argv.slice(2));
  if (!args) {
    return fail(
      "Refusing provisioning: pass exactly --confirm-staging=<exact_database_name> --email=<verified_firebase_email> --role=admin|staff after independently verifying this is the staging database. No account or role was changed."
    );
  }

  if (
    process.env.MARKETMATE_AUTH_PROVIDER !== "firebase-password" ||
    process.env.MARKETMATE_BASE_PATH !== STAGING_BASE_PATH
  ) {
    return fail(
      "Refusing provisioning: Firebase password mode must be enabled on /marketmate-stage2 only. No account or role was changed."
    );
  }

  const connectionString = process.env.DATABASE_URL;
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim();
  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL?.trim();
  const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (
    !connectionString ||
    !projectId ||
    !clientEmail ||
    !clientEmail.includes("@") ||
    !privateKey?.trim() ||
    !/^-----BEGIN PRIVATE KEY-----[\s\S]*-----END PRIVATE KEY-----\s*$/.test(
      privateKey.trim()
    )
  ) {
    return fail(
      "Refusing provisioning: staging database and Firebase Admin configuration are incomplete. No values are displayed and no account or role was changed."
    );
  }
  const email = args.email.trim().toLowerCase();
  if (
    email.length > 320 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !["admin", "staff"].includes(args.role)
  ) {
    return fail(
      "Refusing provisioning: supply a valid email and explicit admin or staff role. No account or role was changed."
    );
  }

  let targetDatabase;
  try {
    targetDatabase = getConfirmedDatabase(
      connectionString,
      args["confirm-staging"]
    );
  } catch (error) {
    return fail(
      `Refusing provisioning: ${error.message}. No account or role was changed.`
    );
  }

  const mysql = require("mysql2/promise");
  const { cert, initializeApp } = require("firebase-admin/app");
  const { getAuth } = require("firebase-admin/auth");
  let pool;
  let connection;
  let transactionStarted = false;
  try {
    const app = initializeApp(
      {
        credential: cert({ projectId, clientEmail, privateKey }),
        projectId,
      },
      ADMIN_APP_NAME
    );
    const firebaseUser = await getAuth(app).getUserByEmail(email);
    if (
      firebaseUser.disabled ||
      firebaseUser.emailVerified !== true ||
      !firebaseUser.uid ||
      typeof firebaseUser.email !== "string" ||
      firebaseUser.email.trim().toLowerCase() !== email
    ) {
      return fail(
        "Refusing provisioning: Firebase account must exist, be enabled, and have a verified matching email. No account or role was changed."
      );
    }

    const openId = firebaseOpenId(projectId, firebaseUser.uid);
    pool = mysql.createPool({
      uri: connectionString,
      connectionLimit: 1,
      waitForConnections: true,
      multipleStatements: false,
    });
    connection = await pool.getConnection();
    const [databaseRows] = await connection.query(
      "SELECT DATABASE() AS selectedDatabase"
    );
    if (databaseRows[0]?.selectedDatabase !== targetDatabase) {
      return fail(
        "Refusing provisioning: connected database does not match the exact staging confirmation. No account or role was changed."
      );
    }

    await connection.beginTransaction();
    transactionStarted = true;
    const [uidRows] = await connection.execute(
      "SELECT id, email, loginMethod, role FROM users WHERE openId = ? LIMIT 1 FOR UPDATE",
      [openId]
    );
    const existing = uidRows[0];
    if (existing) {
      if (
        existing.loginMethod !== "firebase-password" ||
        String(existing.email ?? "")
          .trim()
          .toLowerCase() !== email
      ) {
        await connection.rollback();
        transactionStarted = false;
        return fail(
          "Refusing provisioning: existing UID mapping conflicts with this Firebase account. No account or role was changed."
        );
      }
      if (args.role === "staff" && existing.role === "admin") {
        const [adminRows] = await connection.execute(
          "SELECT COUNT(*) AS total FROM users WHERE role = 'admin' AND id <> ?",
          [existing.id]
        );
        if (Number(adminRows[0]?.total ?? 0) < 1) {
          await connection.rollback();
          transactionStarted = false;
          return fail(
            "Refusing provisioning: the last Admin cannot be demoted. No role was changed."
          );
        }
      }
      await connection.execute(
        "UPDATE users SET role = ?, updatedAt = CURRENT_TIMESTAMP WHERE id = ?",
        [args.role, existing.id]
      );
      await connection.commit();
      transactionStarted = false;
      console.log(
        `Firebase UID mapping already existed; explicit role confirmed as ${args.role}. No password was read or stored.`
      );
      return;
    }

    const [emailRows] = await connection.execute(
      "SELECT id FROM users WHERE LOWER(email) = ? LIMIT 1 FOR UPDATE",
      [email]
    );
    if (emailRows.length) {
      await connection.rollback();
      transactionStarted = false;
      return fail(
        "Refusing provisioning: another identity already uses this email in MySQL. Email-only account linking is disabled; no account or role was changed."
      );
    }

    await connection.execute(
      "INSERT INTO users (openId, name, email, loginMethod, role, createdAt, updatedAt, lastSignedIn) VALUES (?, ?, ?, 'firebase-password', ?, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)",
      [openId, firebaseUser.displayName || null, email, args.role]
    );
    await connection.commit();
    transactionStarted = false;
    console.log(
      `Verified Firebase UID was explicitly provisioned with role ${args.role} in the confirmed staging database. No password was read or stored.`
    );
  } catch {
    if (connection && transactionStarted) {
      await connection.rollback().catch(() => undefined);
    }
    fail(
      "Firebase provisioning failed. Review the cPanel error log without exposing credentials; no successful role change was confirmed."
    );
  } finally {
    connection?.release();
    await pool?.end().catch(() => undefined);
  }
}

main().catch(() =>
  fail(
    "Firebase provisioning failed; details were suppressed and no role change was confirmed."
  )
);
