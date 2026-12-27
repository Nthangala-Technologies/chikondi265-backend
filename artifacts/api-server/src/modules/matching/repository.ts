import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  gt,
  inArray,
  isNull,
  ilike,
  ne,
  notExists,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  blocksTable,
  connectionsTable,
  db,
  messagesTable,
  profilePhotosTable,
  profilesTable,
  swipesTable,
  userPreferencesTable,
  usersTable,
} from "@workspace/db";
import {
  canonicalUserPair,
  isEligibleViewer,
  isPositiveSwipe,
  normalizePublicProfileIntention,
  oppositeDiscoveryGender,
  type MatchingViewer,
  type PublicProfileIntention,
} from "./policy";
import {
  avatarIdFromObjectKey,
  defaultAvatarForUser,
  profilePhotoUrlFromObjectKey,
  type GeneratedProfileAvatarId,
} from "../profiles/avatars";
import { findActiveSubscription } from "../subscriptions/repository";
import { isOnlineAt } from "../presence/policy";

type MatchingExecutor = Pick<typeof db, "select">;

export type SwipeRejection =
  | { rule: "viewer_gender_not_set" }
  | {
      rule: "own_rules";
      failed: Array<"gender" | "age" | "intention" | "district" | "interests">;
    }
  | { rule: "their_rules" };

export interface PublicProfile {
  userId: string;
  displayName: string;
  age: number;
  city: string;
  countryCode: string;
  bio: string;
  interests: string[];
  intention: PublicProfileIntention;
  verificationStatus: string;
  is_online: boolean;
  photoId: GeneratedProfileAvatarId;
}

export interface ConnectionView {
  id: string;
  status: string;
  matchedAt: Date;
  isChatEligible: boolean;
  otherProfile: PublicProfile | null;
  lastMessage: {
    body: string;
    senderUserId: string;
    createdAt: string;
  } | null;
}

export interface IncomingLikeView {
  action: "like" | "super";
  createdAt: Date;
  profile: PublicProfile;
}

export interface UserNotification {
  id: string;
  kind: "like" | "match" | "message";
  title: string;
  body: string;
  createdAt: Date;
  userId: string | null;
  connectionId: string | null;
}

const profileAge = (birthDate: typeof profilesTable.birthDate) =>
  sql<number>`date_part('year', age(current_date, ${birthDate}))::int`;

function textArrayParam(values: string[]) {
  return values.length > 0
    ? sql`ARRAY[${sql.join(
        values.map((value) => sql`${value}`),
        sql`, `,
      )}]::text[]`
    : sql`'{}'::text[]`;
}

export async function getMatchingViewer(
  executor: MatchingExecutor,
  userId: string,
): Promise<MatchingViewer | null> {
  const [row] = await executor
    .select({
      userId: usersTable.id,
      userStatus: usersTable.status,
      deletedAt: usersTable.deletedAt,
      age: profileAge(profilesTable.birthDate),
      displayName: profilesTable.displayName,
      birthDate: profilesTable.birthDate,
      city: profilesTable.city,
      countryCode: profilesTable.countryCode,
      bio: profilesTable.bio,
      gender: profilesTable.gender,
      profileInterests: profilesTable.interests,
      intention: profilesTable.intention,
      visibilityStatus: profilesTable.visibilityStatus,
      ageMin: userPreferencesTable.ageMin,
      ageMax: userPreferencesTable.ageMax,
      preferenceIntentions: userPreferencesTable.intentions,
      preferenceInterests: userPreferencesTable.interests,
      preferenceCities: userPreferencesTable.cities,
    })
    .from(usersTable)
    .innerJoin(profilesTable, eq(profilesTable.userId, usersTable.id))
    .leftJoin(
      userPreferencesTable,
      eq(userPreferencesTable.userId, usersTable.id),
    )
    .where(eq(usersTable.id, userId))
    .limit(1);

  if (!row) return null;

  return {
    userId: row.userId,
    userStatus: row.userStatus,
    deletedAt: row.deletedAt,
    age: row.age,
    profile: {
      displayName: row.displayName,
      birthDate: row.birthDate,
      city: row.city,
      countryCode: row.countryCode,
      bio: row.bio,
      gender: row.gender,
      interests: row.profileInterests,
      intention: row.intention,
      visibilityStatus: row.visibilityStatus,
    },
    preferences: {
      ageMin: row.ageMin ?? 18,
      ageMax: row.ageMax ?? 99,
      intentions: row.preferenceIntentions ?? [],
      interests: row.preferenceInterests ?? [],
      cities: row.preferenceCities ?? [],
    },
  };
}

