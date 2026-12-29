import assert from "node:assert/strict";
import test from "node:test";
import { generateKeyPair, SignJWT } from "jose";
import app from "../src/app.ts";
import { verifyGoogleIdToken } from "../src/modules/auth/google-identity.ts";

const expectedNonce = "google-oauth-nonce-test-value";
const clientId = "test-google-client.apps.googleusercontent.com";
const { privateKey, publicKey } = await generateKeyPair("RS256");

async function signedToken(
  overrides = {},
  issuer = "https://accounts.google.com",
  audience = clientId,
) {
  const claims = {
    email: "google-user@example.test",
    email_verified: true,
    given_name: "Google",
    family_name: "Tester",
    nonce: expectedNonce,
    ...overrides,
  };
  return new SignJWT(claims)
    .setProtectedHeader({ alg: "RS256", kid: "local-test-key" })
    .setIssuer(issuer)
    .setAudience(audience)
    .setSubject("google-subject-test")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(privateKey);
}

test("Google ID token verification checks signature, issuer, audience, expiry, and verified email", async () => {
  const identity = await verifyGoogleIdToken(await signedToken(), expectedNonce, {
    audiences: [clientId],
    keySet: publicKey,
  });

  assert.deepEqual(identity, {
    subject: "google-subject-test",
    email: "google-user@example.test",
    givenName: "Google",
    familyName: "Tester",
  });

  await assert.rejects(
    verifyGoogleIdToken(await signedToken(), expectedNonce, {
      audiences: ["another-client.apps.googleusercontent.com"],
      keySet: publicKey,
    }),
    /Google could not verify this sign-in/,
  );
  await assert.rejects(
    verifyGoogleIdToken(
      await signedToken({}, "https://attacker.example"),
      expectedNonce,
      { audiences: [clientId], keySet: publicKey },
    ),
    /Google could not verify this sign-in/,
  );
  const { privateKey: otherPrivateKey } = await generateKeyPair("RS256");
  const invalidSignatureToken = await new SignJWT({
    email: "google-user@example.test",
    email_verified: true,
    nonce: expectedNonce,
  })
    .setProtectedHeader({ alg: "RS256", kid: "local-test-key" })
    .setIssuer("https://accounts.google.com")
    .setAudience(clientId)
    .setSubject("google-subject-test")
    .setIssuedAt()
    .setExpirationTime("5m")
    .sign(otherPrivateKey);
  await assert.rejects(
    verifyGoogleIdToken(invalidSignatureToken, expectedNonce, {
      audiences: [clientId],
      keySet: publicKey,
    }),
    /Google could not verify this sign-in/,
  );
  await assert.rejects(
    verifyGoogleIdToken(await signedToken({ email_verified: false }), expectedNonce, {
      audiences: [clientId],
      keySet: publicKey,
    }),
    /Google must return a verified email/,
  );
  await assert.rejects(
    verifyGoogleIdToken(await signedToken({ nonce: "different-nonce" }), expectedNonce, {
      audiences: [clientId],
      keySet: publicKey,
    }),
    /Google must return a verified email/,
  );
  const exchangedIdentity = await verifyGoogleIdToken(
    await signedToken({ nonce: "provider-code-exchange" }),
    null,
    { audiences: [clientId], keySet: publicKey },
  );
  assert.equal(exchangedIdentity.email, "google-user@example.test");

  const expiredToken = await new SignJWT({
    email: "google-user@example.test",
    email_verified: true,
    nonce: expectedNonce,
  })
    .setProtectedHeader({ alg: "RS256", kid: "local-test-key" })
    .setIssuer("https://accounts.google.com")
    .setAudience(clientId)
    .setSubject("google-subject-test")
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) - 30)
    .sign(privateKey);
  await assert.rejects(
    verifyGoogleIdToken(expiredToken, expectedNonce, {
      audiences: [clientId],
      keySet: publicKey,
    }),
    /Google could not verify this sign-in/,
  );
});

test("Google ID token audience must match one of the comma-separated server allowlist", async () => {
  const previous = process.env.GOOGLE_OAUTH_CLIENT_IDS;
  process.env.GOOGLE_OAUTH_CLIENT_IDS =
    ` ${clientId} , second-client.apps.googleusercontent.com `;
  try {
    const identity = await verifyGoogleIdToken(await signedToken(), expectedNonce, {
      keySet: publicKey,
    });
    assert.equal(identity.email, "google-user@example.test");

    await assert.rejects(
      verifyGoogleIdToken(
        await signedToken(
          {},
          "https://accounts.google.com",
          "unlisted-client.apps.googleusercontent.com",
        ),
        expectedNonce,
        { keySet: publicKey },
      ),
      /Google could not verify this sign-in/,
    );
  } finally {
    if (previous === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_IDS;
    else process.env.GOOGLE_OAUTH_CLIENT_IDS = previous;
  }
});

test("Google sign-in fails closed when its server audience list is unset", async () => {
  const previous = process.env.GOOGLE_OAUTH_CLIENT_IDS;
  delete process.env.GOOGLE_OAUTH_CLIENT_IDS;
  try {
    await assert.rejects(
      verifyGoogleIdToken("not-a-real-id-token", expectedNonce),
      /Google sign-in is not configured on this server/,
    );
  } finally {
    if (previous === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_IDS;
    else process.env.GOOGLE_OAUTH_CLIENT_IDS = previous;
  }
});

test("Google auth route returns a clear unavailable response while server config is missing", async () => {
  const previous = process.env.GOOGLE_OAUTH_CLIENT_IDS;
  delete process.env.GOOGLE_OAUTH_CLIENT_IDS;
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const response = await fetch(`http://127.0.0.1:${address.port}/api/v1/auth/google`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        idToken: "x".repeat(40),
        nonce: expectedNonce,
      }),
    });
    assert.equal(response.status, 503);
    const payload = await response.json();
    assert.match(payload.error.message, /not configured on this server/i);
  } finally {
    server.close();
    if (previous === undefined) delete process.env.GOOGLE_OAUTH_CLIENT_IDS;
    else process.env.GOOGLE_OAUTH_CLIENT_IDS = previous;
  }
});

test("Android server-code sign-in must use the single-use registration ticket", async () => {
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise((resolve) => server.once("listening", resolve));
    const address = server.address();
    assert.ok(address && typeof address !== "string");
    const response = await fetch(
      `http://127.0.0.1:${address.port}/api/v1/auth/google`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          serverAuthCode: "x".repeat(40),
          profile: {
            firstName: "Google",
            lastName: "Tester",
            birthDate: "1994-03-12",
            city: "Lilongwe",
            intention: "long-term",
          },
        }),
      },
    );
    assert.equal(response.status, 400);
  } finally {
    server.close();
  }
});
