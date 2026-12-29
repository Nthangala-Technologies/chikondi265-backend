import Feather from '@expo/vector-icons/Feather';
import { useChangeCurrentPassword } from '@workspace/api-client-react';
import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Button, Header, Shell } from '@/components/ui';
import { useAuth } from '@/components/AuthProvider';
import { useColors } from '@/hooks/useColors';
import { friendlyApiError, useErrorModal } from '@/components/ErrorModal';

function getStrength(value: string) {
  if (!value) return { score: 0, label: '', color: 'transparent' };
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/[0-9]/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;
  if (score <= 1) return { score: 1, label: 'Weak', color: '#D64561' };
  if (score === 2) return { score: 2, label: 'Fair', color: '#D99829' };
  if (score === 3) return { score: 3, label: 'Good', color: '#C83E78' };
  return { score: 4, label: 'Strong', color: '#2B9B6C' };
}

export default function PasswordChangeScreen() {
  const colors = useColors();
  const { showError } = useErrorModal();
  const auth = useAuth();
  const changePassword = useChangeCurrentPassword();
  const requiresPasswordChange =
    auth.account?.requiresPasswordChange === true;
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPasswords, setShowPasswords] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [confirmError, setConfirmError] = useState('');
  const strength = getStrength(newPassword);

  async function savePassword() {
    setPasswordError('');
    setConfirmError('');
    if (newPassword.length < 8) {
      setPasswordError('Use at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setConfirmError('The new passwords do not match.');
      return;
    }

    try {
      await changePassword.mutateAsync({
        data: {
          ...(requiresPasswordChange ? {} : { currentPassword }),
          newPassword,
        },
      });
      if (requiresPasswordChange) auth.completePasswordChange();
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      Alert.alert(
        'Password updated',
        'Other sessions have been signed out. This device remains signed in.',
        [
          {
            text: requiresPasswordChange ? 'Continue' : 'Done',
            onPress: () =>
              requiresPasswordChange
                ? router.replace('/(tabs)')
                : router.back(),
          },
        ],
      );
    } catch (error) {
      showError(
        friendlyApiError(error, 'We couldn’t update your password. Check your connection and try again.'),
        'Could not update password',
      );
    }
  }

  function confirmSave() {
    Alert.alert(
      requiresPasswordChange
        ? 'Set a new password?'
        : 'Change your password?',
      'Other signed-in devices will need to sign in again.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: requiresPasswordChange ? 'Set password' : 'Change password',
          onPress: () => void savePassword(),
        },
      ],
    );
  }

  return (
    <Shell keyboardAware>
      <Header
        back={!requiresPasswordChange}
        right={
          requiresPasswordChange ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Sign out"
              onPress={() =>
                void auth.logout().catch((error) =>
                  showError(
                    friendlyApiError(
                      error,
                      'We could not sign you out. Please try again.',
                    ),
                    'Could not sign out',
                  ),
                )
              }
              style={({ pressed }) => [
                styles.signOutButton,
                {
                  backgroundColor: colors.secondary,
                  opacity: pressed ? 0.72 : 1,
                },
              ]}
              testID="button-forced-password-signout"
            >
              <Feather name="log-out" size={17} color={colors.primary} />
            </Pressable>
          ) : undefined
        }
      />
      {requiresPasswordChange ? (
        <View
          accessibilityRole="alert"
          style={[
            styles.forcedBanner,
            {
              backgroundColor: colors.primaryContainer,
              borderColor: colors.border,
            },
          ]}
          testID="forced-password-change-banner"
        >
          <Feather name="info" size={17} color={colors.primary} />
          <Text style={[styles.forcedBannerText, { color: colors.onPrimaryContainer }]}>
            You&apos;re using a temporary password. Please set a new password to
            continue.
          </Text>
        </View>
      ) : null}
      <Text style={[styles.heading, { color: colors.foreground }]}>
        {requiresPasswordChange ? 'Set a new password' : 'Change password'}
      </Text>
      <Text style={[styles.intro, { color: colors.mutedForeground }]}>
        Choose a password with at least 8 characters, including uppercase, lowercase, a number, and a symbol.
      </Text>

      {!requiresPasswordChange ? (
        <PasswordInput
          label="Current password"
          testID="current-password"
          value={currentPassword}
          onChangeText={setCurrentPassword}
          showPasswords={showPasswords}
          onToggleVisibility={() => setShowPasswords((v) => !v)}
          autoComplete="current-password"
          textContentType="password"
        />
      ) : null}

      <PasswordInput
        label="New password"
        testID="new-password"
        value={newPassword}
        onChangeText={(value) => {
          setNewPassword(value);
          if (passwordError) setPasswordError('');
        }}
        showPasswords={showPasswords}
        onToggleVisibility={() => setShowPasswords((v) => !v)}
        autoComplete="new-password"
        textContentType="newPassword"
      />

      {passwordError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.primary }]}>
          {passwordError}
        </Text>
      ) : null}

      {newPassword.length > 0 ? (
        <View style={styles.strengthWrap}>
          <View style={styles.strengthBars}>
            {[1, 2, 3, 4].map((segment) => (
              <View
                key={segment}
                style={[
                  styles.strengthBar,
                  {
                    backgroundColor:
                      segment <= strength.score ? strength.color : colors.muted,
                  },
                ]}
              />
            ))}
          </View>
          <Text style={[styles.strengthLabel, { color: strength.color }]}>
            {strength.label}
          </Text>
        </View>
      ) : null}

      <PasswordInput
        label="Confirm new password"
        testID="confirm-new-password"
        value={confirmPassword}
        onChangeText={(value) => {
          setConfirmPassword(value);
          if (confirmError) setConfirmError('');
        }}
        showPasswords={showPasswords}
        autoComplete="new-password"
        textContentType="newPassword"
        hasError={Boolean(confirmError)}
      />

      {confirmError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.primary }]}>
          {confirmError}
        </Text>
      ) : null}

      <View style={{ height: 22 }} />
      <Button
        testID="submit-password-change"
        onPress={confirmSave}
        disabled={changePassword.isPending}
        icon="lock"
      >
        {changePassword.isPending ? 'Updating…' : 'Update password'}
      </Button>
    </Shell>
  );
}