// Interests are free text, so compare lower-cased words rather than whole
// strings. Very short words and fillers are ignored.
function interestTokens(values: SQL | typeof profilesTable.interests) {
  return sql`array(
    select token
    from regexp_split_to_table(
      lower(array_to_string(coalesce(${values}, '{}'::text[]), ' ')),
      '[^[:alnum:]]+'
    ) as token
    where length(token) >= 3 and token not in ('and', 'the', 'for')
  )`;
}

// A list with no usable words counts as no interest preference.
function interestsMatch(
  preferred: SQL | typeof profilesTable.interests,
  actual: SQL | typeof profilesTable.interests,
) {
  return sql`(
    cardinality(${interestTokens(preferred)}) = 0
    or ${interestTokens(preferred)} && ${interestTokens(actual)}
  )`;
}

// Eligibility rules are named so a rejected like can say which side failed.
function candidateRules(viewer: MatchingViewer) {
  const candidateAge = profileAge(profilesTable.birthDate);
  const expectedGender = oppositeDiscoveryGender(viewer.profile.gender);
  const rule = (...conditions: Array<SQL | undefined>) =>
    and(...conditions) ?? sql`true`;

  return {
    available: rule(
      eq(usersTable.status, "active"),
      isNull(usersTable.deletedAt),
      eq(profilesTable.visibilityStatus, "active"),
      gte(candidateAge, 18),
    ),
    gender: expectedGender
      ? rule(
          or(
            eq(profilesTable.gender, expectedGender),
            isNull(profilesTable.gender),
            eq(profilesTable.gender, "unspecified"),
          ),
        )
      : sql`false`,
    age: rule(
      gte(candidateAge, viewer.preferences.ageMin),
      sql`${candidateAge} <= ${viewer.preferences.ageMax}`,
    ),
    intention: rule(
      viewer.preferences.intentions.length > 0
        ? inArray(profilesTable.intention, viewer.preferences.intentions)
        : undefined,
    ),
    district: rule(
      viewer.preferences.cities.length > 0
        ? inArray(profilesTable.city, viewer.preferences.cities)
        : undefined,
    ),
    interests: interestsMatch(
      textArrayParam(viewer.preferences.interests),
      profilesTable.interests,
    ),
    theirRules: rule(
      sql`coalesce(${userPreferencesTable.ageMin}, 18) <= ${viewer.age}`,
      sql`coalesce(${userPreferencesTable.ageMax}, 99) >= ${viewer.age}`,
      or(
        sql`cardinality(coalesce(${userPreferencesTable.intentions}, '{}'::text[])) = 0`,
        sql`${viewer.profile.intention} = ANY(coalesce(${userPreferencesTable.intentions}, '{}'::text[]))`,
      ),
      or(
        sql`cardinality(coalesce(${userPreferencesTable.cities}, '{}'::text[])) = 0`,
        sql`${viewer.profile.city} = ANY(coalesce(${userPreferencesTable.cities}, '{}'::text[]))`,
      ),
      interestsMatch(
        sql`${userPreferencesTable.interests}`,
        textArrayParam(viewer.profile.interests),
      ),
    ),
  };
}

function candidateEligibility(viewer: MatchingViewer) {
  return Object.values(candidateRules(viewer));
}

async function explainRejectedSwipe(
  executor: MatchingExecutor,
  viewer: MatchingViewer,
  targetUserId: string,
): Promise<SwipeRejection | null> {
  const rules = candidateRules(viewer);
  const passes = (condition: SQL) => sql<boolean>`coalesce(${condition}, false)`;
  const [row] = await executor
    .select({
      available: passes(rules.available),
      gender: passes(rules.gender),
      age: passes(rules.age),
      intention: passes(rules.intention),
      district: passes(rules.district),
      interests: passes(rules.interests),
      theirRules: passes(rules.theirRules),
    })
    .from(profilesTable)
    .innerJoin(usersTable, eq(usersTable.id, profilesTable.userId))
    .leftJoin(
      userPreferencesTable,
      eq(userPreferencesTable.userId, profilesTable.userId),
    )
    .where(eq(profilesTable.userId, targetUserId))
    .limit(1);
  if (!row?.available) return null;
  if (!oppositeDiscoveryGender(viewer.profile.gender)) {
    return { rule: "viewer_gender_not_set" };
  }
  const own = (["gender", "age", "intention", "district", "interests"] as const)
    .filter((name) => !row[name]);
  if (own.length > 0) return { rule: "own_rules", failed: own };
  return row.theirRules ? null : { rule: "their_rules" };
}

