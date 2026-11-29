import assert from "node:assert/strict";
import test from "node:test";
import { shouldRunChatMediaExpirationDryRun } from "../src/modules/chat-media/retention-gate.ts";

test("retention cleanup is a dry run outside production", () => {
  assert.equal(shouldRunChatMediaExpirationDryRun({
    environment: "development",
    liveRequested: true,
    dryRunCompleted: true,
  }), true);
});

test("production always dry-runs until a completed dry-run is persisted", () => {
  assert.equal(shouldRunChatMediaExpirationDryRun({
    environment: "production",
    liveRequested: true,
    dryRunCompleted: false,
  }), true);
});

test("production remains dry-run while RETENTION_LIVE is unset or false", () => {
  for (const liveRequested of [false, true]) {
    assert.equal(shouldRunChatMediaExpirationDryRun({
      environment: "production",
      liveRequested,
      dryRunCompleted: true,
    }), !liveRequested);
  }
});

test("production can delete only after dry-run completion and explicit live opt-in", () => {
  assert.equal(shouldRunChatMediaExpirationDryRun({
    environment: "production",
    liveRequested: true,
    dryRunCompleted: true,
  }), false);
});
