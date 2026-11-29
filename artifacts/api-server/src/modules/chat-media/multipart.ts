import Busboy from "busboy";
import type { Request } from "express";
import { ApiError } from "../../middleware/error-handler";
import { maximumFileBytes, normalizeAndRejectVideoMime } from "./policy";

export type MultipartMedia = {
  connectionId: string;
  clientMessageId: string;
  mime: string;
  bytes: Buffer;
};

export function readMultipartMedia(req: Request): Promise<MultipartMedia> {
  return new Promise((resolve, reject) => {
    let parser: ReturnType<typeof Busboy>;
    try {
      parser = Busboy({
        headers: req.headers,
        limits: { files: 1, fields: 2, parts: 4, fieldSize: 80, fileSize: maximumFileBytes + 1 },
      });
    } catch {
      reject(new ApiError(400, "BAD_REQUEST", "A multipart media upload is required."));
      return;
    }

    let settled = false;
    let size = 0;
    let mime = "";
    const chunks: Buffer[] = [];
    const fields = new Map<string, string>();
    const badRequest = () => new ApiError(400, "BAD_REQUEST", "Send one file, a connection ID, and a message ID.");
    const sizeError = () => new ApiError(
      413,
      "FILE_TOO_LARGE",
      "The attachment exceeds the 20 MiB upload limit.",
      undefined,
      maximumFileBytes,
    );
    const cleanUp = () => {
      clearTimeout(timeout);
      req.off("aborted", abort);
      req.off("error", abort);
    };
    const fail = (error: ApiError) => {
      if (settled) return;
      settled = true;
      cleanUp();
      req.unpipe(parser);
      req.resume();
      // Busboy may still be dispatching a part event synchronously.
      queueMicrotask(() => parser.destroy());
      reject(error);
    };
    const abort = () => fail(badRequest());
    const timeout = setTimeout(
      () => fail(new ApiError(408, "BAD_REQUEST", "The upload timed out. Try a smaller file.")),
      60_000,
    );
    timeout.unref();

    req.once("aborted", abort);
    req.once("error", abort);
    parser.on("field", (name, value, info) => {
      if (info.valueTruncated || fields.has(name) || !["connectionId", "clientMessageId"].includes(name)) {
        fail(badRequest());
        return;
      }
      fields.set(name, value);
    });
    parser.on("file", (name, file, info) => {
      file.on("error", abort);
      if (name !== "file") {
        file.resume();
        fail(badRequest());
        return;
      }
      try {
        mime = normalizeAndRejectVideoMime(info.mimeType);
      } catch (error) {
        file.resume();
        fail(error as ApiError);
        return;
      }
      file.on("limit", () => fail(sizeError()));
      file.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > maximumFileBytes) fail(sizeError());
        else if (!settled) chunks.push(chunk);
      });
    });
    parser.on("error", abort);
    parser.on("filesLimit", abort);
    parser.on("fieldsLimit", abort);
    parser.on("partsLimit", abort);
    parser.on("close", () => {
      if (settled) return;
      const connectionId = fields.get("connectionId");
      const clientMessageId = fields.get("clientMessageId");
      if (!connectionId || !clientMessageId || !size) {
        fail(badRequest());
        return;
      }
      settled = true;
      cleanUp();
      resolve({ connectionId, clientMessageId, mime, bytes: Buffer.concat(chunks, size) });
    });
    req.pipe(parser);
  });
}