function notBlockedEitherWay(
  viewerId: string,
  otherUserId: typeof profilesTable.userId | SQL<string> = profilesTable.userId,
  executor: MatchingExecutor = db,
) {
  return notExists(
    executor
      .select({ one: sql`1` })
      .from(blocksTable)
      .where(
        or(
          and(
            eq(blocksTable.blockerUserId, viewerId),
            eq(blocksTable.blockedUserId, otherUserId),
          ),
          and(
            eq(blocksTable.blockerUserId, otherUserId),
            eq(blocksTable.blockedUserId, viewerId),
          ),
        ),
      ),
  );
}

function notAlreadySwiped(
  viewerId: string,
  executor: MatchingExecutor = db,
) {
  return notExists(
    executor
      .select({ one: sql`1` })
      .from(swipesTable)
      .where(
        and(
          eq(swipesTable.actorUserId, viewerId),
          eq(swipesTable.targetUserId, profilesTable.userId),
        ),
      ),
  );
}

function notAlreadyConnected(
  viewerId: string,
  executor: MatchingExecutor = db,
) {
  return notExists(
    executor
      .select({ one: sql`1` })
      .from(connectionsTable)
      .where(
        or(
          and(
            eq(connectionsTable.userLowId, viewerId),
            eq(connectionsTable.userHighId, profilesTable.userId),
          ),
          and(
            eq(connectionsTable.userHighId, viewerId),
            eq(connectionsTable.userLowId, profilesTable.userId),
          ),
        ),
      ),
  );
}

export async function findDiscoveryPage(
  viewer: MatchingViewer,
  limit: number,
  after?: string,
  includeSwiped = false,
): Promise<{ items: PublicProfile[]; nextCursor: string | null }> {
  const rows = await db
    .select({
      userId: profilesTable.userId,
      displayName: profilesTable.displayName,
      age: profileAge(profilesTable.birthDate),
      city: profilesTable.city,
      countryCode: profilesTable.countryCode,
      bio: profilesTable.bio,
      interests: profilesTable.interests,
      intention: profilesTable.intention,
      verificationStatus: profilesTable.verificationStatus,
      lastSeenAt: usersTable.lastSeenAt,
    })
    .from(profilesTable)
    .innerJoin(usersTable, eq(usersTable.id, profilesTable.userId))
    .leftJoin(
      userPreferencesTable,
      eq(userPreferencesTable.userId, profilesTable.userId),
    )
    .where(
      and(
        ...candidateEligibility(viewer),
        ne(profilesTable.userId, viewer.userId),
        includeSwiped ? undefined : notAlreadySwiped(viewer.userId),
        notAlreadyConnected(viewer.userId),
        notBlockedEitherWay(viewer.userId),
        after ? gt(profilesTable.userId, after) : undefined,
      ),
    )
    .orderBy(asc(profilesTable.userId))
    .limit(limit + 1);

  const hasMore = rows.length > limit;
  const page = hasMore ? rows.slice(0, limit) : rows;
  return {
    items: await attachPhotoIds(
      page.map((profile) => ({
        ...profile,
        intention: normalizePublicProfileIntention(profile.intention),
      })),
    ),
    nextCursor: hasMore ? (page.at(-1)?.userId ?? null) : null,
  };
}

