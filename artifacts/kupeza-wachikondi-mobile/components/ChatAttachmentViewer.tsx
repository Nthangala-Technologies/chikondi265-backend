import {
  getChatMedia,
  getGetChatMediaUrl,
  getGetModerationChatMediaFileUrl,
  getModerationChatMediaFile,
  type ChatMedia,
} from '@workspace/api-client-react';
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Image } from 'expo-image';
import { useEffect, useState, type ReactNode } from 'react';
import { ActivityIndicator, Modal, Platform, StyleSheet, Text, View } from 'react-native';
import { getStoredSessionToken } from '@/components/AuthProvider';
import { Button } from '@/components/ui';
import { API_BASE_URL } from '@/constants/config';
import { useColors } from '@/hooks/useColors';

type Source = { uri: string; headers?: Record<string, string> };

export function ChatAttachmentViewer({
  media,
  onClose,
  moderator = false,
  reviewFooter,
}: {
  media: ChatMedia;
  onClose: () => void;
  moderator?: boolean;
  reviewFooter?: ReactNode;
}) {
  const colors = useColors();
  const [source, setSource] = useState<Source | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (media.expiredAt || media.kind === 'video') return;
    const controller = new AbortController();
    let blobUrl: string | undefined;
    void (async () => {
      if (Platform.OS === 'web') {
        const blob = moderator
          ? await getModerationChatMediaFile(media.id, {
              signal: controller.signal,
              responseType: 'blob',
            })
          : await getChatMedia(media.id, {
              signal: controller.signal,
              responseType: 'blob',
            });
        if (!controller.signal.aborted) {
          blobUrl = URL.createObjectURL(blob);
          setSource({ uri: blobUrl });
        }
        return;
      }
      const token = await getStoredSessionToken();
      if (!token) throw new Error('Not signed in');
      if (!controller.signal.aborted) {
        setSource({
          uri: `${API_BASE_URL}${moderator
            ? getGetModerationChatMediaFileUrl(media.id)
            : getGetChatMediaUrl(media.id)}`,
          headers: { Authorization: `Bearer ${token}` },
        });
      }
    })().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => {
      controller.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [media.expiredAt, media.id, media.kind, moderator]);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <View style={[styles.card, { backgroundColor: colors.card }]}>
          {media.expiredAt ? (
            <Text accessibilityRole="alert" style={{ color: colors.foreground }}>
              Attachment expired
            </Text>
          ) : media.kind === 'video' ? (
            <Text accessibilityRole="alert" style={{ color: colors.foreground }}>
              Video no longer supported
            </Text>
          ) : failed ? (
            <Text accessibilityRole="alert" style={{ color: colors.foreground }}>
              This attachment couldn’t be opened.
            </Text>
          ) : !source ? <ActivityIndicator color={colors.primary} /> : media.kind === 'audio' ? (
            <VoicePlayer source={source} />
          ) : (
            <Image source={source} cachePolicy="none" contentFit="contain" style={styles.preview}
              accessibilityLabel="Chat photo" onError={() => setFailed(true)} />
          )}
          {reviewFooter}
          <Button secondary onPress={onClose}>Close attachment</Button>
        </View>
      </View>
    </Modal>
  );
}

function VoicePlayer({ source }: { source: Source }) {
  const colors = useColors();
  const player = useAudioPlayer(source);
  const state = useAudioPlayerStatus(player);
  return state.error ? (
    <Text style={{ color: colors.foreground }}>This voice note couldn’t be played.</Text>
  ) : (
    <Button disabled={!state.isLoaded} onPress={() => {
      if (state.playing) player.pause();
      else {
        if (state.didJustFinish || state.currentTime >= state.duration) void player.seekTo(0);
        player.play();
      }
    }}>
      {!state.isLoaded ? 'Loading voice note…' : state.playing ? 'Pause' : 'Play voice note'}
    </Button>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 18, backgroundColor: 'rgba(0,0,0,0.62)' },
  card: { width: '100%', maxWidth: 500, padding: 16, borderRadius: 18, gap: 12 },
  preview: { width: '100%', height: 320 },
});
