import { ApiError } from "../../middleware/error-handler";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function parseSafetyModeratorUserIds(
  configuredIds: string | undefined,
): Set<string> {
  return new Set(
    (configuredIds ?? "")
      .split(",")
      .map((id) => id.trim().toLowerCase())
      .filter((id) => uuidPattern.test(id)),
  );
}

export function hasConfiguredSafetyModerators(
  configuredIds = process.env.SAFETY_MODERATOR_USER_IDS,
): boolean {
  return parseSafetyModeratorUserIds(configuredIds).size > 0;
}

export function assertChatUploadsEnabled(
  configuredIds = process.env.SAFETY_MODERATOR_USER_IDS,
): void {
  if (!hasConfiguredSafetyModerators(configuredIds)) {
    throw new ApiError(
      503,
      "SERVICE_UNAVAILABLE",
      "Chat uploads are currently unavailable. Please try again later.",
    );
  }
}

export function isSafetyModerator(
  userId: string | undefined,
  configuredIds = process.env.SAFETY_MODERATOR_USER_IDS,
): boolean {
  if (!userId || !uuidPattern.test(userId)) return false;
  return parseSafetyModeratorUserIds(configuredIds).has(userId.toLowerCase());
}