export async function findSearchProfiles(
  viewerId: string,
  query: string,
) {
  const pattern = `%${query.trim()}%`;
  const rows = await db
    .select({
      userId: profilesTable.userId,
      username: profilesTable.username,
      displayName: profilesTable.displayName,
      age: profileAge(profilesTable.birthDate),
      city: profilesTable.city,
      countryCode: profilesTable.countryCode,
      bio: profilesTable.bio,
      interests: profilesTable.interests,
      intention: profilesTable.intention,
      verificationStatus: profilesTable.verificationStatus,
      lastSeenAt: usersTable.lastSeenAt,
    })
    .from(profilesTable)
    .innerJoin(usersTable, eq(usersTable.id, profilesTable.userId))
    .where(
      and(
        eq(usersTable.status, "active"),
        isNull(usersTable.deletedAt),
        eq(profilesTable.visibilityStatus, "active"),
        gte(profileAge(profilesTable.birthDate), 18),
        ne(profilesTable.userId, viewerId),
        or(
          ilike(profilesTable.username, pattern),
          ilike(profilesTable.displayName, pattern),
        ),
        notBlockedEitherWay(viewerId),
      ),
    )
    .orderBy(asc(profilesTable.displayName), asc(profilesTable.userId))
    .limit(20);

  return attachPhotoIds(
    rows.map((profile) => ({
      ...profile,
      intention: normalizePublicProfileIntention(profile.intention),
    })),
  );
}

function incomingLikeFilters(
  userId: string,
  after: Date | null,
  executor: MatchingExecutor = db,
) {
  return and(
    eq(swipesTable.targetUserId, userId),
    inArray(swipesTable.action, ["like", "super"]),
    eq(usersTable.status, "active"),
    isNull(usersTable.deletedAt),
    eq(profilesTable.visibilityStatus, "active"),
    gte(profileAge(profilesTable.birthDate), 18),
    notAlreadySwiped(userId, executor),
    notAlreadyConnected(userId, executor),
    notBlockedEitherWay(userId, profilesTable.userId, executor),
    after ? gt(swipesTable.createdAt, after) : undefined,
  );
}

export async function countNewIncomingLikes(
  userId: string,
  after: Date | null,
  executor: MatchingExecutor = db,
): Promise<number> {
  const [row] = await executor
    .select({ value: count() })
    .from(swipesTable)
    .innerJoin(usersTable, eq(usersTable.id, swipesTable.actorUserId))
    .innerJoin(profilesTable, eq(profilesTable.userId, usersTable.id))
    .where(incomingLikeFilters(userId, after, executor));
  return Number(row?.value ?? 0);
}

export async function countNewMatches(
  userId: string,
  after: Date | null,
  executor: MatchingExecutor = db,
): Promise<number> {
  const [row] = await executor
    .select({ value: count() })
    .from(connectionsTable)
    .innerJoin(
      profilesTable,
      eq(profilesTable.userId, otherParticipantId(userId)),
    )
    .innerJoin(
      usersTable,
      eq(usersTable.id, otherParticipantId(userId)),
    )
    .where(and(
      or(
        eq(connectionsTable.userLowId, userId),
        eq(connectionsTable.userHighId, userId),
      ),
      inArray(connectionsTable.status, ["matched", "chat_enabled"]),
      eq(usersTable.status, "active"),
      isNull(usersTable.deletedAt),
      gte(profileAge(profilesTable.birthDate), 18),
      after ? gt(connectionsTable.matchedAt, after) : undefined,
    ));
  return Number(row?.value ?? 0);
}

export async function findIncomingLikes(
  userId: string,
): Promise<IncomingLikeView[]> {
  const rows = await db
    .select({
      action: swipesTable.action,
      createdAt: swipesTable.createdAt,
      userId: profilesTable.userId,
      displayName: profilesTable.displayName,
      age: profileAge(profilesTable.birthDate),
      city: profilesTable.city,
      countryCode: profilesTable.countryCode,
      bio: profilesTable.bio,
      interests: profilesTable.interests,
      intention: profilesTable.intention,
      verificationStatus: profilesTable.verificationStatus,
      lastSeenAt: usersTable.lastSeenAt,
    })
    .from(swipesTable)
    .innerJoin(usersTable, eq(usersTable.id, swipesTable.actorUserId))
    .innerJoin(profilesTable, eq(profilesTable.userId, usersTable.id))
    .where(incomingLikeFilters(userId, null))
    .orderBy(desc(swipesTable.createdAt))
    .limit(50);

  const profiles = await attachPhotoIds(
    rows.map((profile) => ({
      ...profile,
      intention: normalizePublicProfileIntention(profile.intention),
    })),
  );
  return profiles.map((row) => {
    const { action, createdAt, ...profile } = row;
    return {
      action: action as "like" | "super",
      createdAt,
      profile,
    };
  });
}

