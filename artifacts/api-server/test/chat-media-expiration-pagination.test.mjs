import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test, { after } from "node:test";
import { inArray, sql } from "drizzle-orm";
import { chatMediaTable, db, pool, usersTable } from "@workspace/db";
import { listChatMediaForExpiration } from "../src/modules/chat-media/repository.ts";

after(async () => {
  await pool.end();
});

test("expiration pagination advances across sub-millisecond creation timestamps", async (t) => {
  const { rows: [database] } = await pool.query("SELECT current_database() AS name");
  if (database?.name !== "heliumdb") {
    t.skip("Pagination integration test is restricted to the development database (heliumdb).");
    return;
  }

  const [owner] = await db.select({ id: usersTable.id }).from(usersTable).limit(1);
  if (!owner) {
    t.skip("The development database has no account to use for temporary chat media.");
    return;
  }

  await db.transaction(async (tx) => {
    const createdAt = "2026-11-28 14:45:08.322456+00";
    const ids = [randomUUID(), randomUUID(), randomUUID()];
    try {
      for (const id of ids) {
        await tx.execute(sql`
          INSERT INTO chat_media (id, owner_user_id, kind, object_key, size_bytes, mime, moderation_status, created_at)
          VALUES (${id}, ${owner.id}, 'image', ${randomUUID()}, 128, 'image/jpeg', 'approved', ${createdAt}::timestamptz)
        `);
      }

      const seen = new Set();
      let after;
      for (let page = 0; page < 100; page += 1) {
        const batch = await listChatMediaForExpiration({
          cutoff: new Date("2026-11-29T14:45:08.322Z"),
          after,
        }, tx);
        if (batch.length === 0) break;

        for (const item of batch) {
          assert.equal(seen.has(item.id), false, `expiration pagination repeated ${item.id}`);
          seen.add(item.id);
        }
        after = { id: batch.at(-1).id };
      }

      for (const id of ids) assert.equal(seen.has(id), true);
    } finally {
      await tx.delete(chatMediaTable).where(inArray(chatMediaTable.id, ids));
    }
  });
});
