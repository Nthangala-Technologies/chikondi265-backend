import { Router } from "express";
import { GetChatMediaParams, UploadChatMediaBody, UploadChatMediaResponse } from "@workspace/api-zod";
import { ApiError } from "../../middleware/error-handler";
import { requireUser } from "../../middleware/require-user";
import { assertChatMediaAvailable } from "../../modules/chat-media/availability";
import { readMultipartMedia } from "../../modules/chat-media/multipart";
import { chatMediaQuotaBytes, classifyMedia, probeDuration } from "../../modules/chat-media/policy";
import { findApprovedMedia, saveChatMedia } from "../../modules/chat-media/repository";
import { chatMediaPath, removeChatMedia, writeChatMedia } from "../../modules/chat-media/storage";
import { publishConnectionMessage } from "../../modules/chat/realtime";
import { assertChatAccess, serializeMessage } from "../../modules/chat/service";
import { publishUserDataUpdates } from "../../modules/realtime/service";

const router = Router();
const ids = UploadChatMediaBody.pick({ connectionId: true, clientMessageId: true });
const usersUploading = new Set<string>();
const concurrentUploads = 4;

router.post("/chat/media", requireUser, async (req, res) => {
  const userId = res.locals.userId as string;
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
