import assert from "node:assert/strict";
import test from "node:test";
import {
  RegisterCurrentUserPushTokenBody,
  RemoveCurrentUserPushTokenBody,
} from "@workspace/api-zod";
import {
  sendExpoGenderReminder,
} from "../src/modules/push-notifications/service.ts";

const validToken = "ExponentPushToken[not-a-real-token-123456]";

test("push token schemas accept Expo tokens and reject malformed values", () => {
  assert.equal(
    RegisterCurrentUserPushTokenBody.safeParse({
      expoPushToken: validToken,
      platform: "android",
    }).success,
    true,
  );
  assert.equal(
    RemoveCurrentUserPushTokenBody.safeParse({
      expoPushToken: validToken,
    }).success,
    true,
  );
  assert.equal(
    RegisterCurrentUserPushTokenBody.safeParse({
      expoPushToken: "not-a-push-token",
      platform: "android",
    }).success,
    false,
  );
  assert.equal(
    RegisterCurrentUserPushTokenBody.safeParse({
      expoPushToken: validToken,
      platform: "web",
    }).success,
    false,
  );
});

test("gender reminders send a generic message with an edit-profile route", async () => {
  let sentUrl;
  let sentBody;
  const result = await sendExpoGenderReminder(validToken, async (url, options) => {
    sentUrl = url;
    sentBody = JSON.parse(options.body);
    return new Response(
      JSON.stringify({ data: { status: "ok", id: "test-ticket" } }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  });

  assert.equal(result, "accepted");
  assert.equal(sentUrl, "https://exp.host/--/api/v2/push/send");
  assert.equal(sentBody.to, validToken);
  assert.equal(sentBody.title, "Complete your profile");
  assert.match(sentBody.body, /Choose Male or Female/);
  assert.deepEqual(sentBody.data, { type: "gender-required" });
  assert.equal(sentBody.sound, null);
});

test("unregistered devices are identified for token cleanup", async () => {
  const result = await sendExpoGenderReminder(validToken, async () =>
    new Response(
      JSON.stringify({
        data: {
          status: "error",
          details: { error: "DeviceNotRegistered" },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    ),
  );
  assert.equal(result, "device-not-registered");
});

test("push provider failures remain explicit", async () => {
  await assert.rejects(
    () =>
      sendExpoGenderReminder(validToken, async () =>
        new Response("unavailable", { status: 503 }),
      ),
    /HTTP 503/,
  );
});
