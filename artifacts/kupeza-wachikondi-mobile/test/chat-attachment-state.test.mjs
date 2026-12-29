import assert from "node:assert/strict";
import test from "node:test";
import {
  clearPendingChatAttachment,
  isChatAttachmentSendDisabled,
  updatePendingChatAttachment,
} from "../utils/chat-attachment-state.ts";

test("photo optimization does not disable the send action before upload starts", () => {
  assert.equal(
    isChatAttachmentSendDisabled({
      sending: false,
      choosing: false,
      uploadActive: false,
      optimizing: true,
    }),
    false,
  );
  assert.equal(
    isChatAttachmentSendDisabled({
      sending: false,
      choosing: true,
      uploadActive: false,
    }),
    true,
  );
  assert.equal(
    isChatAttachmentSendDisabled({
      sending: false,
      choosing: false,
      uploadActive: true,
    }),
    true,
  );
});

test("optimistic attachment state progresses, retries, and clears by client id", () => {
  const initial = updatePendingChatAttachment(
    null,
    {
      clientMessageId: "client-message-1",
      uri: "file:///photo.jpg",
      kind: "image",
      name: "photo.jpg",
      status: "optimizing",
      progress: null,
    },
    "sender-1",
    "2026-12-24T09:00:00.000Z",
  );

  const uploading = updatePendingChatAttachment(
    initial,
    {
      clientMessageId: "client-message-1",
      uri: "file:///photo-optimized.jpg",
      kind: "image",
      name: "photo.jpg",
      status: "uploading",
      progress: 0.4,
    },
    "sender-1",
    "2026-12-24T09:01:00.000Z",
  );

  assert.equal(uploading.id, initial.id);
  assert.equal(uploading.createdAt, initial.createdAt);
  assert.equal(uploading.status, "uploading");
  assert.equal(uploading.progress, 0.4);

  const failed = updatePendingChatAttachment(
    uploading,
    {
      clientMessageId: "client-message-1",
      uri: "file:///photo-optimized.jpg",
      kind: "image",
      name: "photo.jpg",
      status: "failed",
      progress: null,
      error: "Connection interrupted",
    },
    "sender-1",
  );
  assert.equal(failed.status, "failed");
  assert.equal(failed.error, "Connection interrupted");
  assert.equal(clearPendingChatAttachment(failed, "another-message"), failed);
  assert.equal(clearPendingChatAttachment(failed, "client-message-1"), null);
});
