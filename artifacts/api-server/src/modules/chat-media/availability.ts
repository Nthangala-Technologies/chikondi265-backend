import { ApiError } from "../../middleware/error-handler";

type ChatMediaAvailability = {
  objectKey: string | null;
  expiredAt: Date | null;
};

export function assertChatMediaAvailable<T extends ChatMediaAvailability>(
  media: T,
): asserts media is T & { objectKey: string } {
  if (media.expiredAt || !media.objectKey) {
    throw new ApiError(410, "ATTACHMENT_EXPIRED", "This attachment has expired.");
  }
}
