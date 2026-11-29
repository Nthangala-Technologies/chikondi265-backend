import { mkdir, stat, unlink, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { tmpdir } from "node:os";
import { isAbsolute, resolve } from "node:path";
import { ApiError } from "../../middleware/error-handler";
import { logger } from "../../lib/logger";

export function chatMediaPath(objectKey: string) {
  const configured = process.env.CHAT_MEDIA_DIR?.trim();
  if ((configured && !isAbsolute(configured)) || (!configured && process.env.NODE_ENV === "production")) {
    throw new ApiError(503, "INTERNAL_ERROR", "Private chat storage is not configured.");
  }
  if (!/^[0-9a-f-]{36}$/.test(objectKey)) throw new Error("Invalid chat media storage key.");
  return resolve(configured || resolve(tmpdir(), "chikondi265-chat-media"), objectKey);
}

export async function writeChatMedia(bytes: Buffer) {
  const objectKey = randomUUID();
  const path = chatMediaPath(objectKey);
  const uploadDir = resolve(path, "..");
  await mkdir(uploadDir, { recursive: true, mode: 0o700 });
  try {
    await writeFile(path, bytes, { flag: "wx", mode: 0o600 });
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EEXIST") await removeChatMedia(path);
    throw error;
  }
  return { objectKey, path };
}

export async function removeChatMedia(path: string) {
  try {
    await unlink(path);
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code !== "ENOENT") logger.warn({ code }, "Unable to clean up chat media file");
  }
}

export async function removeChatMediaObject(objectKey: string): Promise<number | null> {
  const path = chatMediaPath(objectKey);
  try {
    const file = await stat(path);
    await unlink(path);
    return file.size;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}
