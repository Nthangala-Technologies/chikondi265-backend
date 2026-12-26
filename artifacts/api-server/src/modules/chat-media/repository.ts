import {
  and,
  asc,
  eq,
  gt,
  inArray,
  isNotNull,
  isNull,
  lte,
  or,
  sql,
} from "drizzle-orm";
import {
  chatMediaTable,
  db,
  messagesTable,
  profilesTable,
  type ChatMedia,
} from "@workspace/db";
import { ApiError } from "../../middleware/error-handler";

type ChatMediaExecutor = Pick<typeof db, "execute" | "select" | "update">;

export function publicChatMedia(media: ChatMedia) {
  const { id, kind, sizeBytes, mime, durationSeconds, moderationStatus, expiredAt } = media;
  return { id, kind, sizeBytes, mime, durationSeconds, moderationStatus, expiredAt: expiredAt?.toISOString() ?? null };
}

const expirationBatchSize = 100;

export async function listChatMediaForExpiration(input: {
  cutoff: Date;
  after?: { id: string };
}, executor: ChatMediaExecutor = db) {
  const dueOrRetry = and(
    isNotNull(chatMediaTable.objectKey),
    or(isNotNull(chatMediaTable.expiredAt), lte(chatMediaTable.createdAt, input.cutoff)),
  );
  const afterCursor = input.after ? gt(chatMediaTable.id, input.after.id) : undefined;
  const where = afterCursor ? and(dueOrRetry, afterCursor) : dueOrRetry;

  return executor.select({
    id: chatMediaTable.id,
    objectKey: chatMediaTable.objectKey,
    sizeBytes: chatMediaTable.sizeBytes,
    expiredAt: chatMediaTable.expiredAt,
  }).from(chatMediaTable)
    .where(where)
    .orderBy(asc(chatMediaTable.id))
    .limit(expirationBatchSize);
}

export async function markChatMediaExpired(input: {
  id: string;
  objectKey: string;
  cutoff: Date;
  expiredAt: Date;
}, executor: ChatMediaExecutor = db) {
  const [media] = await executor.update(chatMediaTable)
    .set({ expiredAt: input.expiredAt })
    .where(and(
      eq(chatMediaTable.id, input.id),
      eq(chatMediaTable.objectKey, input.objectKey),
      isNull(chatMediaTable.expiredAt),
      lte(chatMediaTable.createdAt, input.cutoff),
    ))
    .returning({
      id: chatMediaTable.id,
      objectKey: chatMediaTable.objectKey,
      sizeBytes: chatMediaTable.sizeBytes,
    });
  return media ?? null;
}

export async function clearExpiredChatMediaObjectKey(
  id: string,
  objectKey: string,
  executor: ChatMediaExecutor = db,
) {
  const [media] = await executor.update(chatMediaTable)
    .set({ objectKey: null })
    .where(and(
      eq(chatMediaTable.id, id),
      eq(chatMediaTable.objectKey, objectKey),
      isNotNull(chatMediaTable.expiredAt),
    ))
    .returning({ id: chatMediaTable.id });
  return media ?? null;
}

const expirationLockKey = "chikondi265:chat-media-expiration";

export async function tryAcquireChatMediaExpirationLock(
  executor: ChatMediaExecutor,
): Promise<boolean> {
  const result = await executor.execute(
    sql`select pg_try_advisory_xact_lock(hashtextextended(${expirationLockKey}, 0)) as locked`,
  );
  return Boolean(result.rows[0]?.locked);
}

export async function getMediaByMessageIds(messageIds: string[]) {
  if (!messageIds.length) return new Map<string, ReturnType<typeof publicChatMedia>>();
  const items = await db.select().from(chatMediaTable)
    .where(inArray(chatMediaTable.messageId, messageIds));
  return new Map(items.flatMap((item) => item.messageId
    ? [[item.messageId, publicChatMedia(item)] as const]
    : []));
}

export async function findApprovedMedia(id: string) {
  const [row] = await db.select({ media: chatMediaTable, message: messagesTable })
    .from(chatMediaTable)
    .innerJoin(messagesTable, eq(chatMediaTable.messageId, messagesTable.id))
    .where(and(eq(chatMediaTable.id, id), eq(chatMediaTable.moderationStatus, "approved")))
    .limit(1);
  return row ?? null;
}

