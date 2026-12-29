import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';
import type { VersionGateState } from '@/hooks/useVersionGate';

type VersionUpdate = Extract<VersionGateState, { kind: 'required' | 'optional' }>;

function canOpenDownloadUrl(url: string): boolean {
  return /^https:\/\/\S+$/i.test(url);
}

function UpdateDetails({ update }: { update: VersionUpdate }) {
  const colors = useColors();
  const [opening, setOpening] = useState(false);
  const [openError, setOpenError] = useState<string | null>(null);
  const hasDownloadUrl = canOpenDownloadUrl(update.update.downloadUrl);

  const openUpdate = async () => {
    if (!hasDownloadUrl || opening) return;
    setOpening(true);
    setOpenError(null);
    try {
      await Linking.openURL(update.update.downloadUrl);
    } catch {
      setOpenError('The update link could not be opened. Please try again later.');
    } finally {
      setOpening(false);
    }
  };

  return (
    <>
      <Text style={[styles.eyebrow, { color: colors.primary }]}>CHIKONDI265</Text>
      <Text style={[styles.title, { color: colors.foreground }]}>
        {update.kind === 'required'
          ? 'A new version is required'
          : 'A new version is available'}
      </Text>
      <Text style={[styles.body, { color: colors.mutedForeground }]}>
        Update the app to keep using the latest features and security improvements.
      </Text>
      <View style={[styles.versionCard, { backgroundColor: colors.muted }]}>
        <VersionLine label="Current version" value={update.installedVersion} />
        <View style={[styles.divider, { backgroundColor: colors.border }]} />
        <VersionLine
          label={update.kind === 'required' ? 'Required version' : 'Latest version'}
          value={
            update.kind === 'required'
              ? update.requiredVersion
              : update.update.latestVersion
          }
        />
      </View>
      {!hasDownloadUrl ? (
        <Text style={[styles.linkHint, { color: colors.mutedForeground }]}>
          The update link has not been configured yet. Please contact support.
        </Text>
      ) : null}
      {openError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.destructive }]}>
          {openError}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !hasDownloadUrl || opening }}
        disabled={!hasDownloadUrl || opening}
        onPress={() => void openUpdate()}
        style={({ pressed }) => [
          styles.primaryButton,
          { backgroundColor: colors.primary },
          (!hasDownloadUrl || opening) && { opacity: 0.55 },
          pressed && hasDownloadUrl && !opening && styles.pressed,
        ]}
        testID="app-update-now"
      >
        {opening ? (
          <ActivityIndicator color={colors.primaryForeground} />
        ) : (
          <Text style={[styles.primaryButtonText, { color: colors.primaryForeground }]}>
            Update now
          </Text>
        )}
      </Pressable>
    </>
  );
}

function VersionLine({ label, value }: { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={styles.versionLine}>
      <Text style={[styles.versionLabel, { color: colors.mutedForeground }]}>{label}</Text>
      <Text style={[styles.versionValue, { color: colors.foreground }]}>{value}</Text>
    </View>
  );
}

export function VersionCheckLoading() {
  const colors = useColors();
  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={styles.loadingScreen}
    >
      <ActivityIndicator color={colors.primary} size="large" />
      <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>
        Checking for app updates…
      </Text>
    </SafeAreaView>
  );
}

export function RequiredUpdateScreen({ update }: { update: VersionUpdate }) {
  const colors = useColors();

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => true,
    );
    return () => subscription.remove();
  }, []);

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={styles.requiredScreen}
    >
      <ScrollView
        contentContainerStyle={styles.requiredContent}
        bounces={false}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.brandMark, { backgroundColor: colors.primary }]}>
          <Text style={[styles.brandMarkText, { color: colors.primaryForeground }]}>C</Text>
        </View>
        <View style={[styles.detailsCard, { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder, borderWidth: 1 }]}>
          <UpdateDetails update={update} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

export function UpdateAvailableModal({
  update,
  onDismiss,
}: {
  update: VersionUpdate | null;
  onDismiss?: () => void;
}) {
  const colors = useColors();
  const visible = update?.kind === 'optional';

  return (
    <Modal
      animationType="fade"
      transparent
      visible={visible}
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <View style={[styles.modalBackdrop, { backgroundColor: colors.overlay }]}>
        <View style={[styles.modalCard, { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder, borderWidth: 1 }]}>
          {update ? <UpdateDetails update={update} /> : null}
          <Pressable
            accessibilityRole="button"
            onPress={onDismiss}
            style={({ pressed }) => [
              styles.secondaryButton,
              { borderColor: colors.border },
              pressed && styles.pressed,
            ]}
            testID="app-update-later"
          >
            <Text style={[styles.secondaryButtonText, { color: colors.foreground }]}>
              Later
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  loadingScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 14,
    padding: 24,
  },
  loadingText: {
    fontSize: 14,
    fontFamily: 'Inter_500Medium',
  },
  requiredScreen: {
    flex: 1,
  },
  requiredContent: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
  },
  brandMark: {
    alignSelf: 'center',
    width: 58,
    height: 58,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 20,
  },
  brandMarkText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 28,
  },
  detailsCard: {
    borderRadius: 24,
    padding: 24,
  },
  eyebrow: {
    fontFamily: 'Inter_700Bold',
    fontSize: 12,
    letterSpacing: 1.5,
    textAlign: 'center',
    marginBottom: 10,
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 27,
    lineHeight: 34,
    textAlign: 'center',
  },
  body: {
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 10,
  },
  versionCard: {
    borderRadius: 16,
    paddingHorizontal: 16,
    marginTop: 24,
  },
  versionLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 15,
  },
  versionLabel: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
  },
  versionValue: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
  },
  linkHint: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 14,
  },
  error: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 10,
  },
  primaryButton: {
    minHeight: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginTop: 20,
  },
  primaryButtonText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
  },
  secondaryButton: {
    minHeight: 50,
    borderWidth: 1,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
    marginTop: 10,
  },
  secondaryButtonText: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 15,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  modalCard: {
    borderRadius: 24,
    padding: 22,
  },
  pressed: {
    opacity: 0.82,
    transform: [{ scale: 0.985 }],
  },
});
