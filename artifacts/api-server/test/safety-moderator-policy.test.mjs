import assert from "node:assert/strict";
import test from "node:test";
import {
  assertChatUploadsEnabled,
  hasConfiguredSafetyModerators,
  isSafetyModerator,
  parseSafetyModeratorUserIds,
} from "../src/modules/safety/moderator-policy.ts";

const moderatorId = "7b3c9b25-5c09-4b1f-8453-4eb6a2dd91f7";
const otherUserId = "d0635f06-f59e-4fbd-9d17-c3e43b58e714";

test("moderator access denies everyone until the server allowlist is configured", () => {
  assert.equal(isSafetyModerator(moderatorId, undefined), false);
  assert.equal(isSafetyModerator(moderatorId, ""), false);
  assert.equal(isSafetyModerator(otherUserId, `${moderatorId},not-a-user-id`), false);
});

test("uploads remain unavailable until at least one valid moderator is configured", () => {
  assert.equal(hasConfiguredSafetyModerators(undefined), false);
  assert.equal(hasConfiguredSafetyModerators(""), false);
  assert.equal(hasConfiguredSafetyModerators("not-a-user-id"), false);
  assert.equal(hasConfiguredSafetyModerators(`${moderatorId},not-a-user-id`), true);
});

test("unconfigured attachment review gives uploaders a clear 503 response", () => {
  assert.throws(() => assertChatUploadsEnabled(""), {
    statusCode: 503,
    code: "SERVICE_UNAVAILABLE",
    message: "Chat uploads are currently unavailable. Please try again later.",
  });
  assert.doesNotThrow(() => assertChatUploadsEnabled(moderatorId));
});

test("moderator access matches only valid allowlisted user IDs", () => {
  assert.deepEqual(
    parseSafetyModeratorUserIds(` ${moderatorId.toUpperCase()}, not-a-user-id `),
    new Set([moderatorId]),
  );
  assert.equal(
    isSafetyModerator(moderatorId.toUpperCase(), ` ${moderatorId} ,${otherUserId} `),
    true,
  );
  assert.equal(
    isSafetyModerator(otherUserId, moderatorId),
    false,
  );
});
