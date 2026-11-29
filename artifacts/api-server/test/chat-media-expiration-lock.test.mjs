import assert from "node:assert/strict";
import test, { after } from "node:test";
import { db, pool } from "@workspace/db";
import { tryAcquireChatMediaExpirationLock } from "../src/modules/chat-media/repository.ts";

after(async () => {
  await pool.end();
});

test("Postgres advisory lock permits only one concurrent expiration run", async (t) => {
  const { rows: [database] } = await pool.query(
    "SELECT current_database() AS name",
  );
  if (database?.name !== "heliumdb") {
    t.skip("The lock integration test is restricted to the development database (heliumdb).");
    return;
  }

  await db.transaction(async (firstRun) => {
    assert.equal(await tryAcquireChatMediaExpirationLock(firstRun), true);
    await db.transaction(async (secondRun) => {
      assert.equal(await tryAcquireChatMediaExpirationLock(secondRun), false);
    });
  });

  await db.transaction(async (nextRun) => {
    assert.equal(await tryAcquireChatMediaExpirationLock(nextRun), true);
  });
});