function PasswordInput({
  label,
  testID,
  value,
  onChangeText,
  showPasswords,
  onToggleVisibility,
  autoComplete,
  textContentType,
  hasError = false,
}: {
  label: string;
  testID: string;
  value: string;
  onChangeText: (text: string) => void;
  showPasswords: boolean;
  onToggleVisibility?: () => void;
  autoComplete: 'current-password' | 'new-password';
  textContentType: 'password' | 'newPassword';
  hasError?: boolean;
}) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.mutedForeground }]}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          {
            backgroundColor: colors.card,
            borderColor: hasError
              ? colors.primary
              : focused
                ? colors.accent
                : colors.border,
          },
        ]}
      >
        <Feather
          name="lock"
          size={17}
          color={focused ? colors.primary : colors.mutedForeground}
          style={styles.leadingIcon}
        />
        <TextInput
          testID={testID}
          accessibilityLabel={label}
          value={value}
          onChangeText={onChangeText}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          secureTextEntry={!showPasswords}
          autoComplete={autoComplete}
          textContentType={textContentType}
          style={[styles.input, { color: colors.foreground }]}
        />
        {onToggleVisibility ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={showPasswords ? 'Hide passwords' : 'Show passwords'}
            onPress={onToggleVisibility}
            style={({ pressed }) => [styles.eyeButton, pressed && { opacity: 0.7 }]}
          >
            <Feather
              name={showPasswords ? 'eye-off' : 'eye'}
              size={18}
              color={colors.mutedForeground}
            />
          </Pressable>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontFamily: 'Inter_700Bold',
    fontSize: 22,
    marginBottom: 8,
  },
  intro: { fontSize: 14, lineHeight: 20, marginBottom: 14 },
  forcedBanner: {
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 11,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 16,
  },
  forcedBannerText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    lineHeight: 19,
  },
  signOutButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  field: { marginBottom: 12 },
  label: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 12,
    marginBottom: 7,
  },
  inputWrap: {
    minHeight: 54,
    borderRadius: 18,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
  },
  leadingIcon: { marginRight: 10 },
  input: {
    flex: 1,
    minHeight: 52,
    fontSize: 15,
  },
  eyeButton: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 6,
  },
  strengthWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: -4,
    marginBottom: 12,
  },
  strengthBars: { flex: 1, flexDirection: 'row', gap: 6 },
  strengthBar: { flex: 1, height: 4, borderRadius: 2 },
  strengthLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 11, minWidth: 44, textAlign: 'right' },
  error: { fontSize: 12, marginTop: 2 },
});
