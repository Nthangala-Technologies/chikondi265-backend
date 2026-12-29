import assert from "node:assert/strict";
import test from "node:test";
import {
  createSessionToken,
  generateTemporaryPassword,
  hashPassword,
  hashSessionToken,
  normalizeEmail,
  sessionExpiry,
  verifyPassword,
} from "../src/modules/auth/security.ts";
import { ApiError } from "../src/middleware/error-handler.ts";
import { assertValidRegistrationPassword } from "../src/modules/auth/registration-validation.ts";
import { isAtLeast18 } from "../src/modules/profiles/age-policy.ts";
import {
  ChangeCurrentPasswordBody,
  LoginAccountBody,
  RegisterAccountBody,
} from "@workspace/api-zod";

test("weak registration passwords fail with HTTP 400 and password field errors", () => {
  assert.throws(
    () => assertValidRegistrationPassword("weak-password"),
    (error) =>
      error instanceof ApiError &&
      error.statusCode === 400 &&
      Boolean(error.fieldErrors?.password?.length),
  );
});

test("registration, login, and password change accept 8 characters and reject 7", () => {
  const validPassword = "Abcdef1!";
  const invalidPassword = "Abcde1!";
  const passwordSchemas = [
    RegisterAccountBody.shape.password,
    LoginAccountBody.shape.password,
    ChangeCurrentPasswordBody.shape.newPassword,
  ];

  for (const schema of passwordSchemas) {
    assert.equal(schema.safeParse(validPassword).success, true);
    assert.equal(schema.safeParse(invalidPassword).success, false);
  }

  assert.doesNotThrow(() => assertValidRegistrationPassword(validPassword));
  assert.throws(() => assertValidRegistrationPassword(invalidPassword), (error) =>
    error instanceof ApiError &&
    error.statusCode === 400 &&
    error.fieldErrors?.password?.includes("Use at least 8 characters."),
  );
});

test("normalizes email before account lookup and uniqueness checks", () => {
  assert.equal(normalizeEmail("  PERSON@Example.COM "), "person@example.com");
});

test("creates opaque revocable session tokens and hashes them for storage", () => {
  const token = createSessionToken();
  assert.match(token, /^[A-Za-z0-9_-]{43}$/);
  assert.equal(hashSessionToken(token), hashSessionToken(token));
  assert.notEqual(hashSessionToken(token), token);
  assert.notEqual(hashSessionToken(token), hashSessionToken(createSessionToken()));
});

test("temporary passwords use a readable 10–12 character alphabet", () => {
  const password = generateTemporaryPassword();
  assert.match(password, /^[A-HJ-NP-Za-km-np-z2-9]{12}$/);
  assert.doesNotMatch(password, /[IOlo01]/);
  assert.throws(() => generateTemporaryPassword(9), RangeError);
  assert.throws(() => generateTemporaryPassword(13), RangeError);
});

test("hashes passwords with Argon2id and rejects incorrect passwords", async () => {
  const hash = await hashPassword("a-long-password-for-testing");
  assert.match(hash, /^\$argon2id\$/);
  assert.equal(await verifyPassword("a-long-password-for-testing", hash), true);
  assert.equal(await verifyPassword("wrong-password", hash), false);
  assert.equal(await verifyPassword("wrong-password", null), false);
});

test("session expiration is thirty days after creation", () => {
  const now = new Date("2026-01-01T00:00:00.000Z");
  assert.equal(
    sessionExpiry(now).toISOString(),
    "2026-01-31T00:00:00.000Z",
  );
});

test("registration age policy rejects underage, future, and malformed dates", () => {
  assert.equal(isAtLeast18("2008-01-01", new Date("2026-01-01T12:00:00Z")), true);
  assert.equal(isAtLeast18("2008-01-02", new Date("2026-01-01T12:00:00Z")), false);
  assert.equal(isAtLeast18("2027-01-01", new Date("2026-01-01T12:00:00Z")), false);
  assert.equal(isAtLeast18("not-a-date", new Date("2026-01-01T12:00:00Z")), false);
});
