import Feather from '@expo/vector-icons/Feather';
import {
  getListPendingChatMediaQueryKey,
  useListPendingChatMedia,
  useReviewPendingChatMedia,
  type ChatMedia,
  type PendingChatMediaItem,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { ChatAttachmentViewer } from '@/components/ChatAttachmentViewer';
import { useErrorModal } from '@/components/ErrorModal';
import { Header, Shell } from '@/components/ui';
import { useColors } from '@/hooks/useColors';

const pageSize = 50;

export default function AttachmentModerationScreen() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const { showError } = useErrorModal();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<PendingChatMediaItem | null>(null);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const queue = useListPendingChatMedia(
    { limit: pageSize, offset },
    { query: { retry: false } },
  );
  const review = useReviewPendingChatMedia();

  async function decide(moderationStatus: 'approved' | 'rejected') {
    if (!selected || processingId) return;
    const mediaId = selected.id;
    setProcessingId(mediaId);
    try {
      await review.mutateAsync({
        id: mediaId,
        data: { moderationStatus },
      });
      setSelected(null);
      await queryClient.invalidateQueries({
        queryKey: getListPendingChatMediaQueryKey({ limit: pageSize, offset }),
      });
    } catch {
      showError(
        'The attachment could not be reviewed. Refresh the queue and try again.',
        'Could not save review',
      );
    } finally {
      setProcessingId(null);
    }
  }

  const errorStatus =
    queue.error && typeof queue.error === 'object' && 'status' in queue.error
      ? Number(queue.error.status)
      : null;
  const selectedMedia: ChatMedia | null = selected
    ? {
        id: selected.id,
        kind: selected.kind,
        sizeBytes: selected.sizeBytes,
        mime: selected.mime,
        durationSeconds: null,
        moderationStatus: 'pending',
        expiredAt: null,
      }
    : null;

  const reviewFooter = selected ? (
    <View style={styles.actions}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Reject attachment"
        testID="reject-chat-attachment"
        disabled={processingId === selected.id}
        onPress={() => void decide('rejected')}
        style={[styles.action, { borderColor: colors.destructive }]}
      >
        <Feather name="x" size={18} color={colors.destructive} />
        <Text style={[styles.actionText, { color: colors.destructive }]}>Reject</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Approve attachment"
        testID="approve-chat-attachment"
        disabled={processingId === selected.id}
        onPress={() => void decide('approved')}
        style={[
          styles.action,
          styles.approveAction,
          { backgroundColor: colors.primary },
        ]}
      >
        {processingId === selected.id ? (
          <ActivityIndicator size="small" color={colors.primaryForeground} />
        ) : (
          <Feather name="check" size={18} color={colors.primaryForeground} />
        )}
        <Text style={[styles.actionText, { color: colors.primaryForeground }]}>
          Approve
        </Text>
      </Pressable>
    </View>
  ) : null;

  return (
    <Shell>
      <Header title="Attachment review" back />
      <Text style={[styles.copy, { color: colors.mutedForeground }]}>
        Review pending photos and voice notes. Only server-authorized safety
        moderators can load this queue or its private media.
      </Text>
      {queue.isLoading ? (
        <ActivityIndicator color={colors.primary} />
      ) : queue.isError ? (
        <View style={[styles.empty, { backgroundColor: colors.surfaceContainerHigh }]}>
          <Feather
            name={errorStatus === 403 ? 'lock' : 'alert-circle'}
            size={22}
            color={colors.onSurfaceVariant}
          />
          <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
            {errorStatus === 403 ? 'Moderator access required' : 'Queue unavailable'}
          </Text>
          <Text style={[styles.emptyCopy, { color: colors.onSurfaceVariant }]}>
            {errorStatus === 403
              ? 'This signed-in account is not on the server safety-moderator allowlist.'
              : 'Check the connection and try again.'}
          </Text>
        </View>
      ) : queue.data?.items.length ? (
        <>
          <Text style={[styles.count, { color: colors.onSurfaceVariant }]}>
            {queue.data.items.length} pending attachment{queue.data.items.length === 1 ? '' : 's'}
          </Text>
          {queue.data.items.map((item) => (
            <Pressable
              key={item.id}
              accessibilityRole="button"
              accessibilityLabel={`Review attachment from ${item.senderDisplayName}`}
              testID={`review-attachment-${item.id}`}
              onPress={() => setSelected(item)}
              style={({ pressed }) => [
                styles.item,
                {
                  backgroundColor: colors.surfaceContainerHigh,
                  borderColor: colors.glassBorder,
                  opacity: pressed ? 0.82 : 1,
                },
              ]}
            >
              <View style={[styles.itemIcon, { backgroundColor: colors.primaryContainer }]}>
                <Feather
                  name={item.kind === 'audio' ? 'mic' : 'image'}
                  size={18}
                  color={colors.onPrimaryContainer}
                />
              </View>
              <View style={styles.itemCopy}>
                <Text style={[styles.itemTitle, { color: colors.onSurface }]}>
                  {item.kind === 'audio' ? 'Voice note' : 'Photo'}
                  {' · '}
                  {item.senderDisplayName}
                </Text>
                <Text style={[styles.itemSubtitle, { color: colors.onSurfaceVariant }]}>
                  {new Date(item.createdAt).toLocaleString()} · {(item.sizeBytes / (1024 * 1024)).toFixed(1)} MiB
                </Text>
              </View>
              <Feather name="chevron-right" size={18} color={colors.onSurfaceVariant} />
            </Pressable>
          ))}
          {queue.data.nextOffset !== null ? (
            <Pressable
              accessibilityRole="button"
              testID="load-more-pending-attachments"
              onPress={() => setOffset(queue.data?.nextOffset ?? offset)}
              style={styles.more}
            >
              <Text style={[styles.moreText, { color: colors.primary }]}>Load next batch</Text>
            </Pressable>
          ) : offset > 0 ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => setOffset(0)}
              style={styles.more}
            >
              <Text style={[styles.moreText, { color: colors.primary }]}>Back to newest batch</Text>
            </Pressable>
          ) : null}
        </>
      ) : (
        <View style={[styles.empty, { backgroundColor: colors.surfaceContainerHigh }]}>
          <Feather name="check-circle" size={22} color={colors.primary} />
          <Text style={[styles.emptyTitle, { color: colors.onSurface }]}>
            No pending attachments
          </Text>
          <Text style={[styles.emptyCopy, { color: colors.onSurfaceVariant }]}>
            New chat photos and voice notes will appear here for review.
          </Text>
        </View>
      )}
      {selectedMedia ? (
        <ChatAttachmentViewer
          media={selectedMedia}
          moderator
          reviewFooter={reviewFooter}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  copy: { fontSize: 14, lineHeight: 21, marginBottom: 16 },
  count: { fontSize: 12, fontFamily: 'Inter_600SemiBold', marginBottom: 10 },
  item: { minHeight: 72, flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13, borderWidth: 1, borderRadius: 18, marginBottom: 9 },
  itemIcon: { width: 40, height: 40, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemCopy: { flex: 1 },
  itemTitle: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  itemSubtitle: { fontSize: 11, marginTop: 4 },
  empty: { alignItems: 'center', gap: 8, padding: 22, borderRadius: 20, marginTop: 10 },
  emptyTitle: { fontSize: 15, fontFamily: 'Inter_700Bold', textAlign: 'center' },
  emptyCopy: { fontSize: 12, lineHeight: 18, textAlign: 'center' },
  more: { alignSelf: 'center', padding: 12 },
  moreText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  actions: { flexDirection: 'row', gap: 10 },
  action: { minHeight: 46, flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, borderRadius: 22, borderWidth: 1, paddingHorizontal: 14 },
  approveAction: { borderWidth: 0 },
  actionText: { fontSize: 13, fontFamily: 'Inter_700Bold' },
});