export async function findUserNotifications(
  userId: string,
): Promise<UserNotification[]> {
  const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const notifications: UserNotification[] = [];
  const [likes, connections, unreadMessages] = await Promise.all([
    findIncomingLikes(userId),
    findConnectionsForUser(userId),
    findActiveSubscription(userId).then((subscription) => !subscription ? [] : db
      .select({
        id: messagesTable.id,
        connectionId: messagesTable.connectionId,
        senderUserId: messagesTable.senderUserId,
        displayName: profilesTable.displayName,
        createdAt: messagesTable.createdAt,
      })
      .from(messagesTable)
      .innerJoin(
        connectionsTable,
        eq(connectionsTable.id, messagesTable.connectionId),
      )
      .innerJoin(usersTable, eq(usersTable.id, messagesTable.senderUserId))
      .innerJoin(profilesTable, eq(profilesTable.userId, messagesTable.senderUserId))
      .where(
        and(
          or(
            eq(connectionsTable.userLowId, userId),
            eq(connectionsTable.userHighId, userId),
          ),
          inArray(connectionsTable.status, ["matched", "chat_enabled"]),
          isNull(connectionsTable.closedAt),
          ne(messagesTable.senderUserId, userId),
          isNull(messagesTable.readAt),
          gte(messagesTable.createdAt, since),
          eq(usersTable.status, "active"),
          isNull(usersTable.deletedAt),
          notBlockedEitherWay(userId),
        ),
      )
      .orderBy(desc(messagesTable.createdAt))
      .limit(30)),
  ]);

  for (const like of likes) {
    notifications.push({
      id: `like:${like.profile.userId}:${like.createdAt.toISOString()}`,
      kind: "like",
      title: "New like",
      body: `${like.profile.displayName} likes your profile.`,
      createdAt: like.createdAt,
      userId: like.profile.userId,
      connectionId: null,
    });
  }

  for (const connection of connections) {
    if (
      connection.status === "closed" ||
      connection.matchedAt < since ||
      !connection.otherProfile
    ) {
      continue;
    }
    notifications.push({
      id: `match:${connection.id}`,
      kind: "match",
      title: "You matched",
      body: `You and ${connection.otherProfile.displayName} liked each other.`,
      createdAt: connection.matchedAt,
      userId: connection.otherProfile.userId,
      connectionId: connection.id,
    });
  }

  for (const message of unreadMessages) {
    notifications.push({
      id: `message:${message.id}`,
      kind: "message",
      title: "New message",
      body: `${message.displayName} sent you a message.`,
      createdAt: message.createdAt,
      userId: message.senderUserId,
      connectionId: message.connectionId,
    });
  }

  return notifications
    .sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())
    .slice(0, 50);
}

async function isBlocked(
  executor: MatchingExecutor,
  userId: string,
  otherUserId: string,
): Promise<boolean> {
  const [block] = await executor
    .select({ one: sql`1` })
    .from(blocksTable)
    .where(
      or(
        and(
          eq(blocksTable.blockerUserId, userId),
          eq(blocksTable.blockedUserId, otherUserId),
        ),
        and(
          eq(blocksTable.blockerUserId, otherUserId),
          eq(blocksTable.blockedUserId, userId),
        ),
      ),
    )
    .limit(1);
  return Boolean(block);
}

export async function recordSwipe(
  actorUserId: string,
  targetUserId: string,
  action: "like" | "pass" | "super",
): Promise<
  | { error: "viewer_ineligible" | "target_unavailable" }
  | { error: "outside_rules"; rejection: SwipeRejection }
  | { targetUserId: string; action: "like" | "pass" | "super"; matched: boolean; connectionId: string | null }
