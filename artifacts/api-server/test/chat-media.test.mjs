import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PassThrough } from "node:stream";
import test from "node:test";
import { UploadChatMediaResponse } from "@workspace/api-zod";
import { assertChatMediaAvailable } from "../src/modules/chat-media/availability.ts";
import { classifyMedia, defaultQuotaBytes, maximumFileBytes, probeDuration } from "../src/modules/chat-media/policy.ts";
import { readMultipartMedia } from "../src/modules/chat-media/multipart.ts";
import { removeChatMediaObject, writeChatMedia } from "../src/modules/chat-media/storage.ts";

function multipart(bytes, mime = "image/jpeg", acceptedMediaTerms = "true") {
  const boundary = "test-chat-media";
  const request = new PassThrough();
  request.headers = { "content-type": `multipart/form-data; boundary=${boundary}` };
  const parsed = readMultipartMedia(request);
  const field = (name, value) => `--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`;
  request.write(field("connectionId", "test-connection"));
  request.write(field("clientMessageId", "test-message"));
  if (acceptedMediaTerms !== null) {
    request.write(field("acceptedMediaTerms", acceptedMediaTerms));
  }
  request.write(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="test.bin"\r\nContent-Type: ${mime}\r\n\r\n`);
  request.write(bytes);
  request.end(`\r\n--${boundary}--\r\n`);
  return parsed;
}

test("reads a multipart attachment without trusting a file extension", async () => {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  const upload = await multipart(bytes);
  assert.equal(upload.connectionId, "test-connection");
  assert.equal(upload.clientMessageId, "test-message");
  assert.equal(upload.acceptedMediaTerms, true);
  assert.deepEqual(upload.bytes, bytes);
  assert.equal(classifyMedia(upload.bytes, upload.mime).kind, "image");
});

test("requires explicit acceptance of chat media rules before upload", async () => {
  const bytes = Buffer.from([0xff, 0xd8, 0xff, 0xd9]);
  await assert.rejects(multipart(bytes, "image/jpeg", null), {
    statusCode: 400,
    code: "BAD_REQUEST",
    message: "Send one file, both message IDs, and accept the chat media rules.",
  });
  await assert.rejects(multipart(bytes, "image/jpeg", "false"), {
    statusCode: 400,
    code: "BAD_REQUEST",
  });
  assert.equal((await multipart(bytes, "image/jpeg", "true")).acceptedMediaTerms, true);
});

test("rejects mismatched file types and enforces per-kind and multipart limits", async () => {
  assert.throws(() => classifyMedia(Buffer.from("not a photo"), "image/jpeg"), { statusCode: 415 });
  for (const mime of [
    "video/mp4",
    "video/quicktime",
    "video/webm",
    "VIDEO/MP4; codecs=avc1",
  ]) {
    assert.throws(
      () => classifyMedia(Buffer.from("video bytes"), mime),
      { statusCode: 415, code: "UNSUPPORTED_MEDIA_TYPE" },
    );
  }
  assert.equal(
    classifyMedia(Buffer.from([0, 0, 0, 0, 0x66, 0x74, 0x79, 0x70]), "audio/mp4").kind,
    "audio",
  );
  const largeJpeg = Buffer.alloc(5 * 1024 * 1024 + 1);
  largeJpeg.set([0xff, 0xd8, 0xff]);
  assert.throws(() => classifyMedia(largeJpeg, "image/jpeg"), {
    statusCode: 413,
    code: "FILE_TOO_LARGE",
    maxBytes: 5 * 1024 * 1024,
  });
  await assert.rejects(multipart(Buffer.alloc(maximumFileBytes + 1)), {
    statusCode: 413,
    code: "FILE_TOO_LARGE",
    maxBytes: maximumFileBytes,
  });
  await assert.rejects(multipart(Buffer.alloc(maximumFileBytes + 1), "video/mp4"), {
    statusCode: 415,
    code: "UNSUPPORTED_MEDIA_TYPE",
  });
  assert.equal(defaultQuotaBytes, 50 * 1024 * 1024);
});

test("keeps old video message metadata valid for chat history", () => {
  const message = UploadChatMediaResponse.parse({
    id: "00000000-0000-4000-8000-000000000001",
    connectionId: "00000000-0000-4000-8000-000000000002",
    senderUserId: "00000000-0000-4000-8000-000000000003",
    clientMessageId: "00000000-0000-4000-8000-000000000004",
    body: "Video attachment",
    media: {
      id: "00000000-0000-4000-8000-000000000005",
      kind: "video",
      sizeBytes: 1,
      mime: "video/mp4",
      durationSeconds: 1,
      moderationStatus: "approved",
      expiredAt: null,
    },
    createdAt: "2026-11-29T12:00:00.000Z",
    readAt: null,
  });

  assert.equal(message.media.kind, "video");
  assert.equal(message.media.expiredAt, null);
});

test("expired attachments are unavailable before the storage path is served", () => {
  assert.throws(
    () => assertChatMediaAvailable({
      objectKey: "00000000-0000-4000-8000-000000000001",
      expiredAt: new Date("2026-11-29T12:00:00.000Z"),
    }),
    { statusCode: 410, code: "ATTACHMENT_EXPIRED" },
  );
  assert.throws(
    () => assertChatMediaAvailable({ objectKey: null, expiredAt: null }),
    { statusCode: 410, code: "ATTACHMENT_EXPIRED" },
  );
  assert.doesNotThrow(() => assertChatMediaAvailable({
    objectKey: "00000000-0000-4000-8000-000000000001",
    expiredAt: null,
  }));
});

test("removing chat media is idempotent and reports bytes freed", async () => {
  const dir = mkdtempSync(join(tmpdir(), "test-chat-media-expiration-"));
  const previousDirectory = process.env.CHAT_MEDIA_DIR;
  process.env.CHAT_MEDIA_DIR = dir;
  try {
    const bytes = Buffer.from("temporary development attachment");
    const { objectKey } = await writeChatMedia(bytes);
    assert.equal(await removeChatMediaObject(objectKey), bytes.length);
    assert.equal(await removeChatMediaObject(objectKey), null);
  } finally {
    if (previousDirectory === undefined) delete process.env.CHAT_MEDIA_DIR;
    else process.env.CHAT_MEDIA_DIR = previousDirectory;
    rmSync(dir, { recursive: true, force: true });
  }
});

test("measures voice-note duration and rejects audio exceeding the server limit", async () => {
  const dir = mkdtempSync(join(tmpdir(), "test-chat-media-"));
  const sample = (index, seconds) => {
    const output = join(dir, `sample-${index}.m4a`);
    execFileSync("ffmpeg", ["-nostdin", "-loglevel", "error", "-f", "lavfi",
      "-i", "anullsrc=r=8000:cl=mono",
      "-t", String(seconds), "-c:a", "aac", output]);
    return output;
  };
  try {
    const audio = sample(0, 2);
    const audioDuration = await probeDuration(audio, "audio", "mov");
    assert.ok(audioDuration >= 2 && audioDuration < 2.2); // AAC priming may be included by the container.
    await assert.rejects(probeDuration(sample(2, 121), "audio", "mov"), { statusCode: 400 });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
