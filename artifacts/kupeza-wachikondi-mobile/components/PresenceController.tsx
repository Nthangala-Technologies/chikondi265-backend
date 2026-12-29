import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  sendPresenceHeartbeat,
  useGetConnections,
  type Connection,
} from '@workspace/api-client-react';
import { BlurView } from 'expo-blur';
import { router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, PhotoAvatar } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { defaultAvatarForGender } from '@/components/AppProvider';
import { useColors } from '@/hooks/useColors';
import { useTheme } from '@/components/ThemeProvider';
import { findUnseenOnlineConnection } from '@/utils/online-match';

const HEARTBEAT_INTERVAL_MS = 60_000;
const SEEN_MATCHES_STORAGE_PREFIX = 'kupeza.online-match-seen:v1:';

function isForegroundNow(): boolean {
  if (Platform.OS === 'web') {
    return typeof document !== 'undefined' && document.visibilityState === 'visible';
  }
  return AppState.currentState === 'active';
}

export function PresenceController() {
  const { status, account } = useAuth();
  const colors = useColors();
  const { scheme } = useTheme();
  const userId = status === 'signed-in' ? account?.userId ?? null : null;
  const active = Boolean(
    userId && account?.requiresPasswordChange !== true,
  );
  const [foreground, setForeground] = useState(isForegroundNow);
  const foregroundRef = useRef(foreground);
  const [foregroundRevision, setForegroundRevision] = useState(0);
  const dataUpdatedAfterResume = useRef(0);
  const [seenLoadedUserId, setSeenLoadedUserId] = useState<string | null>(null);
  const seenConnectionIds = useRef(new Set<string>());
  const shownThisForeground = useRef(false);
  const [visibleConnection, setVisibleConnection] =
    useState<Connection | null>(null);
  const connectionsQuery = useGetConnections({
    query: {
      enabled: active,
      refetchOnMount: 'always',
      refetchOnWindowFocus: false,
      refetchInterval: active && foreground ? HEARTBEAT_INTERVAL_MS : false,
      refetchIntervalInBackground: false,
    },
  });

  useEffect(() => {
    const updateForeground = (nextForeground: boolean) => {
      if (foregroundRef.current === nextForeground) return;
      foregroundRef.current = nextForeground;
      setForeground(nextForeground);
      if (nextForeground) {
        shownThisForeground.current = false;
        dataUpdatedAfterResume.current = Date.now();
        setForegroundRevision((revision) => revision + 1);
      } else {
        setVisibleConnection(null);
      }
    };

    if (Platform.OS === 'web') {
      const onVisibilityChange = () => {
        updateForeground(document.visibilityState === 'visible');
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      return () =>
        document.removeEventListener('visibilitychange', onVisibilityChange);
    }

    const subscription = AppState.addEventListener('change', (nextState) => {
      updateForeground(nextState === 'active');
    });
    updateForeground(AppState.currentState === 'active');
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (!active || !foreground) return;
    let current = true;
    const heartbeat = async () => {
      try {
        await sendPresenceHeartbeat();
      } catch (error) {
        if (current && __DEV__) {
          console.warn('[presence] Heartbeat failed', {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          });
        }
      }
    };
    void heartbeat();
    const interval = setInterval(() => void heartbeat(), HEARTBEAT_INTERVAL_MS);
    return () => {
      current = false;
      clearInterval(interval);
    };
  }, [active, foreground, foregroundRevision]);

  useEffect(() => {
    if (!active || !foreground || foregroundRevision === 0) return;
    void connectionsQuery.refetch();
  }, [active, connectionsQuery.refetch, foreground, foregroundRevision]);

  useEffect(() => {
    let current = true;
    seenConnectionIds.current = new Set<string>();
    setVisibleConnection(null);
    shownThisForeground.current = false;
    setSeenLoadedUserId(null);
    if (!userId) return () => {
      current = false;
    };

    const storageKey = `${SEEN_MATCHES_STORAGE_PREFIX}${userId}`;
    void AsyncStorage.getItem(storageKey)
      .then((raw) => {
        if (!current || !raw) return;
        try {
          const parsed: unknown = JSON.parse(raw);
          if (Array.isArray(parsed)) {
            seenConnectionIds.current = new Set(
              parsed.filter((id): id is string => typeof id === 'string'),
            );
          }
        } catch {
          if (__DEV__) console.warn('[presence] Ignoring invalid seen-match state.');
        }
      })
      .catch((error: unknown) => {
        if (__DEV__) {
          console.warn('[presence] Could not load seen-match state', {
            errorName: error instanceof Error ? error.name : 'UnknownError',
          });
        }
      })
      .finally(() => {
        if (current) setSeenLoadedUserId(userId);
      });
    return () => {
      current = false;
    };
  }, [userId]);

  useEffect(() => {
    if (
      !active ||
      !foreground ||
      !userId ||
      seenLoadedUserId !== userId ||
      !connectionsQuery.data ||
      connectionsQuery.dataUpdatedAt < dataUpdatedAfterResume.current ||
      shownThisForeground.current
    ) {
      return;
    }

    const match = findUnseenOnlineConnection(
      connectionsQuery.data,
      seenConnectionIds.current,
    );
    if (!match) return;

    shownThisForeground.current = true;
    seenConnectionIds.current.add(match.id);
    setVisibleConnection(match);
    void AsyncStorage.setItem(
      `${SEEN_MATCHES_STORAGE_PREFIX}${userId}`,
      JSON.stringify([...seenConnectionIds.current]),
    ).catch((error: unknown) => {
      if (__DEV__) {
        console.warn('[presence] Could not persist seen-match state', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    });
  }, [
    active,
    connectionsQuery.data,
    connectionsQuery.dataUpdatedAt,
    foreground,
    seenLoadedUserId,
    userId,
  ]);

  useEffect(() => {
    if (!active) setVisibleConnection(null);
  }, [active]);

  if (!visibleConnection?.otherProfile) return null;

  const other = visibleConnection.otherProfile;
  const ownPhoto =
    account?.profile?.photoUrl ??
    account?.profile?.photoId ??
    defaultAvatarForGender(account?.profile?.gender);
  const otherPhoto = other.photoUrl ?? other.photoId;
  const closeModal = () => setVisibleConnection(null);
  const openChat = () => {
    const connectionId = visibleConnection.id;
    setVisibleConnection(null);
    router.push({ pathname: '/chat/[matchId]', params: { matchId: connectionId } });
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={closeModal}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss online match"
          onPress={closeModal}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.card,
            {
              borderColor: colors.glassBorder,
              backgroundColor: colors.surfaceContainerHigh,
            },
          ]}
        >
          <BlurView
            intensity={38}
            tint="dark"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Close online match"
            onPress={closeModal}
            style={styles.close}
            testID="button-dismiss-online-match"
          >
            <Ionicons name="close" size={21} color={colors.onSurfaceVariant} />
          </Pressable>
          <View style={[styles.heart, { backgroundColor: colors.primary }]}>
            <Ionicons name="heart" size={24} color={colors.primaryForeground} />
          </View>
          <View style={styles.avatars}>
            <PhotoAvatar photo={ownPhoto} size={76} />
            <View style={[styles.heartMini, { backgroundColor: colors.accent }]}>
              <Ionicons name="heart" size={15} color={colors.primary} />
            </View>
            <PhotoAvatar photo={otherPhoto} size={76} />
          </View>
          <Text style={[styles.title, { color: colors.onSurface }]}>
            It’s mutual!
          </Text>
          <Text style={[styles.copy, { color: colors.onSurfaceVariant }]}>
            You and {other.displayName} like each other — they’re online now.
          </Text>
          <Button onPress={openChat} testID="button-open-online-match-chat">
            Open chat
          </Button>
          <Pressable
            accessibilityRole="button"
            onPress={closeModal}
            style={styles.dismiss}
            testID="button-later-online-match"
          >
            <Text style={[styles.dismissText, { color: colors.onSurfaceVariant }]}>
              Maybe later
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
  },
  card: {
    width: '100%',
    maxWidth: 390,
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 24,
    paddingTop: 42,
    paddingBottom: 22,
    borderWidth: 1,
    borderRadius: 28,
    overflow: 'hidden',
    shadowColor: '#100916',
    shadowOpacity: 0.22,
    shadowRadius: 26,
    shadowOffset: { width: 0, height: 14 },
    elevation: 14,
  },
  close: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 2,
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 20,
  },
  heart: {
    width: 52,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 26,
  },
  avatars: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginTop: 2,
  },
  heartMini: {
    position: 'absolute',
    zIndex: 1,
    left: 64,
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 15,
    borderWidth: 2,
    borderColor: '#FFFFFF',
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 25,
    textAlign: 'center',
  },
  copy: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginBottom: 4,
  },
  dismiss: {
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  dismissText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
});
