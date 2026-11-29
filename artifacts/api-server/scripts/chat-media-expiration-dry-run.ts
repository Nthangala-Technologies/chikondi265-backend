import { pool } from "@workspace/db";
import { runChatMediaExpiration } from "../src/modules/chat-media/expiration";

async function main() {
  if (process.env.NODE_ENV !== "development") {
    throw new Error("This dry-run command is restricted to the development environment.");
  }

  const identity = await pool.query<{ database: string }>(
    "SELECT current_database() AS database",
  );
  if (identity.rows[0]?.database !== "heliumdb") {
    throw new Error("Refusing to run: the configured database is not the known development database.");
  }

  const result = await runChatMediaExpiration();
  console.info(JSON.stringify(result));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await pool.end();
  });
