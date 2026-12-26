import assert from "node:assert/strict";
import test from "node:test";
import { randomInt, randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import {
  authSessionsTable,
  db,
  profilesTable,
  usersTable,
} from "@workspace/db";
import { hashPassword } from "../src/modules/auth/security.ts";
import { resetPasswordByIdentifier } from "../src/modules/auth/admin-password-reset.ts";
import {
  loginAccount,
  signInWithGoogleIdentity,
} from "../src/modules/auth/service.ts";

const testProfile = {
  firstName: "Google",
  lastName: "Newcomer",
  birthDate: "1994-03-12",
  city: "Lilongwe",
  intention: "long-term",
};

async function assertDevelopmentDatabase() {
  const result = await db.execute(sql`SELECT current_database() AS name`);
  assert.equal(
    result.rows[0]?.name,
    "heliumdb",
    "Google account-flow tests may only use the development heliumdb database.",
  );
}

test(
  "Google links a verified email to a password account without replacing its password",
  { skip: !process.env.DATABASE_URL },
  async () => {
    await assertDevelopmentDatabase();
    const email = `google-link-${randomUUID()}@example.test`;
    const phone = `+265${randomInt(100_000_000, 1_000_000_000)}`;
    const password = "ExistingPassword#2026";
    const passwordHash = await hashPassword(password);
    const [created] = await db
      .insert(usersTable)
      .values({
        authProvider: "password",
        authSubject: randomUUID(),
        email,
        phone,
        passwordHash,
      })
      .returning({ id: usersTable.id });

    try {
      const session = await signInWithGoogleIdentity(
        {
          subject: "google-linked-subject",
          email,
          givenName: "Google",
          familyName: "Member",
        },
      );
      assert.equal(session.userId, created.id);
      assert.equal(session.requiresPasswordChange, false);

      const [linked] = await db
        .select({
          authProvider: usersTable.authProvider,
          authSubject: usersTable.authSubject,
          passwordHash: usersTable.passwordHash,
        })
        .from(usersTable)
        .where(eq(usersTable.id, created.id))
        .limit(1);
      assert.equal(linked.authProvider, "google");
      assert.equal(linked.authSubject, "google-linked-subject");
      assert.equal(linked.passwordHash, passwordHash);

      const passwordSession = await loginAccount({ identifier: email, password });
      assert.equal(passwordSession.userId, created.id);
      const phoneSession = await loginAccount({ identifier: phone, password });
      assert.equal(phoneSession.userId, created.id);

      const reset = await resetPasswordByIdentifier(email);
      const forcedChangeSession = await loginAccount({
        identifier: email,
        password: reset.temporaryPassword,
      });
      assert.equal(forcedChangeSession.userId, created.id);
      assert.equal(forcedChangeSession.requiresPasswordChange, true);
    } finally {
      await db
        .delete(authSessionsTable)
        .where(eq(authSessionsTable.userId, created.id));
      await db.delete(profilesTable).where(eq(profilesTable.userId, created.id));
      await db.delete(usersTable).where(eq(usersTable.id, created.id));
    }
  },
);

test(
  "a new Google account gets no session until required profile details are supplied",
  { skip: !process.env.DATABASE_URL },
  async () => {
    await assertDevelopmentDatabase();
    const email = `google-new-${randomUUID()}@example.test`;
    const identity = {
      subject: `google-new-subject-${randomUUID()}`,
      email,
      givenName: "New",
      familyName: "Member",
    };

    try {
      const needsProfile = await signInWithGoogleIdentity(identity);
      assert.deepEqual(needsProfile, {
        needsProfile: true,
        email,
        firstName: "New",
        lastName: "Member",
      });
      const [beforeProfile] = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.email, email))
        .limit(1);
      assert.equal(beforeProfile, undefined);

      const session = await signInWithGoogleIdentity(identity, testProfile);
      assert.equal(session.email, email);
      assert.equal(session.requiresPasswordChange, false);
      assert.ok(session.token);
      assert.ok(session.profile);
      assert.equal(session.profile.displayName, "Google Newcomer");

      const [created] = await db
        .select({ id: usersTable.id, authProvider: usersTable.authProvider })
        .from(usersTable)
        .where(eq(usersTable.email, email))
        .limit(1);
      assert.equal(created.authProvider, "google");

      await db
        .delete(authSessionsTable)
        .where(eq(authSessionsTable.userId, created.id));
      await db.delete(profilesTable).where(eq(profilesTable.userId, created.id));
      await db.delete(usersTable).where(eq(usersTable.id, created.id));
    } catch (error) {
      const [created] = await db
        .select({ id: usersTable.id })
        .from(usersTable)
        .where(eq(usersTable.email, email))
        .limit(1);
      if (created) {
        await db
          .delete(authSessionsTable)
          .where(eq(authSessionsTable.userId, created.id));
        await db.delete(profilesTable).where(eq(profilesTable.userId, created.id));
        await db.delete(usersTable).where(eq(usersTable.id, created.id));
      }
      throw error;
    }
  },
);
