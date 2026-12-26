import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { authSessionsTable, db, usersTable } from "@workspace/db";
import {
  hashPassword,
  hashSessionToken,
} from "../src/modules/auth/security.ts";
import { resetPasswordByIdentifier } from "../src/modules/auth/admin-password-reset.ts";
import { loginAccount, resolveSession } from "../src/modules/auth/service.ts";
import { changeCurrentPassword } from "../src/modules/accounts/service.ts";
import { createRequirePasswordChange } from "../src/middleware/require-password-change.ts";

test("manual reset forces a password change and leaves ordinary login intact", async () => {
  if (!process.env.DATABASE_URL) {
    assert.fail("DATABASE_URL must point to a disposable development database.");
  }

  const email = `reset-flow-${randomUUID()}@example.test`;
  const initialPassword = "InitialPassword#Test2026";
  const replacementPassword = "ReplacementPassword#2026";
  const [created] = await db
    .insert(usersTable)
    .values({
      authProvider: "password",
      authSubject: randomUUID(),
      email,
      passwordHash: await hashPassword(initialPassword),
    })
    .returning({ id: usersTable.id });

  try {
    const ordinarySession = await loginAccount({
      identifier: email,
      password: initialPassword,
    });
    assert.equal(ordinarySession.requiresPasswordChange, false);

    const firstReset = await resetPasswordByIdentifier(email);
    assert.equal(firstReset.temporaryPassword.length, 12);
    await db
      .update(usersTable)
      .set({ tempPasswordExpiresAt: new Date(Date.now() - 1) })
      .where(eq(usersTable.id, created.id));
    await assert.rejects(
      () =>
        loginAccount({
          identifier: email,
          password: firstReset.temporaryPassword,
        }),
      /Temporary password expired — contact support/,
    );

    const reset = await resetPasswordByIdentifier(email);
    const forcedSession = await loginAccount({
      identifier: email,
      password: reset.temporaryPassword,
    });
    assert.equal(forcedSession.requiresPasswordChange, true);

    const tokenHash = hashSessionToken(forcedSession.token);
    const gateError = await new Promise((resolve) => {
      const gate = createRequirePasswordChange({ resolveSession });
      void gate(
        {
          method: "GET",
          path: "/v1/discovery",
          header(name) {
            return name.toLowerCase() === "authorization"
              ? `Bearer ${forcedSession.token}`
              : undefined;
          },
        },
        { locals: {} },
        resolve,
      );
    });
    assert.equal(gateError?.statusCode, 403);

    await changeCurrentPassword(
      created.id,
      tokenHash,
      undefined,
      replacementPassword,
    );

    const [updated] = await db
      .select({
        mustChangePassword: usersTable.mustChangePassword,
        tempPasswordExpiresAt: usersTable.tempPasswordExpiresAt,
      })
      .from(usersTable)
      .where(eq(usersTable.id, created.id))
      .limit(1);
    assert.equal(updated.mustChangePassword, false);
    assert.equal(updated.tempPasswordExpiresAt, null);

    const finalSession = await loginAccount({
      identifier: email,
      password: replacementPassword,
    });
    assert.equal(finalSession.requiresPasswordChange, false);
    await assert.rejects(
      () =>
        loginAccount({
          identifier: email,
          password: reset.temporaryPassword,
        }),
      /Email or phone number and password do not match/,
    );
  } finally {
    await db
      .delete(authSessionsTable)
      .where(eq(authSessionsTable.userId, created.id));
    await db.delete(usersTable).where(eq(usersTable.id, created.id));
  }
});
