import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";
import { and, eq, inArray, or, sql } from "drizzle-orm";
import {
  blocksTable,
  connectionsTable,
  db,
  profilesTable,
  swipesTable,
  userPreferencesTable,
  usersTable,
} from "@workspace/db";
import {
  getDiscovery,
  getIncomingLikes,
  getUserConnections,
  recordUserSwipe,
} from "../src/modules/matching/service.ts";
import {
  countNewIncomingLikes,
  findSearchProfiles,
} from "../src/modules/matching/repository.ts";

const integrationEnabled =
  process.env.RUN_DISCOVERY_INTEGRATION_TESTS === "1";

test(
  "public profile lists exclude unset gender and discovery retains its rules",
  { skip: !integrationEnabled },
  async () => {
    const databaseResult = await db.execute(sql`SELECT current_database() AS name`);
    const databaseName = databaseResult.rows[0]?.name;
    assert.equal(
      databaseName,
      "heliumdb",
      "Discovery integration tests are restricted to the development heliumdb database.",
    );

    const suffix = randomUUID();
    const femaleViewerCity = `FViewer-${suffix.slice(0, 6)}`;
    const femalePoolCity = `FPool-${suffix.slice(6, 12)}`;
    const maleViewerCity = `MViewer-${suffix.slice(12, 18)}`;
    const malePoolCity = `MPool-${suffix.slice(18, 24)}`;

    const definitions = [];
    const addUser = (key, gender, city, options = {}) => {
      const userId = randomUUID();
      const user = {
        key,
        userId,
        email: `discovery-${suffix}-${key}@example.test`,
        gender,
        city,
        intention: options.intention ?? "long-term",
        interests: options.interests ?? ["gold"],
        birthDate: options.birthDate ?? "1995-01-01",
        status: options.status ?? "active",
        deletedAt: options.deletedAt ?? null,
        visibilityStatus: options.visibilityStatus ?? "active",
        preferences: options.preferences,
      };
      definitions.push(user);
      return user;
    };

    const femaleViewer = addUser("female-viewer", "female", femaleViewerCity, {
      interests: ["blue"],
      preferences: {
        ageMin: 25,
        ageMax: 35,
        intentions: ["long-term"],
        cities: [femalePoolCity],
        interests: ["gold"],
      },
    });
    const femaleViewerSecond = addUser(
      "female-viewer-second",
      "female",
      femaleViewerCity,
      {
        interests: ["blue"],
        preferences: {
          ageMin: 25,
          ageMax: 35,
          intentions: ["long-term"],
          cities: [femalePoolCity],
          interests: ["gold"],
        },
      },
    );
    const maleViewer = addUser("male-viewer", "male", maleViewerCity, {
      interests: ["blue"],
      preferences: {
        ageMin: 25,
        ageMax: 35,
        intentions: ["long-term"],
        cities: [malePoolCity],
        interests: ["gold"],
      },
    });
    const maleViewerSecond = addUser(
      "male-viewer-second",
      "male",
      maleViewerCity,
      {
        interests: ["blue"],
        preferences: {
          ageMin: 25,
          ageMax: 35,
          intentions: ["long-term"],
          cities: [malePoolCity],
          interests: ["gold"],
        },
      },
    );
    const unspecifiedViewer = addUser(
      "unspecified-viewer",
      "unspecified",
      "Viewer",
    );
    const nullGenderViewer = addUser("null-gender-viewer", null, "Viewer");

    const femalePool = {
      // Matches the viewer's "gold" preference by word, ignoring case.
      plainMale: addUser("plain-male", "male", femalePoolCity, {
        interests: ["GOLD, music"],
      }),
      reciprocalMale: addUser(
        "reciprocal-male",
        "male",
        femalePoolCity,
        {
          interests: ["gold", "hiking"],
          preferences: {
            ageMin: 18,
            ageMax: 99,
            intentions: ["long-term"],
            cities: [femaleViewerCity],
            interests: ["blue"],
          },
        },
      ),
      nullGender: addUser("female-pool-null", null, femalePoolCity),
      unspecified: addUser(
        "female-pool-unspecified",
        "unspecified",
        femalePoolCity,
      ),
      swipedMale: addUser("swiped-male", "male", femalePoolCity),
      connectedMale: addUser("connected-male", "male", femalePoolCity),
      viewerBlockedMale: addUser("viewer-blocked-male", "male", femalePoolCity),
      blockerMale: addUser("blocker-male", "male", femalePoolCity),
      sameGenderIntentionLeak: addUser(
        "same-gender-intention-leak",
        "female",
        femalePoolCity,
        {
          preferences: {
            intentions: ["long-term"],
            cities: [],
            interests: [],
          },
        },
      ),
      sameGenderCityLeak: addUser(
        "same-gender-city-leak",
        "female",
        femalePoolCity,
        {
          preferences: {
            intentions: ["marriage"],
            cities: [femaleViewerCity],
            interests: [],
          },
        },
      ),
      sameGenderInterestLeak: addUser(
        "same-gender-interest-leak",
        "female",
        femalePoolCity,
        {
          preferences: {
            intentions: ["marriage"],
            cities: [`not-${femaleViewerCity}`],
            interests: ["gold"],
          },
        },
      ),
      underageLeak: addUser("underage-leak", "male", femalePoolCity, {
        birthDate: "2010-01-01",
        preferences: {
          intentions: ["long-term"],
          cities: [],
          interests: [],
        },
      }),
      suspendedLeak: addUser("suspended-leak", "male", femalePoolCity, {
        status: "suspended",
        preferences: {
          intentions: ["long-term"],
          cities: [],
          interests: [],
        },
      }),
      deletedLeak: addUser("deleted-leak", "male", femalePoolCity, {
        deletedAt: new Date(),
        preferences: {
          intentions: ["long-term"],
          cities: [],
          interests: [],
        },
      }),
      pausedLeak: addUser("paused-leak", "male", femalePoolCity, {
        visibilityStatus: "paused",
        preferences: {
          intentions: ["long-term"],
          cities: [],
          interests: [],
        },
      }),
    };

    const malePool = {
      plainFemale: addUser("plain-female", "female", malePoolCity),
      reciprocalFemale: addUser(
        "reciprocal-female",
        "female",
        malePoolCity,
        {
          interests: ["gold", "hiking"],
          preferences: {
            ageMin: 18,
            ageMax: 99,
            intentions: ["long-term"],
            cities: [maleViewerCity],
            interests: ["blue"],
          },
        },
      ),
      nullGender: addUser("male-pool-null", null, malePoolCity),
      unspecified: addUser(
        "male-pool-unspecified",
        "unspecified",
        malePoolCity,
      ),
      sameGenderIntentionLeak: addUser(
        "male-same-gender-intention-leak",
        "male",
        malePoolCity,
        {
          preferences: {
            intentions: ["long-term"],
            cities: [],
            interests: [],
          },
        },
      ),
      sameGenderCityLeak: addUser(
        "male-same-gender-city-leak",
        "male",
        malePoolCity,
        {
          preferences: {
            intentions: ["marriage"],
            cities: [maleViewerCity],
            interests: [],
          },
        },
      ),
      sameGenderInterestLeak: addUser(
        "male-same-gender-interest-leak",
        "male",
        malePoolCity,
        {
          preferences: {
            intentions: ["marriage"],
            cities: [`not-${maleViewerCity}`],
            interests: ["gold"],
          },
        },
      ),
    };

    const userIds = definitions.map((user) => user.userId);
    const createdAt = new Date();

    try {
      await db.insert(usersTable).values(
        definitions.map((user) => ({
          id: user.userId,
          authProvider: "discovery-integration-test",
          authSubject: user.userId,
          email: user.email,
          status: user.status,
          deletedAt: user.deletedAt,
          createdAt,
          updatedAt: createdAt,
        })),
      );

      await db.insert(profilesTable).values(
        definitions.map((user) => ({
          userId: user.userId,
          displayName: user.key,
          birthDate: user.birthDate,
          gender: user.gender,
          city: user.city,
          countryCode: "MW",
          bio: `Integration fixture ${user.key}`,
          interests: user.interests,
          intention: user.intention,
          visibilityStatus: user.visibilityStatus,
        })),
      );

      const preferenceRows = definitions
        .filter((user) => user.preferences)
        .map((user) => ({
          userId: user.userId,
          ageMin: user.preferences.ageMin ?? 18,
          ageMax: user.preferences.ageMax ?? 99,
          intentions: user.preferences.intentions ?? [],
          cities: user.preferences.cities ?? [],
          interests: user.preferences.interests ?? [],
        }));
      await db.insert(userPreferencesTable).values(preferenceRows);

      const orderedPair = (first, second) =>
        first.userId < second.userId
          ? [first.userId, second.userId]
          : [second.userId, first.userId];
      const [lowId, highId] = orderedPair(femaleViewer, femalePool.connectedMale);
      const [nullGenderLowId, nullGenderHighId] = orderedPair(
        femaleViewer,
        femalePool.nullGender,
      );

      await db.insert(connectionsTable).values([
        {
          userLowId: lowId,
          userHighId: highId,
          status: "matched",
        },
        {
          userLowId: nullGenderLowId,
          userHighId: nullGenderHighId,
          status: "chat_enabled",
        },
      ]);
      await db.insert(blocksTable).values([
        {
          blockerUserId: femaleViewer.userId,
          blockedUserId: femalePool.viewerBlockedMale.userId,
        },
        {
          blockerUserId: femalePool.blockerMale.userId,
          blockedUserId: femaleViewer.userId,
        },
      ]);
      await db.insert(swipesTable).values({
        actorUserId: femaleViewer.userId,
        targetUserId: femalePool.swipedMale.userId,
        action: "pass",
      });

      const femaleExpected = [
        femalePool.plainMale.userId,
        femalePool.reciprocalMale.userId,
      ].sort();
      const maleExpected = [
        malePool.plainFemale.userId,
        malePool.reciprocalFemale.userId,
      ].sort();

      const itemsFor = async (viewer) =>
        (await getDiscovery(viewer.userId, 50)).items;
      const sortedIds = (items) => items.map((item) => item.userId).sort();

      const femaleViewerSecondExpected = [
        ...femaleExpected,
        femalePool.swipedMale.userId,
        femalePool.connectedMale.userId,
        femalePool.viewerBlockedMale.userId,
        femalePool.blockerMale.userId,
      ].sort();

      assert.deepEqual(sortedIds(await itemsFor(femaleViewer)), femaleExpected);
      assert.deepEqual(
        sortedIds(await itemsFor(femaleViewerSecond)),
        femaleViewerSecondExpected,
      );
      assert.deepEqual(sortedIds(await itemsFor(maleViewer)), maleExpected);
      assert.deepEqual(
        sortedIds(await itemsFor(maleViewerSecond)),
        maleExpected,
      );

      const searchResults = await findSearchProfiles(
        femaleViewer.userId,
        "female-pool-",
      );
      assert.equal(
        searchResults.some(
          (profile) =>
            profile.userId === femalePool.nullGender.userId ||
            profile.userId === femalePool.unspecified.userId,
        ),
        false,
      );

      await db.insert(swipesTable).values([
        {
          actorUserId: femalePool.nullGender.userId,
          targetUserId: femaleViewer.userId,
          action: "like",
        },
        {
          actorUserId: femalePool.unspecified.userId,
          targetUserId: femaleViewer.userId,
          action: "like",
        },
        {
          actorUserId: femalePool.plainMale.userId,
          targetUserId: femaleViewer.userId,
          action: "like",
        },
      ]);
      const incomingLikes = await getIncomingLikes(femaleViewer.userId);
      assert.deepEqual(
        incomingLikes.map((like) => like.profile.userId),
        [femalePool.plainMale.userId],
      );
      assert.equal(await countNewIncomingLikes(femaleViewer.userId, null), 1);

      const existingMissingGenderChat = (await getUserConnections(
        femaleViewer.userId,
      )).find(
        (connection) =>
          connection.otherProfile.userId === femalePool.nullGender.userId,
      );
      assert.ok(existingMissingGenderChat);
      assert.equal(existingMissingGenderChat.isChatEligible, true);

      for (const viewer of [unspecifiedViewer, nullGenderViewer]) {
        assert.deepEqual(await getDiscovery(viewer.userId, 50), {
          items: [],
          nextCursor: null,
          reason: "GENDER_NOT_SET",
        });
      }

      const rejects = (actor, target, statusCode, message) =>
        assert.rejects(
          recordUserSwipe(actor.userId, target.userId, "like"),
          (error) => error.statusCode === statusCode && message.test(error.message),
        );
      await rejects(femaleViewer, femaleViewerSecond, 409, /gender.*district/);
      await rejects(nullGenderViewer, femalePool.plainMale, 409, /Choose Female or Male/);
      await rejects(femaleViewer, femalePool.viewerBlockedMale, 404, /not available/);
      await rejects(femaleViewer, femalePool.blockerMale, 404, /not available/);

      const femaleRefill = await getDiscovery(
        femaleViewer.userId,
        50,
        undefined,
        true,
      );
      assert.deepEqual(
        sortedIds(femaleRefill.items),
        [
          ...femaleExpected,
          femalePool.swipedMale.userId,
        ].sort(),
      );
      for (const excluded of [
        femalePool.connectedMale,
        femalePool.viewerBlockedMale,
        femalePool.blockerMale,
      ]) {
        assert.equal(
          femaleRefill.items.some((item) => item.userId === excluded.userId),
          false,
        );
      }

      await db.insert(swipesTable).values(
        femaleExpected.map((candidateId) => ({
          actorUserId: femaleViewer.userId,
          targetUserId: candidateId,
          action: "pass",
        })),
      );
      const exhausted = await getDiscovery(femaleViewer.userId, 50);
      assert.deepEqual(exhausted.items, []);
      assert.equal(exhausted.nextCursor, null);

      const refilledAfterExhaustion = await getDiscovery(
        femaleViewer.userId,
        50,
        undefined,
        true,
      );
      assert.deepEqual(
        sortedIds(refilledAfterExhaustion.items),
        [
          ...femaleExpected,
          femalePool.swipedMale.userId,
        ].sort(),
      );

      const maleRefill = await getDiscovery(
        maleViewer.userId,
        50,
        undefined,
        true,
      );
      assert.deepEqual(sortedIds(maleRefill.items), maleExpected);

      await db.insert(swipesTable).values(
        maleExpected.map((candidateId) => ({
          actorUserId: maleViewer.userId,
          targetUserId: candidateId,
          action: "pass",
        })),
      );
      const maleExhausted = await getDiscovery(maleViewer.userId, 50);
      assert.deepEqual(maleExhausted.items, []);
      assert.equal(maleExhausted.nextCursor, null);

      const maleRefilledAfterExhaustion = await getDiscovery(
        maleViewer.userId,
        50,
        undefined,
        true,
      );
      assert.deepEqual(
        sortedIds(maleRefilledAfterExhaustion.items),
        maleExpected,
      );
    } finally {
      await db
        .delete(connectionsTable)
        .where(
          or(
            inArray(connectionsTable.userLowId, userIds),
            inArray(connectionsTable.userHighId, userIds),
          ),
        );
      await db
        .delete(swipesTable)
        .where(
          or(
            inArray(swipesTable.actorUserId, userIds),
            inArray(swipesTable.targetUserId, userIds),
          ),
        );
      await db
        .delete(blocksTable)
        .where(
          or(
            inArray(blocksTable.blockerUserId, userIds),
            inArray(blocksTable.blockedUserId, userIds),
          ),
        );
      await db
        .delete(userPreferencesTable)
        .where(inArray(userPreferencesTable.userId, userIds));
      await db
        .delete(profilesTable)
        .where(inArray(profilesTable.userId, userIds));
      await db.delete(usersTable).where(inArray(usersTable.id, userIds));
    }
  },
);
