import React from 'react';
import { router } from 'expo-router';
import { useGetConnections } from '@workspace/api-client-react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useApp, getProfile } from '@/components/AppProvider';
import { LiveConnectionCard } from '@/components/LiveConnectionCard';
import { Avatar, Button, Header, Shell, SkeletonRowList } from '@/components/ui';
import { USE_LIVE_API } from '@/constants/config';
import { useColors } from '@/hooks/useColors';

function LiveMessages() {
  const colors = useColors();
  const connectionsQuery = useGetConnections();

  return (
    <Shell
      refreshControl={
        <RefreshControl
          refreshing={connectionsQuery.isRefetching}
          onRefresh={() => void connectionsQuery.refetch()}
          tintColor={colors.primary}
        />
      }
    >
      <Header title="Messages" back={false} />
      {connectionsQuery.isPending ? (
        <SkeletonRowList count={4} />
      ) : connectionsQuery.isError ? (
        <View style={styles.state}>
          <Text style={[styles.stateCopy, { color: colors.mutedForeground }]}>
            We couldn’t load your messages. Check your connection and try again.
          </Text>
          <Button onPress={() => void connectionsQuery.refetch()} secondary icon="repeat">
            Try again
          </Button>
        </View>
      ) : connectionsQuery.data?.length ? (
        connectionsQuery.data.map((connection) => (
          <LiveConnectionCard key={connection.id} connection={connection} mode="messages" />
        ))
      ) : (
        <View style={styles.state}>
          <Text style={[styles.stateCopy, { color: colors.mutedForeground }]}>
            Your conversations will appear here after you connect with someone.
          </Text>
        </View>
      )}
    </Shell>
  );
}

export default function MessagesScreen() {
  const colors = useColors();
  const { matches } = useApp();
  if (USE_LIVE_API) return <LiveMessages />;
  return (
    <Shell>
      <Header title="Messages" back={false} />
      {matches.map((match) => {
        const profile = getProfile(match.profileId);
        if (!profile) return null;
        const preview = match.lastMessage?.trim() || 'Say hi';
        return (
          <Pressable
            key={match.id}
            accessibilityRole="button"
            accessibilityLabel={`${profile.name}, ${preview}`}
            android_ripple={{ color: colors.ripple }}
            onPress={() => router.push({ pathname: '/chat/[matchId]', params: { matchId: match.id } })}
            style={[styles.row, { backgroundColor: colors.card, borderColor: colors.border }]}
          >
            <Avatar profile={profile} />
            <View style={styles.rowCopy}>
              <View style={styles.rowTop}>
                <Text style={[styles.name, { color: colors.onSurface }]} numberOfLines={1}>{profile.name}</Text>
                <Text style={[styles.time, { color: colors.onSurfaceVariant }]}>now</Text>
              </View>
              <Text style={[styles.message, { color: colors.onSurfaceVariant }, !match.lastMessage && styles.emptyMessage]} numberOfLines={1}>
                {preview}
              </Text>
            </View>
            {match.unread > 0 ? (
              <View style={[styles.badge, { backgroundColor: colors.primary }]}>
                <Text style={[styles.badgeText, { color: colors.primaryForeground }]}>{match.unread}</Text>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </Shell>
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
  rowCopy: { flex: 1, minWidth: 0, gap: 4 },
  rowTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { flex: 1, fontFamily: 'Inter_600SemiBold', fontSize: 16 },
  message: { fontSize: 14, lineHeight: 18 },
  emptyMessage: { fontStyle: 'italic' },
  time: { fontSize: 12 },
  badge: { minWidth: 18, height: 18, paddingHorizontal: 5, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 10, fontFamily: 'Inter_700Bold' },
  state: { minHeight: 200, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 20 },
  stateCopy: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
});