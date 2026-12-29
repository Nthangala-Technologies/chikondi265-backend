import assert from "node:assert/strict";
import test from "node:test";
import { swipeRejectionMessage } from "../utils/swipe-error.ts";

test("rule rejections show the server explanation", () => {
  const data = { error: { message: "Outside your age range." } };
  assert.equal(swipeRejectionMessage({ status: 409, data }), data.error.message);
});

test("network and server failures keep the fallback", () => {
  assert.equal(swipeRejectionMessage(new TypeError("Network request failed")), null);
  assert.equal(swipeRejectionMessage({ status: 500, data: { error: { message: "x" } } }), null);
});
