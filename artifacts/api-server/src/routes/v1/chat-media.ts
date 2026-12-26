import { Router } from "express";
import { eq } from "drizzle-orm";
import {
  GetChatMediaParams,
  GetModerationChatMediaFileParams,
  ListPendingChatMediaQueryParams,
  ListPendingChatMediaResponse,
  ReviewPendingChatMediaBody,
  ReviewPendingChatMediaParams,
  ReviewPendingChatMediaResponse,
  UploadChatMediaBody,
  UploadChatMediaResponse,
} from "@workspace/api-zod";
import { connectionsTable, db } from "@workspace/db";
import { ApiError } from "../../middleware/error-handler";
import { requireUser } from "../../middleware/require-user";
import { assertChatMediaAvailable } from "../../modules/chat-media/availability";
import { readMultipartMedia } from "../../modules/chat-media/multipart";
import { chatMediaQuotaBytes, classifyMedia, probeDuration } from "../../modules/chat-media/policy";
import {
  findApprovedMedia,
  findPendingChatMedia,
  listPendingChatMedia,
  publicChatMedia,
  reviewPendingChatMedia,
  saveChatMedia,
} from "../../modules/chat-media/repository";
import { chatMediaPath, removeChatMedia, writeChatMedia } from "../../modules/chat-media/storage";
import { publishConnectionMessage } from "../../modules/chat/realtime";
import {
  assertChatAccess,
  serializeMessage,
} from "../../modules/chat/service";
import { publishUserDataUpdates } from "../../modules/realtime/service";
import {
  assertChatUploadsEnabled,
  isSafetyModerator,
} from "../../modules/safety/moderator-policy";
import { logger } from "../../lib/logger";

const router = Router();
const ids = UploadChatMediaBody.pick({ connectionId: true, clientMessageId: true });
const usersUploading = new Set<string>();
const concurrentUploads = 4;

function requireSafetyModerator(
  _req: Parameters<typeof requireUser>[0],
  res: Parameters<typeof requireUser>[1],
  next: Parameters<typeof requireUser>[2],
) {
  if (!isSafetyModerator(res.locals.userId as string | undefined)) {
    next(new ApiError(403, "FORBIDDEN", "This account cannot review attachments."));
    return;
  }
  next();
}

router.get(
  "/moderation/chat-media",
  requireUser,
  requireSafetyModerator,
  async (req, res) => {
    const query = ListPendingChatMediaQueryParams.safeParse(req.query);
    if (!query.success) {
      throw new ApiError(400, "BAD_REQUEST", "Queue pagination is invalid.");
    }
    res.json(
      ListPendingChatMediaResponse.parse(
        await listPendingChatMedia(query.data),
      ),
    );
  },
);

router.get(
  "/moderation/chat-media/:id/file",
  requireUser,
  requireSafetyModerator,
  async (req, res, next) => {
    const id = GetModerationChatMediaFileParams.safeParse(req.params);
    if (!id.success) {
      throw new ApiError(404, "NOT_FOUND", "This attachment is not available.");
    }
    const row = await findPendingChatMedia(id.data.id);
    if (!row) {
      throw new ApiError(404, "NOT_FOUND", "This attachment is not available.");
    }
    assertChatMediaAvailable(row.media);
    res.set({
      "Content-Type": row.media.mime,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
    });
    res.sendFile(chatMediaPath(row.media.objectKey!), { cacheControl: false }, (error) => {
      if (!error) return;
      if (res.headersSent) next(error);
      else if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        next(new ApiError(404, "NOT_FOUND", "This attachment is not available."));
      } else next(error);
    });
  },
);

