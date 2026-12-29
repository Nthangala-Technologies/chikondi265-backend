import assert from "node:assert/strict";
import test from "node:test";
import { exchangeGoogleServerAuthCode } from "../src/modules/auth/google-auth-code.ts";

test("server auth codes exchange with the configured web client", async () => {
  let request;
  const idToken = "header.payload.signature";
  const result = await exchangeGoogleServerAuthCode("single-use-code", {
    clientId: "web-client.apps.googleusercontent.com",
    clientSecret: "test-secret",
    fetcher: async (url, init) => {
      request = { url, init };
      return new Response(JSON.stringify({ id_token: idToken }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    },
  });

  assert.equal(result, idToken);
  assert.equal(request.url, "https://oauth2.googleapis.com/token");
  assert.equal(request.init.method, "POST");
  const body = new URLSearchParams(request.init.body);
  assert.equal(body.get("code"), "single-use-code");
  assert.equal(body.get("client_id"), "web-client.apps.googleusercontent.com");
  assert.equal(body.get("client_secret"), "test-secret");
  assert.equal(body.get("grant_type"), "authorization_code");
  assert.equal(body.get("redirect_uri"), "");
});

test("server auth code exchange fails closed without its web client credentials", async () => {
  await assert.rejects(
    exchangeGoogleServerAuthCode("single-use-code", {
      clientId: "web-client.apps.googleusercontent.com",
      clientSecret: "",
      fetcher: async () => {
        throw new Error("must not call Google without credentials");
      },
    }),
    (error) => error.statusCode === 503,
  );
});

test("Google rejects expired or already-used server auth codes", async () => {
  await assert.rejects(
    exchangeGoogleServerAuthCode("single-use-code", {
      clientId: "web-client.apps.googleusercontent.com",
      clientSecret: "test-secret",
      fetcher: async () =>
        new Response(JSON.stringify({ error: "invalid_grant" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    }),
    (error) => error.statusCode === 401,
  );
});

test("Google client configuration errors are not reported as expired user codes", async () => {
  await assert.rejects(
    exchangeGoogleServerAuthCode("single-use-code", {
      clientId: "web-client.apps.googleusercontent.com",
      clientSecret: "test-secret",
      fetcher: async () =>
        new Response(JSON.stringify({ error: "invalid_client" }), {
          status: 400,
          headers: { "Content-Type": "application/json" },
        }),
    }),
    (error) => error.statusCode === 503,
  );
});

test("temporary Google token-service failures are reported as unavailable", async () => {
  await assert.rejects(
    exchangeGoogleServerAuthCode("single-use-code", {
      clientId: "web-client.apps.googleusercontent.com",
      clientSecret: "test-secret",
      fetcher: async () =>
        new Response("temporarily unavailable", { status: 503 }),
    }),
    (error) => error.statusCode === 503,
  );
});
