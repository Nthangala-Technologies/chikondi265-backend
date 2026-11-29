import cron from "node-cron";
import { logger } from "../../lib/logger";
import { runChatMediaExpiration } from "./expiration";

export const chatMediaExpirationCron = "* * * * *";

export function startChatMediaExpirationScheduler() {
  const task = cron.schedule(chatMediaExpirationCron, () => {
    void runChatMediaExpiration().catch((error) => {
      logger.error({ err: error }, "Chat attachment expiration run failed");
    });
  });

  logger.info({
    schedule: chatMediaExpirationCron,
    liveRequested: process.env.RETENTION_LIVE === "true",
    dryRunFirst: true,
  }, "Chat attachment expiration scheduler started");
  return task;
}
