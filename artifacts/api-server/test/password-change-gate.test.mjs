import assert from "node:assert/strict";
import test from "node:test";
import { createSessionToken, hashSessionToken } from "../src/modules/auth/security.ts";
import { ApiError } from "../src/middleware/error-handler.ts";
import { createRequirePasswordChange } from "../src/middleware/require-password-change.ts";

async function invokeGate({ method, path, session }) {
  const token = createSessionToken();
  const calls = [];
  const handler = createRequirePasswordChange({
    async resolveSession(tokenHash) {
      assert.equal(tokenHash, hashSessionToken(token));
      return session;
    },
  });
  await handler(
    {
      method,
      path,
      header(name) {
        return name.toLowerCase() === "authorization"
          ? `Bearer ${token}`
          : undefined;
      },
    },
    { locals: {} },
    (error) => calls.push(error ?? null),
  );
  return calls[0];
}

const activeForcedSession = {
  userId: "test-user",
  status: "active",
  deletedAt: null,
  mustChangePassword: true,
  tempPasswordExpiresAt: new Date(Date.now() + 60_000),
};

test("forced-password sessions cannot access ordinary API routes", async () => {
  const error = await invokeGate({
    method: "GET",
    path: "/v1/discovery",
    session: activeForcedSession,
  });
  assert.ok(error instanceof ApiError);
  assert.equal(error.statusCode, 403);
  assert.equal(error.message, "Please set a new password before continuing.");
});

test("forced-password sessions may restore /me, change password, and log out", async () => {
  for (const [method, path] of [
    ["GET", "/v1/me"],
    ["PUT", "/v1/me/password"],
    ["POST", "/v1/auth/logout"],
  ]) {
    assert.equal(
      await invokeGate({ method, path, session: activeForcedSession }),
      null,
    );
  }
});

test("expired temporary passwords block everything except logout", async () => {
  const expiredSession = {
    ...activeForcedSession,
    tempPasswordExpiresAt: new Date(Date.now() - 1),
  };
  const error = await invokeGate({
    method: "PUT",
    path: "/v1/me/password",
    session: expiredSession,
  });
  assert.ok(error instanceof ApiError);
  assert.equal(error.message, "Temporary password expired — contact support");
  assert.equal(
    await invokeGate({
      method: "POST",
      path: "/v1/auth/logout",
      session: expiredSession,
    }),
    null,
  );
});

test("ordinary sessions continue through the password-change gate", async () => {
  assert.equal(
    await invokeGate({
      method: "GET",
      path: "/v1/discovery",
      session: { ...activeForcedSession, mustChangePassword: false },
    }),
    null,
  );
});
