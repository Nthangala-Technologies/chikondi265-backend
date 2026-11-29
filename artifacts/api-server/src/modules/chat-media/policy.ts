import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { ApiError } from "../../middleware/error-handler";

const MiB = 1024 * 1024;
export const maximumFileBytes = 20 * MiB;
export const defaultQuotaBytes = 50 * MiB;
const kinds = {
  audio: { maxBytes: 5 * MiB, maxDuration: 120 },
  image: { maxBytes: 5 * MiB, maxDuration: null },
} as const;

const formats = {
  "image/jpeg": ["image", "jpeg"],
  "image/png": ["image", "png"],
  "image/webp": ["image", "webp"],
  "audio/m4a": ["audio", "mov"],
  "audio/x-m4a": ["audio", "mov"],
  "audio/mp4": ["audio", "mov"],
  "audio/webm": ["audio", "matroska"],
} as const;

type Format = (typeof formats)[keyof typeof formats][1];
type MediaKind = keyof typeof kinds;
const run = promisify(execFile);

export function normalizeAndRejectVideoMime(mime: string) {
  const normalizedMime = mime.toLowerCase().trim().split(";")[0];
  if (normalizedMime.startsWith("video/")) {
    throw new ApiError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Video attachments are no longer supported. Choose a photo or voice note.",
    );
  }
  return normalizedMime;
}

function startsWith(bytes: Buffer, signature: number[]) {
  return bytes.subarray(0, signature.length).equals(Buffer.from(signature));
}

function matchesFile(bytes: Buffer, format: Format) {
  switch (format) {
    case "jpeg": return startsWith(bytes, [0xff, 0xd8, 0xff]);
    case "png": return startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    case "webp": return bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP";
    case "mov": return bytes.toString("ascii", 4, 8) === "ftyp";
    case "matroska": return startsWith(bytes, [0x1a, 0x45, 0xdf, 0xa3]);
  }
}

export function classifyMedia(bytes: Buffer, mime: string) {
  const normalizedMime = normalizeAndRejectVideoMime(mime);
  const format = Object.hasOwn(formats, normalizedMime)
    ? formats[normalizedMime as keyof typeof formats]
    : undefined;
  if (!format || !matchesFile(bytes, format[1])) {
    throw new ApiError(
      415,
      "UNSUPPORTED_MEDIA_TYPE",
      "Choose a valid JPEG, PNG, WebP, or M4A attachment.",
    );
  }
  const [kind, demuxer] = format;
  if (bytes.length > kinds[kind].maxBytes) {
    throw new ApiError(
      413,
      "FILE_TOO_LARGE",
      `The ${kind} must be ${kinds[kind].maxBytes / MiB} MiB or smaller.`,
      undefined,
      kinds[kind].maxBytes,
    );
  }
  return {
    kind,
    demuxer,
    mime:
      normalizedMime === "audio/m4a" || normalizedMime === "audio/x-m4a"
        ? "audio/mp4"
        : normalizedMime,
  };
}

export function chatMediaQuotaBytes(): number {
  const value = process.env.CHAT_MEDIA_QUOTA_BYTES;
  if (value === undefined) return defaultQuotaBytes;
  const quota = Number(value);
  if (!Number.isSafeInteger(quota) || quota <= 0) {
    throw new ApiError(503, "INTERNAL_ERROR", "Chat media storage is not configured correctly.");
  }
  return quota;
}

type Probe = {
  streams?: Array<{ index: number; codec_type: string }>;
  packets?: Array<{ stream_index: number; pts_time?: string; dts_time?: string; duration_time?: string }>;
  format?: { duration?: string };
};

export async function probeDuration(
  filePath: string,
  kind: MediaKind,
  demuxer: Format,
): Promise<number | null> {
  const cap = kinds[kind].maxDuration;
  if (cap === null) return null;
  let data: Probe;
  try {
    const { stdout } = await run("ffprobe", [
      "-v", "error", "-protocol_whitelist", "file",
      "-max_alloc", "33554432", "-f", demuxer,
      ...(demuxer === "mov" ? ["-enable_drefs", "0"] : []),
      "-show_packets", "-show_streams", "-show_format",
      "-show_entries", "packet=stream_index,pts_time,dts_time,duration_time:stream=index,codec_type:format=duration",
      "-of", "json", "-i", filePath,
    ], { encoding: "utf8", timeout: 10_000, maxBuffer: 8 * MiB });
    data = JSON.parse(stdout) as Probe;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") {
      throw new ApiError(503, "INTERNAL_ERROR", "Media duration checks are temporarily unavailable.");
    }
    throw new ApiError(400, "BAD_REQUEST", "The file could not be read as playable media.");
  }

  const streams = data.streams ?? [];
  const allowedStreams = new Set(
    streams
      .filter((stream) => stream.codec_type === kind)
      .map((stream) => stream.index),
  );
  if (!streams.some((stream) => stream.codec_type === kind)) {
    throw new ApiError(415, "BAD_REQUEST", `The file does not contain supported ${kind}.`);
  }

  const ranges = new Map<number, { first: number; last: number }>();
  for (const packet of data.packets ?? []) {
    if (!allowedStreams.has(packet.stream_index)) continue;
    const pts = Number(packet.pts_time);
    const dts = Number(packet.dts_time);
    const time = Number.isFinite(pts) ? pts : dts;
    if (!Number.isFinite(time)) continue;
    const duration = Number(packet.duration_time);
    const end = time + (Number.isFinite(duration) && duration > 0 ? duration : 0);
    const range = ranges.get(packet.stream_index);
    ranges.set(packet.stream_index, {
      first: Math.min(range?.first ?? Infinity, time),
      last: Math.max(range?.last ?? -Infinity, end),
    });
  }
  if (!streams.some((stream) => stream.codec_type === kind && ranges.has(stream.index))) {
    throw new ApiError(400, "BAD_REQUEST", "The media duration could not be verified.");
  }
  // Allow for negative encoder priming timestamps, not extra playable seconds.
  const reported = Number(data.format?.duration);
  const playableDuration = Math.max(...Array.from(ranges.values(), (range) =>
    range.last - Math.max(range.first, range.first >= -0.1 ? 0 : range.first),
  ));
  const duration = Math.max(playableDuration, Number.isFinite(reported) ? reported : 0);
  if (!Number.isFinite(duration) || duration <= 0 || duration > cap) {
    throw new ApiError(400, "BAD_REQUEST", `The ${kind} must be ${cap} seconds or shorter.`);
  }
  return duration;
}
