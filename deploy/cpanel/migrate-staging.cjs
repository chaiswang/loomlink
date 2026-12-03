"use strict";

const path = require("node:path");

function fail(message) {
  console.error(message);
  process.exitCode = 1;
}

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString)
    return fail("DATABASE_URL is missing; no database was changed.");

  let url;
  try {
    url = new URL(connectionString);
  } catch {
    return fail("DATABASE_URL is invalid; no database was changed.");
  }

  let targetDatabase;
  try {
    targetDatabase = decodeURIComponent(url.pathname.replace(/^\//, ""));
  } catch {
    return fail(
      "DATABASE_URL database name is invalid; no database was changed."
    );
  }

  const databaseTokens = targetDatabase.toLowerCase().split(/[_-]+/);
  const hasStagingMarker = databaseTokens.some(token =>
    /^(?:stage|staging|test)\d*$/.test(token)
  );
  const hasProductionLikeToken = databaseTokens.some(
    token =>
      (token.startsWith("prod") && !/^products?$/.test(token)) ||
      /^(?:live|main)\d*$/.test(token)
  );
  if (!hasStagingMarker || hasProductionLikeToken) {
    return fail(
      "Refusing migration: target name must include a dedicated stage/staging/test token and must not contain a production-like token. Independently verify database isolation in cPanel. No credentials or connection details are shown."
    );
  }

  const confirmationArguments = process.argv.slice(2);
  const confirmationPrefix = "--confirm-staging=";
  if (
    confirmationArguments.length !== 1 ||
    !confirmationArguments[0].startsWith(confirmationPrefix)
  ) {
    return fail(
      "Refusing migration: pass --confirm-staging=<exact_database_name> after independently verifying the staging database. No database was changed."
    );
  }
  const confirmedDatabase = confirmationArguments[0].slice(
    confirmationPrefix.length
  );
  if (!confirmedDatabase || confirmedDatabase !== targetDatabase) {
    return fail(
      "Refusing migration: the exact confirmed database name does not match DATABASE_URL. No database was changed."
    );
  }

  const mysql = require("mysql2/promise");
  const { drizzle } = await import("drizzle-orm/mysql2");
  const { migrate } = await import("drizzle-orm/mysql2/migrator");
  const pool = mysql.createPool({
    uri: connectionString,
    connectionLimit: 1,
    waitForConnections: true,
    multipleStatements: true,
  });
  try {
    const [rows] = await pool.query("SELECT DATABASE() AS selectedDatabase");
    if (!Array.isArray(rows) || rows[0]?.selectedDatabase !== targetDatabase) {
      return fail(
        "Refusing migration: connected database does not exactly match the confirmed staging database. No migration was run."
      );
    }
    await migrate(drizzle(pool), {
      migrationsFolder: path.join(__dirname, "drizzle"),
    });
    console.log(
      "Staging schema migrations completed. No products were seeded, no account roles were changed, and no orders or payment reports were created."
    );
  } catch {
    fail(
      "Staging migration failed. Review the cPanel application error log; connection details and SQL parameters were suppressed."
    );
  } finally {
    await pool.end().catch(() => undefined);
  }
}

main().catch(() => fail("Staging migration failed; details were suppressed."));
