import assert from "node:assert/strict";
import test from "node:test";
import {
  applyConfirmedProfilePhoto,
  getProfileCompletenessMessages,
  shouldClearPromptAfterPhotoUpload,
} from "../utils/profile-photo-state.ts";

const account = {
  userId: "user-1",
  email: "person@example.test",
  requiresPasswordChange: false,
  profile: {
    userId: "user-1",
    username: "person",
    displayName: "Test Person",
    birthDate: "1995-01-01",
    gender: "female",
    city: "Lilongwe",
    countryCode: "MW",
    bio: "Hello",
    interests: ["music"],
    intention: "long-term",
    visibilityStatus: "active",
    verificationStatus: "unverified",
    hasPhoto: false,
    photoId: "woman-01",
    photoUrl: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  },
};

test("a confirmed photo immediately marks the signed-in profile as having a photo", () => {
  const updated = applyConfirmedProfilePhoto(
    account,
    "https://media.example.test/profile-photo",
  );

  assert.equal(updated.profile.hasPhoto, true);
  assert.equal(updated.profile.photoUrl, "https://media.example.test/profile-photo");
  assert.equal(updated.userId, account.userId);
  assert.equal(updated.profile.bio, account.profile.bio);
  assert.equal(account.profile.hasPhoto, false);
  assert.equal(account.profile.photoUrl, null);
});

test("cancelled or failed uploads without a confirmed URL leave profile state unchanged", () => {
  assert.equal(applyConfirmedProfilePhoto(account, undefined), account);
  assert.equal(applyConfirmedProfilePhoto(account, null), account);
  assert.equal(account.profile.hasPhoto, false);
});

test("photo-related reminders stop after the profile has a confirmed photo", () => {
  assert.deepEqual(getProfileCompletenessMessages(false), [
    "Someone might want to see your picture",
    "Add a photo to stand out",
  ]);
  assert.deepEqual(getProfileCompletenessMessages(true), [
    "A complete profile gets more matches",
  ]);
});

test("the active completeness prompt clears only when a photo becomes available", () => {
  assert.equal(shouldClearPromptAfterPhotoUpload(false, true), true);
  assert.equal(shouldClearPromptAfterPhotoUpload(false, false), false);
  assert.equal(shouldClearPromptAfterPhotoUpload(true, true), false);
});
