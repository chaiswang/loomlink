import { closeDb, promoteSyncedUserByEmail } from "./db";

function readEmailArgument(rawArgs: string[]) {
  const args = rawArgs.filter(arg => arg !== "--");
  const index = args.indexOf("--email");
  if (index < 0 || !args[index + 1] || args[index + 1].startsWith("--")) {
    throw new Error("USAGE: provide --email <existing-oauth-account-email>");
  }
  if (args.filter(arg => arg === "--email").length !== 1 || args.length !== 2) {
    throw new Error(
      "USAGE: provide only --email <existing-oauth-account-email>"
    );
  }
  const email = args[index + 1].trim().toLowerCase();
  if (!email || email.length > 320 || !/^\S+@\S+\.\S+$/.test(email)) {
    throw new Error("INVALID_EMAIL");
  }
  return email;
}

async function main() {
  const email = readEmailArgument(process.argv.slice(2));
  const result = await promoteSyncedUserByEmail(email);
  // Report only the matching row id and update count; never echo the email.
  console.log(
    `matched=1 userId=${result.id} updated=${result.changed ? 1 : 0}`
  );
}

main()
  .catch(error => {
    const message =
      error instanceof Error ? error.message : "ADMIN_GRANT_FAILED";
    console.error(message);
    process.exitCode = 1;
  })
  .finally(async () => {
    try {
      await closeDb();
    } catch {
      process.exitCode = 1;
    }
  });