> {
  return db.transaction(async (tx) => {
    const [userLowId, userHighId] = canonicalUserPair(
      actorUserId,
      targetUserId,
    );
    const pairLockKey = `${userLowId}:${userHighId}`;
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${pairLockKey}, 0))`,
    );

    const viewer = await getMatchingViewer(tx, actorUserId);
    if (!isEligibleViewer(viewer)) return { error: "viewer_ineligible" };
    if (actorUserId === targetUserId) return { error: "target_unavailable" };

    const [target] = await tx
      .select({ userId: profilesTable.userId })
      .from(profilesTable)
      .innerJoin(usersTable, eq(usersTable.id, profilesTable.userId))
      .leftJoin(
        userPreferencesTable,
        eq(userPreferencesTable.userId, profilesTable.userId),
      )
      .where(
        and(
          eq(profilesTable.userId, targetUserId),
          ...candidateEligibility(viewer),
        ),
      )
      .limit(1);
    // A block is checked first so the explanation can never reveal it.
    if (await isBlocked(tx, actorUserId, targetUserId)) {
      return { error: "target_unavailable" };
    }
    if (!target) {
      const rejection = await explainRejectedSwipe(tx, viewer, targetUserId);
      return rejection
        ? { error: "outside_rules", rejection }
        : { error: "target_unavailable" };
    }

    await tx
      .insert(swipesTable)
      .values({ actorUserId, targetUserId, action })
      .onConflictDoUpdate({
        target: [swipesTable.actorUserId, swipesTable.targetUserId],
        set: { action, createdAt: new Date() },
      });

    if (!isPositiveSwipe(action)) {
      return { targetUserId, action, matched: false, connectionId: null };
    }

    const [reciprocalSwipe] = await tx
      .select({ action: swipesTable.action })
      .from(swipesTable)
      .where(
        and(
          eq(swipesTable.actorUserId, targetUserId),
          eq(swipesTable.targetUserId, actorUserId),
          inArray(swipesTable.action, ["like", "super"]),
        ),
      )
      .limit(1);

    if (!reciprocalSwipe || (await isBlocked(tx, actorUserId, targetUserId))) {
      return { targetUserId, action, matched: false, connectionId: null };
    }

    const [created] = await tx
      .insert(connectionsTable)
      .values({ userLowId, userHighId })
      .onConflictDoNothing({
        target: [connectionsTable.userLowId, connectionsTable.userHighId],
      })
      .returning({
        id: connectionsTable.id,
        status: connectionsTable.status,
      });

    const [connection] = created
      ? [created]
      : await tx
          .select({
            id: connectionsTable.id,
            status: connectionsTable.status,
          })
          .from(connectionsTable)
          .where(
            and(
              eq(connectionsTable.userLowId, userLowId),
              eq(connectionsTable.userHighId, userHighId),
            ),
          )
          .limit(1);

    const isActiveConnection =
      connection?.status === "matched" ||
      connection?.status === "chat_enabled";
    return {
      targetUserId,
      action,
      matched: isActiveConnection,
      connectionId: isActiveConnection ? connection.id : null,
    };
  });
}

async function getPublicProfiles(
  userIds: string[],
): Promise<Map<string, PublicProfile>> {
  if (userIds.length === 0) return new Map();

  const rows = await db
    .select({
      userId: profilesTable.userId,
      displayName: profilesTable.displayName,
      age: profileAge(profilesTable.birthDate),
      city: profilesTable.city,
      countryCode: profilesTable.countryCode,
      bio: profilesTable.bio,
      interests: profilesTable.interests,
      intention: profilesTable.intention,
      verificationStatus: profilesTable.verificationStatus,
      lastSeenAt: usersTable.lastSeenAt,
    })
    .from(profilesTable)
    .innerJoin(usersTable, eq(usersTable.id, profilesTable.userId))
    .where(
      and(
        inArray(profilesTable.userId, userIds),
        eq(usersTable.status, "active"),
        isNull(usersTable.deletedAt),
        gte(profileAge(profilesTable.birthDate), 18),
      ),
    );

  const profiles = await attachPhotoIds(
    rows.map((profile) => ({
      ...profile,
      intention: normalizePublicProfileIntention(profile.intention),
    })),
  );
  return new Map(profiles.map((profile) => [profile.userId, profile]));
}

async function attachPhotoIds<
  T extends { userId: string; lastSeenAt: Date | null },
>(
  profiles: T[],
): Promise<
  Array<
    Omit<T, "lastSeenAt"> & {
      is_online: boolean;
      photoId: GeneratedProfileAvatarId;
      photoUrl: string | null;
    }
  >
> {
  if (profiles.length === 0) return [];

  const userIds = [...new Set(profiles.map((profile) => profile.userId))];
  const photos = await db
    .select({
      userId: profilePhotosTable.userId,
      objectKey: profilePhotosTable.objectKey,
    })
    .from(profilePhotosTable)
    .where(
      and(
        inArray(profilePhotosTable.userId, userIds),
        eq(profilePhotosTable.position, 0),
        eq(profilePhotosTable.moderationStatus, "approved"),
      ),
    );
  const photoKeys = new Map(photos.map((photo) => [photo.userId, photo.objectKey]));

  return profiles.map((profile) => {
    const objectKey = photoKeys.get(profile.userId);
    const { lastSeenAt, ...publicProfile } = profile;
    return {
      ...publicProfile,
      is_online: isOnlineAt(lastSeenAt),
      photoId:
        avatarIdFromObjectKey(objectKey) ??
        defaultAvatarForUser(profile.userId),
      photoUrl: profilePhotoUrlFromObjectKey(objectKey),
    };
  });
}

function otherParticipantId(userId: string) {
  return sql<string>`case
    when ${connectionsTable.userLowId} = ${userId}
    then ${connectionsTable.userHighId}
    else ${connectionsTable.userLowId}
  end`;
}

function isChatEligible(userId: string) {
  return sql<boolean>`(
    ${connectionsTable.status} in ('matched', 'chat_enabled')
    and ${connectionsTable.closedAt} is null
    and ${notBlockedEitherWay(userId, otherParticipantId(userId))}
  )`;
}

function latestMessagePreview(userId: string) {
  const clearedAt = sql`case
    when ${connectionsTable.userLowId} = ${userId}
    then ${connectionsTable.clearedAtUserLow}
    else ${connectionsTable.clearedAtUserHigh}
  end`;

  return sql<ConnectionView["lastMessage"]>`(
    select json_build_object(
      'body', ${messagesTable.body},
      'senderUserId', ${messagesTable.senderUserId},
      'createdAt', ${messagesTable.createdAt}
    )
    from ${messagesTable}
    where ${messagesTable.connectionId} = ${connectionsTable.id}
      and not (${messagesTable.deletedForUserIds} @> ${JSON.stringify([userId])}::jsonb)
      and (${clearedAt} is null or ${messagesTable.createdAt} > ${clearedAt})
    order by ${messagesTable.createdAt} desc, ${messagesTable.id} desc
    limit 1
  )`;
}

export async function findConnectionsForUser(
  userId: string,
): Promise<ConnectionView[]> {
  const rows = await db
    .select({
      id: connectionsTable.id,
      status: connectionsTable.status,
      matchedAt: connectionsTable.matchedAt,
      isChatEligible: isChatEligible(userId),
      otherUserId: otherParticipantId(userId),
      lastMessage: latestMessagePreview(userId),
    })
    .from(connectionsTable)
    .where(
      or(
        eq(connectionsTable.userLowId, userId),
        eq(connectionsTable.userHighId, userId),
      ),
    )
    .orderBy(desc(connectionsTable.updatedAt), desc(connectionsTable.id));

  const profiles = await getPublicProfiles(
    rows.map((connection) => connection.otherUserId),
  );
  return rows
    .filter((connection) => profiles.has(connection.otherUserId))
    .map(({ otherUserId: _otherUserId, ...connection }) => ({
      ...connection,
      otherProfile: profiles.get(_otherUserId)!,
    }));
}

export async function findConnectionForUser(
  userId: string,
  connectionId: string,
): Promise<ConnectionView | null> {
  const [row] = await db
    .select({
      id: connectionsTable.id,
      status: connectionsTable.status,
      matchedAt: connectionsTable.matchedAt,
      isChatEligible: isChatEligible(userId),
      otherUserId: otherParticipantId(userId),
      lastMessage: latestMessagePreview(userId),
    })
    .from(connectionsTable)
    .where(
      and(
        eq(connectionsTable.id, connectionId),
        or(
          eq(connectionsTable.userLowId, userId),
          eq(connectionsTable.userHighId, userId),
        ),
      ),
    )
    .limit(1);
  if (!row) return null;

  const profiles = await getPublicProfiles([row.otherUserId]);
  const otherProfile = profiles.get(row.otherUserId);
  if (!otherProfile) return null;

  return {
    id: row.id,
    status: row.status,
    matchedAt: row.matchedAt,
    isChatEligible: row.isChatEligible,
    otherProfile,
    lastMessage: row.lastMessage,
  };
}
