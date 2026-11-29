import { eq } from "drizzle-orm";
import { db, profilesTable } from "@workspace/db";

type UnreadExecutor = Pick<typeof db, "select" | "update">;

export type UserActivityReads = Pick<
  typeof profilesTable.$inferSelect,
  "lastSeenLikesAt" | "lastSeenMatchesAt"
>;

const emptyActivityReads: UserActivityReads = {
  lastSeenLikesAt: null,
  lastSeenMatchesAt: null,
};

export async function getUserActivityReads(
  userId: string,
  executor: UnreadExecutor = db,
): Promise<UserActivityReads> {
  const [row] = await executor
    .select({
      lastSeenLikesAt: profilesTable.lastSeenLikesAt,
      lastSeenMatchesAt: profilesTable.lastSeenMatchesAt,
    })
    .from(profilesTable)
    .where(eq(profilesTable.userId, userId))
    .limit(1);
  return row ?? emptyActivityReads;
}

export async function markUserActivitySeen(
  userId: string,
  category: "likes" | "matches",
  seenAt = new Date(),
  executor: UnreadExecutor = db,
): Promise<void> {
  const update = category === "likes"
    ? { lastSeenLikesAt: seenAt }
    : { lastSeenMatchesAt: seenAt };

  await executor
    .update(profilesTable)
    .set(update)
    .where(eq(profilesTable.userId, userId));
}
