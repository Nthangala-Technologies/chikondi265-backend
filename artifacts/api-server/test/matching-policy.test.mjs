import assert from "node:assert/strict";
import test from "node:test";
import { GetDiscoveryResponse } from "@workspace/api-zod";
import {
  canonicalUserPair,
  discoveryGenderBlockReason,
  isCompatibleDiscoveryGender,
  isEligibleViewer,
  isPositiveSwipe,
  normalizePublicProfileIntention,
  oppositeDiscoveryGender,
} from "../src/modules/matching/policy.ts";

const eligibleViewer = {
  userId: "00000000-0000-0000-0000-000000000001",
  userStatus: "active",
  deletedAt: null,
  age: 18,
  profile: {
    displayName: "Test",
    birthDate: "2008-01-01",
    city: "Lilongwe",
    countryCode: "MW",
    bio: "",
    gender: "male",
    interests: [],
    intention: "long-term",
    visibilityStatus: "active",
  },
  preferences: {
    ageMin: 18,
    ageMax: 99,
    intentions: [],
    interests: [],
    cities: [],
  },
};

test("requires an active, visible adult profile", () => {
  assert.equal(isEligibleViewer(eligibleViewer), true);
  assert.equal(isEligibleViewer(null), false);
  assert.equal(
    isEligibleViewer({ ...eligibleViewer, userStatus: "suspended" }),
    false,
  );
  assert.equal(
    isEligibleViewer({ ...eligibleViewer, deletedAt: new Date() }),
    false,
  );
  assert.equal(
    isEligibleViewer({
      ...eligibleViewer,
      profile: { ...eligibleViewer.profile, visibilityStatus: "paused" },
    }),
    false,
  );
  assert.equal(isEligibleViewer({ ...eligibleViewer, age: 17 }), false);
});

test("matches opposite and gender-neutral profiles in discovery", () => {
  assert.equal(oppositeDiscoveryGender("male"), "female");
  assert.equal(oppositeDiscoveryGender("female"), "male");
  assert.equal(isCompatibleDiscoveryGender("male", "female"), true);
  assert.equal(isCompatibleDiscoveryGender("female", "male"), true);
  assert.equal(isCompatibleDiscoveryGender("male", "male"), false);
  assert.equal(isCompatibleDiscoveryGender("female", "female"), false);
  assert.equal(isCompatibleDiscoveryGender("male", null), true);
  assert.equal(isCompatibleDiscoveryGender("female", null), true);
  assert.equal(isCompatibleDiscoveryGender("male", "unspecified"), true);
  assert.equal(isCompatibleDiscoveryGender("female", "unspecified"), true);
});

test("blocks discovery for null and unspecified viewer genders", () => {
  for (const gender of [null, "unspecified"]) {
    assert.equal(oppositeDiscoveryGender(gender), null);
    assert.equal(discoveryGenderBlockReason(gender), "GENDER_NOT_SET");
    assert.equal(isCompatibleDiscoveryGender(gender, "male"), false);
    assert.equal(isCompatibleDiscoveryGender(gender, "female"), false);
  }

  assert.equal(discoveryGenderBlockReason("male"), null);
  assert.equal(discoveryGenderBlockReason("female"), null);
});

test("accepts the empty discovery response for a missing gender", () => {
  assert.deepEqual(
    GetDiscoveryResponse.parse({
      items: [],
      nextCursor: null,
      reason: "GENDER_NOT_SET",
    }),
    {
      items: [],
      nextCursor: null,
      reason: "GENDER_NOT_SET",
    },
  );
});

test("treats like and super as positive swipes, but not pass", () => {
  assert.equal(isPositiveSwipe("like"), true);
  assert.equal(isPositiveSwipe("super"), true);
  assert.equal(isPositiveSwipe("pass"), false);
});

test("canonicalizes a pair consistently regardless of swipe direction", () => {
  const first = "00000000-0000-0000-0000-000000000001";
  const second = "00000000-0000-0000-0000-000000000002";
  assert.deepEqual(canonicalUserPair(first, second), [first, second]);
  assert.deepEqual(canonicalUserPair(second, first), [first, second]);
});

test("normalizes legacy, cased, and unexpected profile intentions without throwing", () => {
  assert.equal(normalizePublicProfileIntention("long-term"), "long-term");
  assert.equal(normalizePublicProfileIntention("LONG"), "long-term");
  assert.equal(normalizePublicProfileIntention("relationship"), "long-term");
  assert.equal(normalizePublicProfileIntention("SHORT"), "short-term");
  assert.equal(normalizePublicProfileIntention(" Marriage "), "marriage");
  assert.equal(normalizePublicProfileIntention("unexpected-value"), "unsure");
  assert.equal(normalizePublicProfileIntention(null), "unsure");
});
