import Feather from '@expo/vector-icons/Feather';
import { useGetCurrentUser } from '@workspace/api-client-react';
import React from 'react';
import { Pressable, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { useApp } from '@/components/AppProvider';
import { Button, Header, PhotoAvatar, Shell, SkeletonBox } from '@/components/ui';
import { USE_LIVE_API } from '@/constants/config';
import { ageFromBirthDate } from '@/utils/live-profile';
import { useColors } from '@/hooks/useColors';
import { getIntentionLabel } from '@/utils/intentions';

function ProfileField({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={[styles.field, { backgroundColor: colors.card, borderColor: colors.border }]}>
      <Text style={[styles.label, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.value, { color: colors.foreground }]}>{value || 'Not added yet'}</Text>
    </View>
  );
}

export default function ProfileScreen() {
  const colors = useColors();
  const { user } = useApp();
  const profileQuery = useGetCurrentUser({ query: { enabled: USE_LIVE_API } });
  const apiProfile = profileQuery.data?.profile;

  const refreshControl = USE_LIVE_API ? (
    <RefreshControl
      refreshing={profileQuery.isRefetching}
      onRefresh={() => void profileQuery.refetch()}
      tintColor={colors.primary}
    />
  ) : undefined;

  if (USE_LIVE_API && profileQuery.isPending) {
    return (
      <Shell>
        <Header title="Profile" back={false} />
        <View style={[styles.hero, { backgroundColor: colors.card, borderColor: colors.border, gap: 12 }]}>
          <SkeletonBox width={84} height={84} borderRadius={42} />
          <SkeletonBox width="52%" height={20} borderRadius={10} />
          <SkeletonBox width="38%" height={14} borderRadius={7} />
        </View>
        <View style={[styles.field, { backgroundColor: colors.card, borderColor: colors.border, gap: 8 }]}>
          <SkeletonBox width="28%" height={11} borderRadius={6} />
          <SkeletonBox width="90%" height={14} borderRadius={7} />
        </View>
        <View style={[styles.field, { backgroundColor: colors.card, borderColor: colors.border, gap: 8 }]}>
          <SkeletonBox width="32%" height={11} borderRadius={6} />
          <SkeletonBox width="72%" height={14} borderRadius={7} />
        </View>
      </Shell>
    );
  }

  if (USE_LIVE_API && profileQuery.isError) {
    return (
      <Shell refreshControl={refreshControl}>
        <Header title="Profile" back={false} />
        <View style={styles.state}>
          <Feather name="wifi-off" size={22} color={colors.mutedForeground} />
          <Text style={[styles.stateCopy, { color: colors.mutedForeground }]}>
            We couldn’t load your profile. Check your connection and try again.
          </Text>
          <Button onPress={() => void profileQuery.refetch()} secondary icon="repeat">
            Try again
          </Button>
        </View>
      </Shell>
    );
  }

  const profile = apiProfile;
  if (USE_LIVE_API && !profile) {
    return (
      <Shell refreshControl={refreshControl}>
        <Header title="Profile" back={false} />
        <View style={styles.state}>
          <Text style={[styles.stateCopy, { color: colors.mutedForeground }]}>
            Your account doesn’t have a profile yet.
          </Text>
        </View>
      </Shell>
    );
  }

  const displayName = USE_LIVE_API ? profile!.displayName : user.name;
  const age = USE_LIVE_API ? ageFromBirthDate(profile!.birthDate) : user.age;
  const city = USE_LIVE_API ? profile!.city : user.location;
  const bio = USE_LIVE_API ? profile!.bio : user.bio;
  const interests = USE_LIVE_API ? profile!.interests.join(', ') : user.interests.join(', ');
  const intention = getIntentionLabel(
    USE_LIVE_API ? profile!.intention : user.intention,
  );
  const completedChecks = [
    Boolean(displayName?.trim()),
    Boolean(age),
    Boolean(city?.trim()),
    Boolean(bio?.trim()),
    Boolean(interests?.trim()),
    Boolean(intention?.trim()),
  ];
  const completenessPercent = Math.round(
    (completedChecks.filter(Boolean).length / completedChecks.length) * 100,
  );

  return (
    <Shell refreshControl={refreshControl}>
      <Header title="Profile" back={false} />
      <View style={styles.actions}>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/profile-edit')}
          style={({ pressed }) => [
            styles.actionButton,
            { backgroundColor: colors.primary, opacity: pressed ? 0.8 : 1 },
          ]}
          testID="profile-edit-action"
        >
          <Feather name="edit-2" size={16} color={colors.primaryForeground} />
          <Text style={[styles.actionPrimaryText, { color: colors.primaryForeground }]}>Edit profile</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/settings')}
          style={({ pressed }) => [
            styles.actionButton,
            styles.settingsButton,
            { borderColor: colors.border, backgroundColor: colors.card, opacity: pressed ? 0.78 : 1 },
          ]}
          testID="profile-settings-action"
        >
          <Feather name="settings" size={16} color={colors.foreground} />
          <Text style={[styles.actionText, { color: colors.foreground }]}>Settings</Text>
        </Pressable>
      </View>
      <View style={[styles.hero, { backgroundColor: colors.card, borderColor: colors.border }]}>
        <PhotoAvatar photo={user.photo} size={88} />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change profile picture"
          onPress={() => router.push('/profile-photos')}
          style={({ pressed }) => [styles.changePhoto, pressed && { opacity: 0.72 }]}
          testID="profile-change-photo"
        >
          <Feather name="camera" size={14} color={colors.primary} />
          <Text style={[styles.changePhotoText, { color: colors.primary }]}>
            Change picture
          </Text>
        </Pressable>
        <Text style={[styles.name, { color: colors.foreground }]}>{displayName || 'Your profile'}</Text>
        <Text style={[styles.subtitle, { color: colors.mutedForeground }]}>
          {age ? `${age} years old` : 'Add your age'}{city ? ` · ${city}` : ''}
        </Text>
        <View style={styles.completenessWrap}>
          <View style={styles.completenessTop}>
            <Text style={[styles.completenessLabel, { color: colors.mutedForeground }]}>
              Profile completeness
            </Text>
            <Text style={[styles.completenessValue, { color: colors.primary }]}>
              {completenessPercent}%
            </Text>
          </View>
          <View style={[styles.completenessTrack, { backgroundColor: colors.muted }]}>
            <View
              style={[
                styles.completenessFill,
                { width: `${completenessPercent}%`, backgroundColor: colors.accent },
              ]}
            />
          </View>
        </View>
      </View>
      <ProfileField label="About" value={bio} />
      <ProfileField label="Interests" value={interests} />
      <ProfileField label="Looking for" value={intention} />
    </Shell>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  actionButton: {
    flex: 1,
    minHeight: 48,
    borderRadius: 999,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  settingsButton: { borderWidth: 1 },
  actionPrimaryText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  actionText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  state: { flex: 1, minHeight: 280, alignItems: 'center', justifyContent: 'center', gap: 12, padding: 24 },
  stateCopy: { fontSize: 14, lineHeight: 21, textAlign: 'center' },
  hero: { alignItems: 'center', padding: 22, borderWidth: 1, borderRadius: 24, marginBottom: 12 },
  changePhoto: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 10 },
  changePhotoText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  name: { fontFamily: 'Inter_700Bold', fontSize: 22, marginTop: 12 },
  subtitle: { fontSize: 13, marginTop: 5 },
  completenessWrap: { width: '100%', marginTop: 16, gap: 6 },
  completenessTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  completenessLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  completenessValue: { fontFamily: 'Inter_700Bold', fontSize: 12 },
  completenessTrack: { width: '100%', height: 6, borderRadius: 999, overflow: 'hidden' },
  completenessFill: { height: '100%', borderRadius: 999 },
  field: { borderWidth: 1, borderRadius: 20, padding: 15, marginBottom: 10 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 11, textTransform: 'uppercase', letterSpacing: 0.7 },
  value: { fontSize: 14, lineHeight: 21, marginTop: 6 },
});