export async function listPendingChatMedia(input: {
  limit: number;
  offset: number;
}) {
  const rows = await db
    .select({
      id: chatMediaTable.id,
      connectionId: messagesTable.connectionId,
      ownerUserId: chatMediaTable.ownerUserId,
      senderDisplayName: profilesTable.displayName,
      kind: chatMediaTable.kind,
      sizeBytes: chatMediaTable.sizeBytes,
      mime: chatMediaTable.mime,
      createdAt: chatMediaTable.createdAt,
    })
    .from(chatMediaTable)
    .innerJoin(messagesTable, eq(chatMediaTable.messageId, messagesTable.id))
    .innerJoin(profilesTable, eq(chatMediaTable.ownerUserId, profilesTable.userId))
    .where(
      and(
        eq(chatMediaTable.moderationStatus, "pending"),
        isNotNull(chatMediaTable.objectKey),
        isNull(chatMediaTable.expiredAt),
      ),
    )
    .orderBy(asc(chatMediaTable.createdAt), asc(chatMediaTable.id))
    .limit(input.limit + 1)
    .offset(input.offset);
  const hasMore = rows.length > input.limit;
  return {
    items: rows.slice(0, input.limit).map((row) => ({
      ...row,
      createdAt: row.createdAt.toISOString(),
    })),
    nextOffset: hasMore ? input.offset + input.limit : null,
  };
}

export async function findPendingChatMedia(id: string) {
  const [row] = await db
    .select({ media: chatMediaTable, message: messagesTable })
    .from(chatMediaTable)
    .innerJoin(messagesTable, eq(chatMediaTable.messageId, messagesTable.id))
    .where(
      and(
        eq(chatMediaTable.id, id),
        eq(chatMediaTable.moderationStatus, "pending"),
        isNotNull(chatMediaTable.objectKey),
        isNull(chatMediaTable.expiredAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function reviewPendingChatMedia(
  id: string,
  moderationStatus: "approved" | "rejected",
) {
  return db.transaction(async (tx) => {
    const [media] = await tx
      .update(chatMediaTable)
      .set({ moderationStatus })
      .where(
        and(
          eq(chatMediaTable.id, id),
          eq(chatMediaTable.moderationStatus, "pending"),
          isNotNull(chatMediaTable.messageId),
          isNotNull(chatMediaTable.objectKey),
          isNull(chatMediaTable.expiredAt),
        ),
      )
      .returning();
    if (!media?.messageId) return null;

    const [message] = await tx
      .select()
      .from(messagesTable)
      .where(eq(messagesTable.id, media.messageId))
      .limit(1);
    if (!message) return null;
    return { media, message };
  });
}

export async function saveChatMedia(input: {
  ownerUserId: string;
  connectionId: string;
  clientMessageId: string;
  objectKey: string;
  kind: ChatMedia["kind"];
  mime: string;
  sizeBytes: number;
  durationSeconds: number | null;
  quota: number;
}) {
  const { ownerUserId, connectionId, clientMessageId, quota, ...mediaValues } = input;
  return db.transaction(async (tx) => {
    const lockKey = `chat-media-quota:${ownerUserId}`;
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${lockKey}, 0))`);
    const [usage] = await tx.select({
      size: sql<string>`coalesce(sum(${chatMediaTable.sizeBytes}), 0)`,
    }).from(chatMediaTable).where(and(
      eq(chatMediaTable.ownerUserId, ownerUserId),
      isNotNull(chatMediaTable.objectKey),
    ));
    if (Number(usage?.size ?? 0) + mediaValues.sizeBytes > quota) {
      throw new ApiError(413, "BAD_REQUEST", "Your chat media storage quota has been reached.");
    }

    const [message] = await tx.insert(messagesTable).values({
      connectionId,
      senderUserId: ownerUserId,
      clientMessageId,
      body: { audio: "Voice note", image: "Photo attachment", video: "Video attachment" }[mediaValues.kind],
    }).onConflictDoNothing({
      target: [messagesTable.senderUserId, messagesTable.clientMessageId],
    }).returning();
    if (!message) throw new ApiError(409, "CONFLICT", "This attachment has already been submitted.");

    const [media] = await tx.insert(chatMediaTable).values({
      ...mediaValues,
      ownerUserId,
      messageId: message.id,
      moderationStatus: "pending",
    }).returning();
    if (!media) throw new Error("Chat media was not inserted.");
    return { message, media: publicChatMedia(media) };
  });
}
