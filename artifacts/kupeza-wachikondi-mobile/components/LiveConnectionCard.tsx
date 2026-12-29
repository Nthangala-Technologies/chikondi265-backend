import Feather from '@expo/vector-icons/Feather';
import type { Connection } from '@workspace/api-client-react';
import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { defaultAvatarForUser } from '@/components/AppProvider';
import { UnreadBadge } from '@/components/UnreadBadge';
import { OnlineIndicator } from '@/components/OnlineIndicator';
import { Button, PhotoAvatar } from '@/components/ui';
import { chatAccessFor } from '@/utils/chat-access';
import { useColors } from '@/hooks/useColors';

type Props = {
  connection: Connection;
  mode: 'matches' | 'messages';
};

export function LiveConnectionCard({ connection, mode }: Props) {
  const colors = useColors();
  const profile = connection.otherProfile;
  const access = chatAccessFor(connection);
  const chatEnabled = access === 'available';
  const name = profile?.displayName ?? 'Profile unavailable';
  const preview = (chatEnabled && connection.lastMessage?.body) ||
    (chatEnabled ? 'Say hi' : access === 'unavailable' ? 'Chat unavailable' : 'Subscription required');
  const messageTime = chatEnabled && connection.lastMessage
    ? formatLastMessageTime(connection.lastMessage.createdAt)
    : '';
  const openChat = () => {
    if (!profile || access === 'unavailable') return;
    if (!chatEnabled) {
      router.push('/subscriptions');
      return;
    }
    router.push({
      pathname: '/chat/[matchId]',
      params: { matchId: connection.id },
    });
  };

  const row = (
    <View
      style={[
        styles.row,
        { backgroundColor: colors.card, borderColor: colors.border },
      ]}
    >
      {profile ? (
        <View style={styles.avatarWrap}>
          <PhotoAvatar
            photo={profile.photoUrl ?? profile.photoId ?? defaultAvatarForUser(profile.userId)}
            size={52}
          />
          {profile.is_online ? <OnlineIndicator size={13} style={styles.onlineDot} /> : null}
        </View>
      ) : (
        <View style={[styles.avatar, { backgroundColor: colors.surfaceVariant }]}>
          <Feather name="user" size={20} color={colors.onSurfaceVariant} />
        </View>
      )}
      <View style={styles.copy}>
        <View style={styles.titleRow}>
          <Text style={[styles.name, { color: colors.onSurface }]} numberOfLines={1}>
            {name}
          </Text>
          {mode === 'matches' && connection.isNew ? (
            <UnreadBadge count={1} label="new match" />
          ) : null}
          {messageTime ? (
            <Text style={[styles.timestamp, { color: colors.onSurfaceVariant }]}>
              {messageTime}
            </Text>
          ) : null}
        </View>
        <Text
          style={[
            styles.preview,
            { color: colors.onSurfaceVariant },
            !connection.lastMessage && styles.emptyPreview,
          ]}
          numberOfLines={1}
          ellipsizeMode="tail"
        >
          {preview}
        </Text>
      </View>
      {mode === 'matches' ? (
        <Button
          disabled={!profile || access === 'unavailable'}
          onPress={openChat}
          testID={`button-chat-${connection.id}`}
        >
          {chatEnabled ? 'Open chat' : access === 'unavailable' ? 'Unavailable' : 'View plans'}
        </Button>
      ) : !chatEnabled ? (
        <Feather name="lock" size={20} color={colors.onSurfaceVariant} />
      ) : null}
    </View>
  );

  if (mode === 'matches') return row;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${preview}`}
      android_ripple={{ color: colors.ripple }}
      onPress={openChat}
      disabled={!profile || access === 'unavailable'}
      style={({ pressed }) => [pressed && { opacity: 0.78 }]}
      testID={`button-message-${connection.id}`}
    >
      {row}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 78,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderRadius: 20,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarWrap: { width: 52, height: 52 },
  onlineDot: { position: 'absolute', right: 0, bottom: 0 },
  copy: { flex: 1, minWidth: 0, gap: 4 },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  name: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16 },
  timestamp: { fontSize: 12 },
  preview: { fontSize: 14, lineHeight: 18 },
  emptyPreview: { fontStyle: 'italic' },
});

function formatLastMessageTime(value: string): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return '';
  const elapsed = Math.max(0, Date.now() - date.getTime());
  const minutes = Math.floor(elapsed / 60_000);
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24 && date.toDateString() === new Date().toDateString()) {
    return `${hours}h`;
  }
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  if (elapsed < 7 * 86_400_000) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}
