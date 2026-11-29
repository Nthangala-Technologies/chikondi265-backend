import { logger } from "../../lib/logger";
import { eq } from "drizzle-orm";
import {
  clearExpiredChatMediaObjectKey,
  listChatMediaForExpiration,
  markChatMediaExpired,
  tryAcquireChatMediaExpirationLock,
} from "./repository";
import { chatMediaExpirationStateTable, db } from "@workspace/db";
import { removeChatMediaObject } from "./storage";
import { shouldRunChatMediaExpirationDryRun } from "./retention-gate";

const attachmentLifetimeMs = 24 * 60 * 60 * 1000;
const expirationJobName = "chat-media-expiration";

let runInProgress = false;

export type ChatMediaExpirationResult = {
  dryRun: boolean;
  candidateFiles: number;
  candidateBytes: number;
  filesFreed: number;
  bytesFreed: number;
  filesMissing: number;
  failedFiles: number;
  skipped?: boolean;
};

export async function runChatMediaExpiration(input: {
  now?: Date;
} = {}): Promise<ChatMediaExpirationResult> {
  const result: ChatMediaExpirationResult = {
    dryRun: true,
    candidateFiles: 0,
    candidateBytes: 0,
    filesFreed: 0,
    bytesFreed: 0,
    filesMissing: 0,
    failedFiles: 0,
  };
  if (runInProgress) return { ...result, skipped: true };

  runInProgress = true;
  const now = input.now ?? new Date();
  const cutoff = new Date(now.getTime() - attachmentLifetimeMs);

  try {
    return await db.transaction(async (tx) => {
      if (!await tryAcquireChatMediaExpirationLock(tx)) {
        logger.info({ dryRun: result.dryRun }, "Chat attachment expiration skipped; another instance holds the lock");
        return { ...result, skipped: true };
      }

      const [gateState] = await tx.select({
        dryRunCompletedAt: chatMediaExpirationStateTable.dryRunCompletedAt,
      }).from(chatMediaExpirationStateTable)
        .where(eq(chatMediaExpirationStateTable.jobName, expirationJobName))
        .limit(1);
      const dryRun = shouldRunChatMediaExpirationDryRun({
        environment: process.env.NODE_ENV,
        liveRequested: process.env.RETENTION_LIVE === "true",
        dryRunCompleted: Boolean(gateState?.dryRunCompletedAt),
      });
      result.dryRun = dryRun;

      let after: { id: string } | undefined;
      const candidateIds: string[] = [];
      while (true) {
        const batch = await listChatMediaForExpiration({ cutoff, after }, tx);
        if (!batch.length) break;

        for (const candidate of batch) {
          after = { id: candidate.id };
          if (!candidate.objectKey) continue;

          result.candidateFiles += 1;
          result.candidateBytes += candidate.sizeBytes;
          if (dryRun) {
            candidateIds.push(candidate.id);
            continue;
          }

          const expired = candidate.expiredAt
            ? {
                id: candidate.id,
                objectKey: candidate.objectKey,
                sizeBytes: candidate.sizeBytes,
              }
            : await markChatMediaExpired({
                id: candidate.id,
                objectKey: candidate.objectKey,
                cutoff,
                expiredAt: now,
              }, tx);
          if (!expired?.objectKey) continue;

          try {
            const bytesFreed = await removeChatMediaObject(expired.objectKey);
            if (bytesFreed !== null) {
              result.filesFreed += 1;
              result.bytesFreed += bytesFreed;
            } else {
              result.filesMissing += 1;
            }
            await clearExpiredChatMediaObjectKey(expired.id, expired.objectKey, tx);
          } catch (error) {
            result.failedFiles += 1;
            logger.error({ err: error, mediaId: expired.id }, "Unable to expire chat attachment; it will be retried");
          }
        }
      }

      if (dryRun) {
        logger.info({
          dryRun: true,
          candidateIds,
          candidateFiles: result.candidateFiles,
          candidateBytes: result.candidateBytes,
          deleted: 0,
        }, "Chat attachment expiration dry run completed");
        await tx.insert(chatMediaExpirationStateTable).values({
          jobName: expirationJobName,
          dryRunCompletedAt: now,
          candidateFiles: result.candidateFiles,
          candidateBytes: result.candidateBytes,
        }).onConflictDoNothing({
          target: chatMediaExpirationStateTable.jobName,
        });
      } else {
        logger.info({
          dryRun: false,
          candidateFiles: result.candidateFiles,
          candidateBytes: result.candidateBytes,
          filesFreed: result.filesFreed,
          bytesFreed: result.bytesFreed,
          filesMissing: result.filesMissing,
          failedFiles: result.failedFiles,
        }, "Chat attachment expiration completed");
      }
      return result;
    });
  } catch (error) {
    logger.error({
      err: error,
      dryRun: result.dryRun,
      candidateFiles: result.candidateFiles,
      candidateBytes: result.candidateBytes,
      filesFreed: result.filesFreed,
      bytesFreed: result.bytesFreed,
    }, "Chat attachment expiration run stopped");
    throw error;
  } finally {
    runInProgress = false;
  }
}
