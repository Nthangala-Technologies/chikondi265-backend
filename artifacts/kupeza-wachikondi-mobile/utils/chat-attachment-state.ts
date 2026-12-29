import type { MediaDraft } from "@/utils/chat-media-upload";

export type PendingChatAttachmentStatus =
  | "optimizing"
  | "uploading"
  | "failed";

export type PendingChatAttachment = {
  id: string;
  clientMessageId: string;
  senderUserId: string;
  uri: string;
  kind: MediaDraft["kind"];
  name: string;
  createdAt: string;
  status: PendingChatAttachmentStatus;
  progress: number | null;
  error?: string;
};

export type ChatAttachmentUploadUpdate = {
  clientMessageId: string;
  uri: string;
  kind: MediaDraft["kind"];
  name: string;
  status: PendingChatAttachmentStatus;
  progress: number | null;
  error?: string;
};

export function isChatAttachmentSendDisabled({
  sending,
  choosing,
  uploadActive,
}: {
  sending: boolean;
  choosing: boolean;
  uploadActive: boolean;
  optimizing?: boolean;
}): boolean {
  return sending || choosing || uploadActive;
}

export function updatePendingChatAttachment(
  current: PendingChatAttachment | null,
  update: ChatAttachmentUploadUpdate,
  senderUserId: string,
  createdAt = new Date().toISOString(),
): PendingChatAttachment {
  return {
    id:
      current?.clientMessageId === update.clientMessageId
        ? current.id
        : `optimistic-attachment-${update.clientMessageId}`,
    clientMessageId: update.clientMessageId,
    senderUserId,
    uri: update.uri,
    kind: update.kind,
    name: update.name,
    createdAt:
      current?.clientMessageId === update.clientMessageId
        ? current.createdAt
        : createdAt,
    status: update.status,
    progress: update.progress,
    error: update.error,
  };
}

export function clearPendingChatAttachment(
  current: PendingChatAttachment | null,
  clientMessageId: string,
): PendingChatAttachment | null {
  return current?.clientMessageId === clientMessageId ? null : current;
}