router.patch(
  "/moderation/chat-media/:id",
  requireUser,
  requireSafetyModerator,
  async (req, res) => {
    const params = ReviewPendingChatMediaParams.safeParse(req.params);
    const body = ReviewPendingChatMediaBody.safeParse(req.body);
    if (!params.success || !body.success) {
      throw new ApiError(400, "BAD_REQUEST", "The attachment review decision is invalid.");
    }
    const reviewed = await reviewPendingChatMedia(
      params.data.id,
      body.data.moderationStatus,
    );
    if (!reviewed) {
      throw new ApiError(409, "CONFLICT", "This attachment is no longer awaiting review.");
    }

    const connectionMessage = serializeMessage(
      reviewed.message,
      publicChatMedia(reviewed.media),
    );
    publishConnectionMessage(reviewed.message.connectionId, connectionMessage);
    const [participants] = await db
      .select({
        userLowId: connectionsTable.userLowId,
        userHighId: connectionsTable.userHighId,
      })
      .from(connectionsTable)
      .where(eq(connectionsTable.id, reviewed.message.connectionId))
      .limit(1);
    if (participants) {
      await publishUserDataUpdates([
        participants.userLowId,
        participants.userHighId,
      ]);
    }
    logger.info(
      {
        moderatorUserId: res.locals.userId,
        chatMediaId: reviewed.media.id,
        moderationStatus: reviewed.media.moderationStatus,
      },
      "Safety moderator reviewed chat media",
    );
    res.json(
      ReviewPendingChatMediaResponse.parse({
        moderationStatus: reviewed.media.moderationStatus,
      }),
    );
  },
);

router.post("/chat/media", requireUser, async (req, res) => {
  const userId = res.locals.userId as string;
  assertChatUploadsEnabled();
  if (usersUploading.has(userId) || usersUploading.size >= concurrentUploads) {
    throw new ApiError(429, "RATE_LIMITED", "Another upload is in progress. Please try again shortly.");
  }
  usersUploading.add(userId);
  let pendingPath: string | undefined;
  try {
    const payload = await readMultipartMedia(req);
    const parsed = ids.safeParse({ connectionId: payload.connectionId, clientMessageId: payload.clientMessageId });
    if (!parsed.success) throw new ApiError(400, "BAD_REQUEST", "The connection or message ID is invalid.");
    const { connectionId, clientMessageId } = parsed.data;
    await assertChatAccess(userId, connectionId);
    const { kind, mime, demuxer } = classifyMedia(payload.bytes, payload.mime);
    const quota = chatMediaQuotaBytes();
    if (payload.bytes.length > quota) {
      throw new ApiError(413, "BAD_REQUEST", "This attachment exceeds your chat media storage quota.");
    }
    const { path, objectKey } = await writeChatMedia(payload.bytes);
    pendingPath = path;
    const durationSeconds = await probeDuration(path, kind, demuxer);
    const access = await assertChatAccess(userId, connectionId);
    const saved = await saveChatMedia({
      ownerUserId: userId, connectionId, clientMessageId, objectKey, kind, mime, durationSeconds,
      quota, sizeBytes: payload.bytes.length,
    });
    pendingPath = undefined;
    const message = serializeMessage(saved.message, saved.media);
    publishConnectionMessage(connectionId, message);
    await publishUserDataUpdates(access.participants);
    res.status(201).json(UploadChatMediaResponse.parse(message));
  } finally {
    usersUploading.delete(userId);
    if (pendingPath) await removeChatMedia(pendingPath);
  }
});

router.get("/chat/media/:id", requireUser, async (req, res, next) => {
  const missing = () => new ApiError(404, "NOT_FOUND", "This attachment is not available.");
  const id = GetChatMediaParams.safeParse(req.params);
  if (!id.success) throw missing();
  const row = await findApprovedMedia(id.data.id);
  if (!row) throw missing();
  const userId = res.locals.userId as string;
  const access = await assertChatAccess(userId, row.message.connectionId).catch((error) => {
    if (error instanceof ApiError && error.statusCode === 403) throw missing();
    throw error;
  });
  if (row.message.deletedForUserIds.includes(userId) ||
      (access.clearedAt && row.message.createdAt <= access.clearedAt)) throw missing();
  assertChatMediaAvailable(row.media);
  res.set({
    "Content-Type": row.media.mime,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
  });
  res.sendFile(chatMediaPath(row.media.objectKey), { cacheControl: false }, (error) => {
    if (!error) return;
    if (res.headersSent) next(error);
    else if ((error as NodeJS.ErrnoException).code === "ENOENT") next(missing());
    else next(error);
  });
});

export default router;
