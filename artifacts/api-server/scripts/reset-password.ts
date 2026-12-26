function usage(): never {
  throw new Error(
    "Usage: pnpm --filter @workspace/api-server run reset-password -- --confirm [--production] <email-or-phone-or-userId>",
  );
}

async function main() {
  const args = process.argv.slice(2);
  const confirm = args.includes("--confirm");
  const production = args.includes("--production");
  const identifiers = args.filter(
    (argument) => argument !== "--confirm" && argument !== "--production",
  );
  if (!confirm || identifiers.length !== 1) usage();

  if (production) {
    const productionUrl = process.env.CHIKONDI_PROD_DATABASE_URL;
    if (!productionUrl) {
      throw new Error(
        "CHIKONDI_PROD_DATABASE_URL is required when --production is set.",
      );
    }
    process.env.DATABASE_URL = productionUrl;
  }

  const [{ pool }, { resetPasswordByIdentifier }] = await Promise.all([
    import("@workspace/db"),
    import("../src/modules/auth/admin-password-reset"),
  ]);
  try {
    const { rows } = await pool.query<{ database_name: string }>(
      "SELECT current_database() AS database_name",
    );
    const databaseName = rows[0]?.database_name ?? "unknown";
    const result = await resetPasswordByIdentifier(identifiers[0]);
    const actor = (
      process.env.ADMIN_OPERATOR ??
      process.env.USER ??
      process.env.LOGNAME ??
      "unknown"
    )
      .replace(/[\r\n\t]/g, " ")
      .slice(0, 80);

    console.log(
      `Temporary password (expires ${result.expiresAt.toISOString()}): ${result.temporaryPassword}`,
    );
    console.log(
      `AUDIT action=manual_password_reset actor=${actor} at=${new Date().toISOString()} database=${databaseName} target_user_id=${result.userId}`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : "Password reset failed.",
  );
  process.exitCode = 1;
});
