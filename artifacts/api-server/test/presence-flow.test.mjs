import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import {
  authSessionsTable,
  connectionsTable,
  db,
  profilesTable,
  swipesTable,
  usersTable,
} from "@workspace/db";
import app from "../src/app.ts";
import { hashPassword } from "../src/modules/auth/security.ts";
import { loginAccount } from "../src/modules/auth/service.ts";
import { recordUserSwipe } from "../src/modules/matching/service.ts";

async function startServer() {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const address = server.address();
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${address.port}`,
      });
    });
  });
}

test("presence heartbeat updates last_seen_at, exposes is_online on mutual connections, and respects auth gates", async () => {
  if (!process.env.DATABASE_URL) {
    assert.fail("DATABASE_URL must point to a disposable development database.");
  }

  const password = "PresenceFlow#Test2026";
  const passwordHash = await hashPassword(password);
  const emailA = `presence-a-${randomUUID()}@example.test`;
  const emailB = `presence-b-${randomUUID()}@example.test`;

  const [userA] = await db
    .insert(usersTable)
    .values({
      authProvider: "password",
      authSubject: randomUUID(),
      email: emailA,
      passwordHash,
    })
    .returning({ id: usersTable.id });

  const [userB] = await db
    .insert(usersTable)
    .values({
      authProvider: "password",
      authSubject: randomUUID(),
      email: emailB,
      passwordHash,
    })
    .returning({ id: usersTable.id });

  await db.insert(profilesTable).values([
    {
      userId: userA.id,
      displayName: "Presence Tester A",
      birthDate: "1996-05-10",
      gender: "male",
      city: "Lilongwe",
      countryCode: "MW",
      bio: "Testing presence",
      interests: ["Music"],
      intention: "long-term",
    },
    {
      userId: userB.id,
      displayName: "Presence Tester B",
      birthDate: "1997-08-15",
      gender: "female",
      city: "Lilongwe",
      countryCode: "MW",
      bio: "Testing presence",
      interests: ["Music"],
      intention: "long-term",
    },
  ]);

  const { server, baseUrl } = await startServer();

  try {
    const unauthRes = await fetch(`${baseUrl}/api/v1/presence/heartbeat`, {
      method: "POST",
    });
    assert.equal(unauthRes.status, 401);

    const sessionA = await loginAccount({ identifier: emailA, password });
    const sessionB = await loginAccount({ identifier: emailB, password });

    // One-sided like creates no connection
    const oneSided = await recordUserSwipe(userA.id, userB.id, "like");
    assert.equal(oneSided.matched, false);

    const connBeforeMatchRes = await fetch(`${baseUrl}/api/v1/connections`, {
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal(connBeforeMatchRes.status, 200);
    const connBeforeMatch = await connBeforeMatchRes.json();
    assert.equal(connBeforeMatch.length, 0);

    // User A sends heartbeat -> last_seen_at updated
    const hbARes = await fetch(`${baseUrl}/api/v1/presence/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(hbARes.status, 204);

    const [rowA] = await db
      .select({ lastSeenAt: usersTable.lastSeenAt })
      .from(usersTable)
      .where(eq(usersTable.id, userA.id))
      .limit(1);
    assert.ok(rowA.lastSeenAt instanceof Date);

    // Reciprocal like creates mutual connection
    const mutual = await recordUserSwipe(userB.id, userA.id, "like");
    assert.equal(mutual.matched, true);
    assert.ok(mutual.connectionId);

    // User B sees User A as online (and no raw timestamp leaked)
    const connBRes = await fetch(`${baseUrl}/api/v1/connections`, {
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal(connBRes.status, 200);
    const connB = await connBRes.json();
    assert.equal(connB.length, 1);
    assert.equal(connB[0].otherProfile.userId, userA.id);
    assert.equal(connB[0].otherProfile.is_online, true);
    assert.equal("lastSeenAt" in connB[0].otherProfile, false);
    assert.equal("last_seen_at" in connB[0].otherProfile, false);

    // User A sees User B as offline before User B heartbeats
    const connAOfflineRes = await fetch(`${baseUrl}/api/v1/connections`, {
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(connAOfflineRes.status, 200);
    const connAOffline = await connAOfflineRes.json();
    assert.equal(connAOffline.length, 1);
    assert.equal(connAOffline[0].otherProfile.is_online, false);

    // User B sends heartbeat -> User A now sees User B online
    const hbBRes = await fetch(`${baseUrl}/api/v1/presence/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sessionB.token}` },
    });
    assert.equal(hbBRes.status, 204);

    const connAOnlineRes = await fetch(`${baseUrl}/api/v1/connections`, {
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(connAOnlineRes.status, 200);
    const connAOnline = await connAOnlineRes.json();
    assert.equal(connAOnline[0].otherProfile.is_online, true);

    // Age User B's last_seen_at past 2 minutes -> User A sees User B offline
    await db
      .update(usersTable)
      .set({ lastSeenAt: new Date(Date.now() - 3 * 60 * 1000) })
      .where(eq(usersTable.id, userB.id));

    const connAExpiredRes = await fetch(`${baseUrl}/api/v1/connections`, {
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(connAExpiredRes.status, 200);
    const connAExpired = await connAExpiredRes.json();
    assert.equal(connAExpired[0].otherProfile.is_online, false);

    // Forced-password-change gate blocks heartbeat
    await db
      .update(usersTable)
      .set({
        mustChangePassword: true,
        tempPasswordExpiresAt: new Date(Date.now() + 60_000),
      })
      .where(eq(usersTable.id, userA.id));

    const forcedHbRes = await fetch(`${baseUrl}/api/v1/presence/heartbeat`, {
      method: "POST",
      headers: { Authorization: `Bearer ${sessionA.token}` },
    });
    assert.equal(forcedHbRes.status, 403);
  } finally {
    await new Promise((resolve) => server.close(resolve));
    const userIds = [userA.id, userB.id];
    await db
      .delete(connectionsTable)
      .where(inArray(connectionsTable.userLowId, userIds));
    await db
      .delete(connectionsTable)
      .where(inArray(connectionsTable.userHighId, userIds));
    await db
      .delete(swipesTable)
      .where(inArray(swipesTable.actorUserId, userIds));
    await db
      .delete(authSessionsTable)
      .where(inArray(authSessionsTable.userId, userIds));
    await db.delete(profilesTable).where(inArray(profilesTable.userId, userIds));
    await db.delete(usersTable).where(inArray(usersTable.id, userIds));
  }
});
