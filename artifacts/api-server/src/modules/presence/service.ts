import { sql } from "drizzle-orm";
import { db } from "@workspace/db";

export async function recordPresenceHeartbeat(userId: string): Promise<void> {
  await db.execute(sql`
    UPDATE users
    SET last_seen_at = now()
    WHERE id = ${userId}
      AND status = 'active'
      AND deleted_at IS NULL
  `);
}
