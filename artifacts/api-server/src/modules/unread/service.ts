import { db } from "@workspace/db";
import { findActiveSubscription } from "../subscriptions/repository";
import {
  countNewIncomingLikes,
  countNewMatches,
} from "../matching/repository";
import { countUnreadMessagesForUser } from "../chat/repository";
import {
  getUserActivityReads,
  markUserActivitySeen,
} from "./repository";

type UnreadExecutor = Pick<typeof db, "select" | "insert" | "update">;

export function isActivityNew(createdAt: Date, lastSeenAt: Date | null) {
  return lastSeenAt === null || createdAt > lastSeenAt;
}

export async function getUserUnreadCounts(
  userId: string,
  executor: UnreadExecutor = db,
) {
  const reads = await getUserActivityReads(userId, executor);
  const [likes, matches, subscription] = await Promise.all([
    countNewIncomingLikes(userId, reads.lastSeenLikesAt, executor),
    countNewMatches(userId, reads.lastSeenMatchesAt, executor),
    findActiveSubscription(userId),
  ]);
  const messages = subscription
    ? await countUnreadMessagesForUser(userId, executor)
    : 0;
  return { likes, matches, messages };
}

export { getUserActivityReads, markUserActivitySeen };
