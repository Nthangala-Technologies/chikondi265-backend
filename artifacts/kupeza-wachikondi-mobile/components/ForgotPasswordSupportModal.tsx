import Feather from '@expo/vector-icons/Feather';
import React, { useEffect, useRef } from 'react';
import {
  Alert,
  Animated,
  Linking,
  Modal,
  Pressable,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { getSupportContact } from '@/constants/config';
import { useColors } from '@/hooks/useColors';

type Props = {
  visible: boolean;
  onClose: () => void;
};

export function ForgotPasswordSupportModal({ visible, onClose }: Props) {
  const colors = useColors();
  const scale = useRef(new Animated.Value(0.94)).current;
  const contact = getSupportContact(
    'Hello, I need help resetting my Chikondi265 password.',
  );

  useEffect(() => {
    if (!visible) return;
    scale.setValue(0.94);
    const animation = Animated.spring(scale, {
      toValue: 1,
      damping: 20,
      stiffness: 220,
      useNativeDriver: Platform.OS !== 'web',
    });
    animation.start();
    return () => animation.stop();
  }, [scale, visible]);

  async function openSupport() {
    if (!contact) {
      Alert.alert(
        'WhatsApp support unavailable',
        'WhatsApp support is not configured in this app build.',
      );
      return;
    }
    try {
      await Linking.openURL(contact.url);
    } catch {
      Alert.alert(
        'Unable to open support',
        'This device could not open WhatsApp. Please try again later.',
      );
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View
        style={[styles.root, { backgroundColor: colors.overlay }]}
        accessibilityViewIsModal
        testID="forgot-password-modal"
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close forgot password dialog"
          onPress={onClose}
          style={StyleSheet.absoluteFill}
          testID="forgot-password-backdrop"
        />
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: colors.glassSurface,
              borderColor: colors.glassBorder,
              opacity: scale.interpolate({
                inputRange: [0.94, 1],
                outputRange: [0, 1],
              }),
              transform: [{ scale }],
            },
          ]}
        >
          <View
            style={[
              styles.badge,
              {
                backgroundColor: colors.glassInput,
                borderColor: colors.glassBorder,
              },
            ]}
          >
            <Feather name="shield" size={20} color={colors.accent} />
          </View>
          <Text style={[styles.title, { color: colors.onGradient }]}>
            Forgot your password?
          </Text>
          <Text style={[styles.body, { color: colors.onGradientMuted }]}>
            For your security, password recovery is handled by our support team.
            Contact us to verify your identity and we&apos;ll issue a temporary
            password (valid 24 hours).
          </Text>

          <View style={styles.actions}>
            <SupportAction
              label="WhatsApp Support"
              hint="Opens WhatsApp"
              icon="message-circle"
              disabled={!contact}
              colors={colors}
              testID="forgot-password-whatsapp"
              onPress={() => void openSupport()}
            />
          </View>

          {!contact ? (
            <Text
              style={[styles.configurationNote, { color: colors.onGradientSubtle }]}
              testID="forgot-password-config-note"
            >
              WhatsApp support is unavailable in this build.
            </Text>
          ) : null}

          <Text style={[styles.footer, { color: colors.onGradientMuted }]}>
            You&apos;ll be asked to set a new password after signing in.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={onClose}
            style={({ pressed }) => [
              styles.closeButton,
              {
                backgroundColor: colors.accent,
                opacity: pressed ? 0.82 : 1,
              },
            ]}
            testID="forgot-password-got-it"
          >
            <Text style={[styles.closeLabel, { color: colors.accentForeground }]}>
              Got it
            </Text>
          </Pressable>
        </Animated.View>
      </View>
    </Modal>
  );
}

function SupportAction({
  label,
  hint,
  icon,
  disabled,
  colors,
  testID,
  onPress,
}: {
  label: string;
  hint: string;
  icon: 'message-circle';
  disabled: boolean;
  colors: ReturnType<typeof useColors>;
  testID: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.action,
        {
          backgroundColor: colors.glassInput,
          borderColor: colors.glassBorder,
          opacity: disabled ? 0.48 : pressed ? 0.76 : 1,
        },
      ]}
      testID={testID}
    >
      <View
        style={[
          styles.actionIcon,
          { backgroundColor: colors.accent },
        ]}
      >
        <Feather name={icon} size={17} color={colors.accentForeground} />
      </View>
      <View style={styles.actionCopy}>
        <Text style={[styles.actionLabel, { color: colors.onGradient }]}>
          {label}
        </Text>
        <Text style={[styles.actionHint, { color: colors.onGradientSubtle }]}>
          {hint}
        </Text>
      </View>
      <Feather name="external-link" size={16} color={colors.accent} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 28,
  },
  card: {
    width: '100%',
    maxWidth: 430,
    borderWidth: 1,
    borderRadius: 30,
    padding: 24,
    alignItems: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.2,
    shadowRadius: 28,
    shadowOffset: { width: 0, height: 16 },
    elevation: 14,
  },
  badge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  title: {
    fontFamily: 'Inter_700Bold',
    fontSize: 22,
    lineHeight: 28,
    textAlign: 'center',
  },
  body: {
    fontFamily: 'Inter_400Regular',
    fontSize: 14,
    lineHeight: 21,
    textAlign: 'center',
    marginTop: 10,
  },
  actions: {
    alignSelf: 'stretch',
    gap: 10,
    marginTop: 22,
  },
  action: {
    minHeight: 64,
    borderRadius: 22,
    borderWidth: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  actionIcon: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  actionCopy: {
    flex: 1,
    gap: 2,
  },
  actionLabel: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
  actionHint: {
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
  },
  configurationNote: {
    alignSelf: 'stretch',
    fontFamily: 'Inter_400Regular',
    fontSize: 11,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 10,
  },
  footer: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 18,
  },
  closeButton: {
    minHeight: 48,
    borderRadius: 24,
    alignSelf: 'stretch',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  closeLabel: {
    fontFamily: 'Inter_700Bold',
    fontSize: 14,
  },
});
