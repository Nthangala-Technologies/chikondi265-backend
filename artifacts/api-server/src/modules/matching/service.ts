import { db } from "@workspace/db";
import { ApiError } from "../../middleware/error-handler";
import { publishUserDataUpdates } from "../realtime/service";
import {
  findConnectionForUser,
  findConnectionsForUser,
  findDiscoveryPage,
  findIncomingLikes,
  findSearchProfiles,
  findUserNotifications,
  getMatchingViewer,
  recordSwipe as persistSwipe,
  type SwipeRejection,
} from "./repository";
import {
  discoveryGenderBlockReason,
  isEligibleViewer,
} from "./policy";
import {
  getUserActivityReads,
  isActivityNew,
} from "../unread/service";

export async function getDiscovery(
  userId: string,
  limit: number,
  after?: string,
  includeSwiped = false,
) {
  const viewer = await getMatchingViewer(db, userId);
  if (!isEligibleViewer(viewer)) {
    throw new ApiError(
      403,
      "FORBIDDEN",
      "An active profile for an adult account is required for discovery.",
    );
  }

  const reason = discoveryGenderBlockReason(viewer.profile.gender);
  if (reason) {
    return {
      items: [],
      nextCursor: null,
      reason,
    };
  }

  const page = await findDiscoveryPage(viewer, limit, after, includeSwiped);
  return {
    ...page,
    items: page.items.filter((profile) => profile.userId !== viewer.userId),
  };
}

export async function searchPublicProfiles(userId: string, query: string) {
  return findSearchProfiles(userId, query);
}

function rejectionMessage(rejection: SwipeRejection): string {
  if (rejection.rule === "viewer_gender_not_set") {
    return "Choose Female or Male in Edit profile before you like someone. Unspecified means you can't match yet.";
  }
  if (rejection.rule === "their_rules") {
    return "You can't like this person because your profile is outside their Discover preferences.";
  }
  const labels = {
    gender: "gender (Discover matches women with men)",
    age: "age range",
    intention: "intentions",
    district: "districts",
    interests: "shared interests",
  };
  const failed = rejection.failed.map((name) => labels[name]).join(", ");
  return `This profile is outside your Discover rules: ${failed}. Check your preferences to like them.`;
}

export async function recordUserSwipe(
  userId: string,
  targetUserId: string,
  action: "like" | "pass" | "super",
) {
  const result = await persistSwipe(userId, targetUserId, action);
  if ("error" in result) {
    if (result.error === "viewer_ineligible") {
      throw new ApiError(
        403,
        "FORBIDDEN",
        "An active profile for an adult account is required to swipe.",
      );
    }
    if (result.error === "outside_rules") {
      throw new ApiError(409, "CONFLICT", rejectionMessage(result.rejection));
    }
    throw new ApiError(404, "NOT_FOUND", "The target profile is not available.");
  }
  await publishUserDataUpdates([userId, targetUserId]);
  return result;
}

export async function getUserConnections(userId: string) {
  const [connections, reads] = await Promise.all([
    findConnectionsForUser(userId),
    getUserActivityReads(userId),
  ]);
  return connections.map((connection) => ({
    ...connection,
    isNew:
      connection.status !== "closed" &&
      isActivityNew(connection.matchedAt, reads.lastSeenMatchesAt),
  }));
}

export async function getIncomingLikes(userId: string) {
  const [likes, reads] = await Promise.all([
    findIncomingLikes(userId),
    getUserActivityReads(userId),
  ]);
  return likes.map((like) => ({
    ...like,
    isNew: isActivityNew(like.createdAt, reads.lastSeenLikesAt),
  }));
}

export async function getUserNotifications(userId: string) {
  return findUserNotifications(userId);
}

export async function getUserConnection(userId: string, connectionId: string) {
  const [connection, reads] = await Promise.all([
    findConnectionForUser(userId, connectionId),
    getUserActivityReads(userId),
  ]);
  if (!connection) {
    throw new ApiError(
      404,
      "NOT_FOUND",
      "Connection not found or not accessible.",
    );
  }
  return {
    ...connection,
    isNew:
      connection.status !== "closed" &&
      isActivityNew(connection.matchedAt, reads.lastSeenMatchesAt),
  };
}
