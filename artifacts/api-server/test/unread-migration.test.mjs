import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { pool } from "@workspace/db";

after(async () => {
  await pool.end();
});

test("unread migration copies existing profile and conversation markers", async (t) => {
  const { rows: [database] } = await pool.query(
    "SELECT current_database() AS name",
  );
  if (database?.name !== "heliumdb") {
    t.skip("Migration data-copy test is restricted to the development database (heliumdb).");
    return;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TEMP TABLE profiles (
        user_id uuid PRIMARY KEY,
        last_seen_likes_at timestamptz,
        last_seen_matches_at timestamptz
      ) ON COMMIT DROP;
      CREATE TEMP TABLE user_activity_reads (
        user_id uuid PRIMARY KEY,
        likes_last_seen_at timestamptz,
        matches_last_seen_at timestamptz
      ) ON COMMIT DROP;
      CREATE TEMP TABLE conversation_members (
        connection_id uuid NOT NULL,
        user_id uuid NOT NULL,
        last_read_at timestamptz,
        PRIMARY KEY (connection_id, user_id)
      ) ON COMMIT DROP;
      CREATE TEMP TABLE connection_read_markers (
        user_id uuid NOT NULL,
        connection_id uuid NOT NULL,
        last_read_at timestamptz NOT NULL,
        PRIMARY KEY (user_id, connection_id)
      ) ON COMMIT DROP;
    `);

    await client.query(
      `INSERT INTO profiles VALUES
       ('00000000-0000-4000-8000-000000000001', '2026-11-29T10:00:00Z', NULL),
       ('00000000-0000-4000-8000-000000000002', NULL, NULL);
       INSERT INTO user_activity_reads VALUES
       ('00000000-0000-4000-8000-000000000001', '2026-11-29T09:00:00Z', '2026-11-29T08:00:00Z'),
       ('00000000-0000-4000-8000-000000000002', '2026-11-29T07:00:00Z', '2026-11-29T06:00:00Z');
       INSERT INTO conversation_members VALUES
       ('00000000-0000-4000-8000-000000000011', '00000000-0000-4000-8000-000000000001', '2026-11-29T11:00:00Z');
       INSERT INTO connection_read_markers VALUES
       ('00000000-0000-4000-8000-000000000001', '00000000-0000-4000-8000-000000000011', '2026-11-29T09:00:00Z'),
       ('00000000-0000-4000-8000-000000000002', '00000000-0000-4000-8000-000000000012', '2026-11-29T05:00:00Z');`,
    );

    const migration = readFileSync(
      new URL("../../../lib/db/drizzle/0015_abnormal_mother_askani.sql", import.meta.url),
      "utf8",
    );
    const copyBlock = migration.match(/DO \$migration\$[\s\S]*?\$migration\$;/)?.[0];
    assert.ok(copyBlock, "migration has a guarded data-copy block");
    await client.query(copyBlock);

    const { rows: profiles } = await client.query(
      `SELECT user_id, last_seen_likes_at, last_seen_matches_at
       FROM profiles ORDER BY user_id`,
    );
    assert.deepEqual(profiles, [
      {
        user_id: "00000000-0000-4000-8000-000000000001",
        last_seen_likes_at: new Date("2026-11-29T10:00:00.000Z"),
        last_seen_matches_at: new Date("2026-11-29T08:00:00.000Z"),
      },
      {
        user_id: "00000000-0000-4000-8000-000000000002",
        last_seen_likes_at: new Date("2026-11-29T07:00:00.000Z"),
        last_seen_matches_at: new Date("2026-11-29T06:00:00.000Z"),
      },
    ]);

    const { rows: members } = await client.query(
      `SELECT connection_id, user_id, last_read_at
       FROM conversation_members ORDER BY connection_id, user_id`,
    );
    assert.deepEqual(members, [
      {
        connection_id: "00000000-0000-4000-8000-000000000011",
        user_id: "00000000-0000-4000-8000-000000000001",
        last_read_at: new Date("2026-11-29T11:00:00.000Z"),
      },
      {
        connection_id: "00000000-0000-4000-8000-000000000012",
        user_id: "00000000-0000-4000-8000-000000000002",
        last_read_at: new Date("2026-11-29T05:00:00.000Z"),
      },
    ]);
    await client.query("ROLLBACK");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
});
