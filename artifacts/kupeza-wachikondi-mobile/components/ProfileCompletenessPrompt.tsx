import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useRef, useState } from 'react';
import {
  AppState,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/components/AuthProvider';
import { useColors } from '@/hooks/useColors';
import {
  getProfileCompletenessMessages,
  shouldClearPromptAfterPhotoUpload,
} from '@/utils/profile-photo-state';

const promptIntervalMs = 15 * 60 * 1000;
const lastUpdateKey = (userId: string) =>
  `kupeza.profile.last-updated:${userId}`;
const lastPromptKey = (userId: string) =>
  `kupeza.profile.last-completeness-prompt:${userId}`;
function timestamp(value: string | null): number {
  if (!value) return 0;
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function ProfileCompletenessPrompt() {
  const auth = useAuth();
  const colors = useColors();
  const userId = auth.account?.userId;
  const profile = auth.account?.profile;
  const [appIsActive, setAppIsActive] = useState(
    AppState.currentState === 'active',
  );
  const [message, setMessage] = useState<string | null>(null);
  const previousHasPhoto = useRef(Boolean(profile?.hasPhoto));
  const isComplete = Boolean(
    profile &&
      profile.hasPhoto &&
      profile.bio.trim() &&
      profile.interests.some((interest) => interest.trim()),
  );
  const hasPhoto = Boolean(profile?.hasPhoto);

  useEffect(() => {
    if (
      shouldClearPromptAfterPhotoUpload(previousHasPhoto.current, hasPhoto)
    ) {
      setMessage(null);
    }
    previousHasPhoto.current = hasPhoto;
  }, [hasPhoto]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      setAppIsActive(state === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (
      auth.status !== 'signed-in' ||
      auth.account?.requiresPasswordChange ||
      !userId ||
      !profile ||
      profile.visibilityStatus !== 'active' ||
      !appIsActive ||
      isComplete
    ) {
      setMessage(null);
      return;
    }
    if (message) return;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const evaluate = async (accountId: string, updatedAt: string) => {
      const [savedUpdate, savedPrompt] = await AsyncStorage.multiGet([
        lastUpdateKey(accountId),
        lastPromptKey(accountId),
      ]);
      if (cancelled) return;
      const now = Date.now();
      const storedUpdateAt = timestamp(savedUpdate[1]);
      const serverUpdateAt = Date.parse(updatedAt);
      let lastUpdatedAt = Math.max(
        storedUpdateAt,
        Number.isFinite(serverUpdateAt) ? serverUpdateAt : 0,
      );

      if (lastUpdatedAt === 0) {
        lastUpdatedAt = now;
      }
      if (!storedUpdateAt && !Number.isFinite(serverUpdateAt)) {
        await AsyncStorage.setItem(lastUpdateKey(accountId), String(lastUpdatedAt));
      }
      if (cancelled) return;

      const lastPromptAt = timestamp(savedPrompt[1]);
      const dueAt = Math.max(
        lastUpdatedAt + promptIntervalMs,
        lastPromptAt + promptIntervalMs,
      );
      if (now < dueAt) {
        timer = setTimeout(check, Math.min(dueAt - now, promptIntervalMs));
        return;
      }

      const messages = getProfileCompletenessMessages(hasPhoto);
      const nextMessage = messages[Math.floor(Math.random() * messages.length)];
      await AsyncStorage.setItem(lastPromptKey(accountId), String(now));
      if (!cancelled) setMessage(nextMessage);
    };

    const check = () => {
      // Do not show the reminder if its cooldown cannot be persisted.
      void evaluate(userId, profile.updatedAt).catch(() => undefined);
    };
    check();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [
    appIsActive,
    auth.status,
    hasPhoto,
    isComplete,
    message,
    profile,
    userId,
  ]);

  const dismiss = () => setMessage(null);
  const openProfile = () => {
    setMessage(null);
    router.push('/profile-edit');
  };

  return (
    <Modal
      transparent
      visible={Boolean(message)}
      animationType="fade"
      onRequestClose={dismiss}
    >
      <View style={[styles.overlay, { backgroundColor: colors.overlay }]}>
        <Pressable
          accessibilityLabel="Dismiss profile reminder"
          accessibilityRole="button"
          onPress={dismiss}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityViewIsModal
          style={[
            styles.card,
            { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder },
          ]}
        >
          <Text style={[styles.title, { color: colors.foreground }]}>
            Complete your profile
          </Text>
          <Text style={[styles.message, { color: colors.mutedForeground }]}>
            {message}
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={openProfile}
            style={[styles.primaryAction, { backgroundColor: colors.primary }]}
          >
            <Text style={[styles.primaryText, { color: colors.primaryForeground }]}>
              Update profile
            </Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={dismiss}
            style={styles.dismissAction}
          >
            <Text style={[styles.dismissText, { color: colors.mutedForeground }]}>
              Not now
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
    padding: 24,
    backgroundColor: 'rgba(0, 0, 0, 0.48)',
  },
  card: {
    width: '100%',
    maxWidth: 420,
    borderWidth: 1,
    borderRadius: 22,
    padding: 22,
  },
  title: { fontFamily: 'Inter_700Bold', fontSize: 19, marginBottom: 8 },
  message: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21 },
  primaryAction: {
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 46,
    borderRadius: 14,
    marginTop: 20,
  },
  primaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  dismissAction: { alignItems: 'center', padding: 12, marginTop: 2 },
  dismissText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
});
