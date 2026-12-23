export interface MatchingViewer {
  userId: string;
  userStatus: string;
  deletedAt: Date | null;
  age: number;
  profile: {
    displayName: string;
    birthDate: string;
    city: string;
    countryCode: string;
    bio: string;
    gender: string | null;
    interests: string[];
    intention: string;
    visibilityStatus: string;
  };
  preferences: {
    ageMin: number;
    ageMax: number;
    intentions: string[];
    interests: string[];
    cities: string[];
  };
}

export type DiscoveryGender = "male" | "female";

export type PublicProfileIntention =
  | "long-term"
  | "short-term"
  | "casual"
  | "friendship"
  | "marriage"
  | "unsure";

export function normalizePublicProfileIntention(
  value: string | null | undefined,
): PublicProfileIntention {
  const normalized = (value ?? "").trim().toLowerCase();
  if (normalized === "relationship" || normalized === "long") {
    return "long-term";
  }
  if (normalized === "short") {
    return "short-term";
  }
  switch (normalized) {
    case "long-term":
    case "short-term":
    case "casual":
    case "friendship":
    case "marriage":
    case "unsure":
      return normalized;
    default:
      return "unsure";
  }
}

export function oppositeDiscoveryGender(
  gender: string | null,
): DiscoveryGender | null {
  if (gender === "male") return "female";
  if (gender === "female") return "male";
  return null;
}

export function discoveryGenderBlockReason(
  gender: string | null,
): "GENDER_NOT_SET" | null {
  return oppositeDiscoveryGender(gender) ? null : "GENDER_NOT_SET";
}

export function isCompatibleDiscoveryGender(
  viewerGender: string | null,
  candidateGender: string | null,
): boolean {
  const expectedGender = oppositeDiscoveryGender(viewerGender);
  return (
    expectedGender !== null &&
    (candidateGender === expectedGender ||
      candidateGender === null ||
      candidateGender === "unspecified")
  );
}

export function isEligibleViewer(
  viewer: MatchingViewer | null,
): viewer is MatchingViewer {
  return Boolean(
    viewer &&
      viewer.userStatus === "active" &&
      viewer.deletedAt === null &&
      viewer.profile.visibilityStatus === "active" &&
      viewer.age >= 18,
  );
}

export function isPositiveSwipe(action: "like" | "pass" | "super"): boolean {
  return action === "like" || action === "super";
}

export function canonicalUserPair(
  firstUserId: string,
  secondUserId: string,
): [string, string] {
  return firstUserId < secondUserId
    ? [firstUserId, secondUserId]
    : [secondUserId, firstUserId];
}
