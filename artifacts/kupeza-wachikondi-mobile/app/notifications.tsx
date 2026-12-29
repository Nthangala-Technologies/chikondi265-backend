import Feather from '@expo/vector-icons/Feather';
import { useGetNotifications } from '@workspace/api-client-react';
import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Button, Header, Shell, SkeletonRowList } from '@/components/ui';
import { useColors } from '@/hooks/useColors';

const icons = {
  like: 'heart',
  match: 'users',
  message: 'message-circle',
} as const;

function relativeTime(value: string) {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return 'now';
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  const date = new Date(value);
  if (hours < 24 && date.toDateString() === new Date().toDateString()) return `${hours}h`;
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
  if (minutes < 7 * 24 * 60) return date.toLocaleDateString([], { weekday: 'short' });
  return date.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export default function NotificationsScreen() {
  const colors = useColors();
  const notificationsQuery = useGetNotifications({
    query: { refetchInterval: 15_000 },
  });
  const items = notificationsQuery.data?.items ?? [];

  return (
    <Shell
      refreshControl={
        <RefreshControl
          refreshing={notificationsQuery.isRefetching}
          onRefresh={() => void notificationsQuery.refetch()}
          tintColor={colors.primary}
        />
      }
    >
      <Header title="Notifications" back />
      {notificationsQuery.isPending ? (
        <SkeletonRowList count={4} />
      ) : notificationsQuery.isError ? (
        <View style={styles.state}>
          <Text style={[styles.copy, { color: colors.mutedForeground, textAlign: 'center' }]}>
            We couldn’t load your notifications. Check your connection and try again.
          </Text>
          <Button onPress={() => void notificationsQuery.refetch()} secondary icon="repeat">
            Try again
          </Button>
        </View>
      ) : items.length === 0 ? (
        <View style={styles.state}>
          <Feather name="bell" size={24} color={colors.mutedForeground} />
          <Text style={[styles.copy, { color: colors.mutedForeground, textAlign: 'center' }]}>
            New likes, matches, and unread messages will appear here.
          </Text>
        </View>
      ) : items.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          accessibilityHint="Opens the related likes, match, or conversation screen"
          onPress={() => {
            if (item.kind === 'like') router.push('/(tabs)/likes');
            else if (item.kind === 'match') router.push('/(tabs)/matches');
            else if (item.connectionId) router.push({ pathname: '/chat/[matchId]', params: { matchId: item.connectionId } });
            else router.push('/(tabs)/messages');
          }}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: colors.card, borderColor: colors.border, opacity: pressed ? 0.78 : 1 },
          ]}
          testID={`notification-${item.kind}-${item.id}`}
          android_ripple={{ color: colors.ripple }}
        >
          <View style={[styles.icon, { backgroundColor: colors.surfaceVariant }]}>
            <Feather name={icons[item.kind]} size={22} color={colors.secondaryForeground} />
          </View>
          <View style={{ flex: 1 }}>
            <View style={styles.titleRow}>
              <Text style={[styles.title, { color: colors.onSurface }]} numberOfLines={1}>{item.title}</Text>
              <Text style={[styles.time, { color: colors.onSurfaceVariant }]}>{relativeTime(item.createdAt)}</Text>
            </View>
            <Text style={[styles.copy, { color: colors.onSurfaceVariant }]} numberOfLines={1}>{item.body}</Text>
          </View>
        </Pressable>
      ))}
    </Shell>
  );
}

const styles = StyleSheet.create({
  row: { minHeight: 78, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 14, paddingVertical: 12, marginBottom: 10, borderWidth: 1, borderRadius: 20 },
  icon: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  title: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16 },
  copy: { fontSize: 14, lineHeight: 18, marginTop: 4 },
  time: { fontSize: 12 },
  state: { minHeight: 220, justifyContent: 'center', alignItems: 'center', gap: 12, padding: 24 },
});
