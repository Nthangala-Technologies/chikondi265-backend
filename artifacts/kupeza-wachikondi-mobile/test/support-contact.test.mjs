import assert from "node:assert/strict";
import test from "node:test";

globalThis.__DEV__ = true;
process.env.EXPO_PUBLIC_SUPPORT_EMAIL = "support@example.test";
const { getSupportContact } = await import("../constants/config.ts");

test("support links use the configured WhatsApp number and encode the message", () => {
  const contact = getSupportContact(
    "Help with my account & password",
    "+265 (99) 123-4567",
  );

  assert.deepEqual(contact, {
    channel: "WhatsApp",
    label: "+265991234567",
    url: "https://wa.me/265991234567?text=Help%20with%20my%20account%20%26%20password",
  });
});

test("missing or invalid WhatsApp settings do not fall back to email", () => {
  assert.equal(getSupportContact("Help needed", ""), null);
  assert.equal(getSupportContact("Help needed", "12345"), null);
  assert.equal(getSupportContact("Help needed", "265abc12345678"), null);
});
