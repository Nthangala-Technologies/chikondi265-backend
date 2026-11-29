import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import test, { after } from "node:test";
import { drizzle } from "drizzle-orm/node-postgres";
import {
  connectionsTable,
  messagesTable,
  pool,
  swipesTable,
} from "@workspace/db";
import * as schema from "@workspace/db/schema";
import app from "../src/app.ts";
import {
  getUserUnreadCounts,
  isActivityNew,
  markUserActivitySeen,
} from "../src/modules/unread/service.ts";
import {
  markConnectionRead,
  markIncomingMessagesRead,
} from "../src/modules/chat/repository.ts";

after(async () => {
  await pool.end();
});

test("new activity uses a strict last-seen boundary", () => {
  const boundary = new Date("2026-11-29T12:00:00.000Z");
  assert.equal(isActivityNew(boundary, null), true);
  assert.equal(isActivityNew(new Date(boundary.getTime() + 1), boundary), true);
  assert.equal(isActivityNew(boundary, boundary), false);
  assert.equal(isActivityNew(new Date(boundary.getTime() - 1), boundary), false);
});

test("unread routes require an authenticated account", async () => {
  const server = createServer(app);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  assert.ok(address && typeof address !== "string");
  const baseUrl = `http://127.0.0.1:${address.port}/api/v1/me/unread`;

  try {
    const getResponse = await fetch(baseUrl);
    assert.equal(getResponse.status, 401);

    const markResponse = await fetch(`${baseUrl}/seen`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ category: "likes" }),
    });
    assert.equal(markResponse.status, 401);
  } finally {
    server.close();
    await once(server, "close");
  }
});

test("development two-account counts increment and clear from activity markers", async (t) => {
  const client = await pool.connect();
  let transactionStarted = false;

  try {
    const { rows: [database] } = await client.query(
      "SELECT current_database() AS name",
    );
    if (database?.name !== "heliumdb") {
      t.skip("This integration test is restricted to the development database (heliumdb).");
      return;
    }

    const { rows: [recipient] } = await client.query(
      `SELECT u.id
       FROM users u
       WHERE u.email = 'test1@chikondi.local'
         AND u.status = 'active'
         AND u.deleted_at IS NULL
         AND EXISTS (
           SELECT 1 FROM subscriptions s
           WHERE s.user_id = u.id
             AND s.status = 'active'
             AND s.started_at <= statement_timestamp()
             AND s.expires_at > statement_timestamp()
         )
       LIMIT 1`,
    );
    if (!recipient) {
      t.skip("The subscribed development test account is unavailable.");
      return;
    }

    const { rows: [sender] } = await client.query(
      `SELECT u.id
       FROM users u
       INNER JOIN profiles p ON p.user_id = u.id
       WHERE u.id <> $1
         AND u.status = 'active'
         AND u.deleted_at IS NULL
         AND p.visibility_status = 'active'
         AND date_part('year', age(current_date, p.birth_date)) >= 18
         AND NOT EXISTS (
           SELECT 1 FROM connections c
           WHERE (c.user_low_id = u.id AND c.user_high_id = $1)
              OR (c.user_high_id = u.id AND c.user_low_id = $1)
         )
         AND NOT EXISTS (
           SELECT 1 FROM swipes s
           WHERE (s.actor_user_id = u.id AND s.target_user_id = $1)
              OR (s.actor_user_id = $1 AND s.target_user_id = u.id)
         )
         AND NOT EXISTS (
           SELECT 1 FROM blocks b
           WHERE (b.blocker_user_id = u.id AND b.blocked_user_id = $1)
              OR (b.blocker_user_id = $1 AND b.blocked_user_id = u.id)
         )
       LIMIT 1`,
      [recipient.id],
    );
    if (!sender) {
      t.skip("No unconnected, unblocked development sender account is available.");
      return;
    }

    await client.query("BEGIN");
    transactionStarted = true;
    await client.query(`
      ALTER TABLE profiles
        ADD COLUMN IF NOT EXISTS last_seen_likes_at timestamptz,
        ADD COLUMN IF NOT EXISTS last_seen_matches_at timestamptz;
      CREATE TEMP TABLE conversation_members (
        connection_id uuid NOT NULL,
        user_id uuid NOT NULL,
        last_read_at timestamptz,
        PRIMARY KEY (connection_id, user_id)
      ) ON COMMIT DROP;
    `);
    const tx = drizzle(client, { schema });
    const priorSeenAt = new Date(Date.now() - 60_000);
    const clearSeenAt = new Date(Date.now() + 60_000);
    await markUserActivitySeen(recipient.id, "likes", priorSeenAt, tx);
    const likesBaseline = await getUserUnreadCounts(recipient.id, tx);

    await tx.insert(swipesTable).values({
      actorUserId: sender.id,
      targetUserId: recipient.id,
      action: "like",
    });
    const likesAfterInsert = await getUserUnreadCounts(recipient.id, tx);
    assert.equal(likesAfterInsert.likes, likesBaseline.likes + 1);
    await markUserActivitySeen(recipient.id, "likes", clearSeenAt, tx);
    assert.equal((await getUserUnreadCounts(recipient.id, tx)).likes, 0);

    await markUserActivitySeen(recipient.id, "matches", priorSeenAt, tx);
    const matchesBaseline = await getUserUnreadCounts(recipient.id, tx);
    const [userLowId, userHighId] = [recipient.id, sender.id].sort();
    const [connection] = await tx
      .insert(connectionsTable)
      .values({ userLowId, userHighId })
      .returning({ id: connectionsTable.id });
    assert.ok(connection);
    const matchesAfterInsert = await getUserUnreadCounts(recipient.id, tx);
    assert.equal(matchesAfterInsert.matches, matchesBaseline.matches + 1);
    await markUserActivitySeen(recipient.id, "matches", clearSeenAt, tx);
    assert.equal((await getUserUnreadCounts(recipient.id, tx)).matches, 0);

    await markConnectionRead(
      recipient.id,
      connection.id,
      priorSeenAt,
      tx,
    );
    const messageBaseline = (await getUserUnreadCounts(recipient.id, tx)).messages;
    const [message] = await tx
      .insert(messagesTable)
      .values({
        connectionId: connection.id,
        senderUserId: sender.id,
        clientMessageId: randomUUID(),
        body: "Temporary unread badge test",
      })
      .returning({ id: messagesTable.id });
    assert.ok(message);
    assert.equal(
      (await getUserUnreadCounts(recipient.id, tx)).messages,
      messageBaseline + 1,
    );
    await markConnectionRead(
      recipient.id,
      connection.id,
      clearSeenAt,
      tx,
    );
    await markIncomingMessagesRead(
      recipient.id,
      [message.id],
      clearSeenAt,
      tx,
    );
    assert.equal(
      (await getUserUnreadCounts(recipient.id, tx)).messages,
      messageBaseline,
    );

    await client.query("ROLLBACK");
    transactionStarted = false;
  } finally {
    if (transactionStarted) await client.query("ROLLBACK");
    client.release();
  }
});
