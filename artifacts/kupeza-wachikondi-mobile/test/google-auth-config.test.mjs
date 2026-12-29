import assert from "node:assert/strict";
import test from "node:test";
import {
  googleSignInBlockMessage,
  resolveGoogleClientId,
} from "../utils/google-auth-config.ts";

const clientIds = {
  web: "web-client.apps.googleusercontent.com",
  android: "android-client.apps.googleusercontent.com",
  ios: "ios-client.apps.googleusercontent.com",
};

test("Google client selection uses the platform-specific OAuth client", () => {
  assert.equal(resolveGoogleClientId("web", null, clientIds), clientIds.web);
  assert.equal(resolveGoogleClientId("android", null, clientIds), clientIds.android);
  assert.equal(resolveGoogleClientId("ios", null, clientIds), clientIds.ios);
  assert.equal(resolveGoogleClientId("android", "expo", clientIds), clientIds.web);
});

test("Expo Go and builds without a client show explicit Google sign-in limits", () => {
  assert.match(
    googleSignInBlockMessage("expo", clientIds.web),
    /installed app build/,
  );
  assert.match(
    googleSignInBlockMessage(null, ""),
    /not configured for this app build/,
  );
  assert.equal(
    googleSignInBlockMessage(null, clientIds.android),
    null,
  );
});
