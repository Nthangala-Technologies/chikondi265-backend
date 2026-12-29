import Feather from '@expo/vector-icons/Feather';
import { BlurView } from 'expo-blur';
import React from 'react';
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Text,
  View,
  useColorScheme,
} from 'react-native';
import { router } from 'expo-router';
import { Header, Shell } from '@/components/ui';
import { getSupportContact } from '@/constants/config';
import { useColors } from '@/hooks/useColors';

const topics = [
  {
    icon: 'user',
    title: 'Profile and account',
    copy: 'Update your profile, change your password, or pause your profile in Settings.',
    action: 'Open profile settings',
    route: '/profile-edit',
  },
  {
    icon: 'heart',
    title: 'Likes and matches',
    copy: 'Likes and mutual matches are available from the app tabs.',
    action: 'View matches',
    route: '/(tabs)/matches',
  },
  {
    icon: 'message-circle',
    title: 'Messages and attachments',
    copy: 'Open a match conversation to send text, photos, and voice notes.',
    action: 'Open messages',
    route: '/(tabs)/messages',
  },
  {
    icon: 'credit-card',
    title: 'Subscriptions and payments',
    copy: 'View chat subscription options and your payment history.',
    action: 'View subscriptions',
    route: '/subscriptions',
  },
  {
    icon: 'shield',
    title: 'Safety and privacy',
    copy: 'Read the safety standards and contact support about a concern.',
    action: 'Open Safety Centre',
    route: '/safety',
  },
] as const;

export default function HelpScreen() {
  const colors = useColors();
  const scheme = useColorScheme();
  const contact = getSupportContact(
    'Hello, I need help with Chikondi265.',
  );

  async function contactSupport() {
    if (!contact) {
      Alert.alert(
        'Support contact unavailable',
        'Support contact details are not configured in this app build.',
      );
      return;
    }
    try {
      await Linking.openURL(contact.url);
    } catch {
      Alert.alert('Could not open support', 'Try again or contact support from another device.');
    }
  }

  return (
    <Shell>
      <Header title="Help centre" back />
      <Text style={[styles.heading, { color: colors.foreground }]}>
        Help, when you need it.
      </Text>
      <Text style={[styles.intro, { color: colors.mutedForeground }]}>
        Quick answers for the main parts of Chikondi265. This guide is stored in
        the app and does not require a help-service connection.
      </Text>
      {topics.map((topic) => (
        <View
          key={topic.title}
          style={[
            styles.glassCard,
            {
              backgroundColor: colors.glassSurface,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <BlurView
            intensity={34}
            tint={scheme === 'dark' ? 'dark' : 'light'}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
          <View style={styles.cardContent}>
            <View style={[styles.icon, { backgroundColor: colors.primaryContainer }]}>
              <Feather
                name={topic.icon}
                size={18}
                color={colors.onPrimaryContainer}
              />
            </View>
            <Text style={[styles.topicTitle, { color: colors.foreground }]}>
              {topic.title}
            </Text>
            <Text style={[styles.topicCopy, { color: colors.mutedForeground }]}>
              {topic.copy}
            </Text>
            <Pressable
              accessibilityRole="button"
              testID={`help-${topic.title.toLowerCase().replaceAll(' ', '-')}`}
              onPress={() => router.push(topic.route)}
              style={({ pressed }) => [
                styles.cardAction,
                { opacity: pressed ? 0.72 : 1 },
              ]}
            >
              <Text style={[styles.actionText, { color: colors.primary }]}>
                {topic.action}
              </Text>
              <Feather name="arrow-right" size={16} color={colors.primary} />
            </Pressable>
          </View>
        </View>
      ))}
      <View
        style={[
          styles.supportCard,
          { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder },
        ]}
      >
        <Feather name="headphones" size={19} color={colors.primary} />
        <View style={styles.supportCopy}>
          <Text style={[styles.topicTitle, { color: colors.foreground }]}>
            Need more help?
          </Text>
          <Text style={[styles.topicCopy, { color: colors.mutedForeground }]}>
            {contact
              ? `Contact support via ${contact.channel} · ${contact.label}`
              : 'Support contact is not configured for this app build.'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Contact support"
          testID="help-contact-support"
          onPress={() => void contactSupport()}
          style={styles.supportButton}
        >
          <Feather name="arrow-up-right" size={20} color={colors.primary} />
        </Pressable>
      </View>
    </Shell>
  );
}

const styles = StyleSheet.create({
  heading: { fontFamily: 'Inter_700Bold', fontSize: 27, letterSpacing: -0.8, marginTop: 14 },
  intro: { fontSize: 14, lineHeight: 21, marginTop: 7, marginBottom: 16 },
  glassCard: { overflow: 'hidden', borderWidth: 1, borderRadius: 22, marginBottom: 10 },
  cardContent: { padding: 16 },
  icon: { width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  topicTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  topicCopy: { fontSize: 12, lineHeight: 18, marginTop: 5 },
  cardAction: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingTop: 13 },
  actionText: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  supportCard: { flexDirection: 'row', alignItems: 'center', gap: 11, borderWidth: 1, borderRadius: 20, padding: 15, marginTop: 4, marginBottom: 24 },
  supportCopy: { flex: 1 },
  supportButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
});
