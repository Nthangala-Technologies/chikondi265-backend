import Feather from '@expo/vector-icons/Feather';
import { useListPendingChatMedia } from '@workspace/api-client-react';
import React from 'react';
import { router } from 'expo-router';
import { Alert, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Header, Shell } from '@/components/ui';
import { getSupportContact } from '@/constants/config';
import { useColors } from '@/hooks/useColors';

export default function SafetyScreen() {
  const colors = useColors();
  const pendingAttachments = useListPendingChatMedia(
    { limit: 50, offset: 0 },
    { query: { retry: false } },
  );
  const contact = getSupportContact(
    'Hello, I would like to report a safety concern about Chikondi265.',
  );
  const items = [
    ['shield', 'Adults only', 'Chikondi265 is for people aged 18 and over.'],
    ['alert-triangle', 'No child exploitation', 'Zero tolerance for sexual content involving minors, grooming, trafficking, or any exploitation of children. Do not download or forward suspected abuse material.'],
    ['eye-off', 'Review and action', 'Authorized safety moderators can review pending chat attachments. Violating content may be removed and accounts may be restricted.'],
    ['map-pin', 'Meet thoughtfully', 'Choose a public place and let someone you trust know your plans.'],
  ] as const;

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
      Alert.alert(
        'Could not open support',
        'Try again or contact support from another device.',
      );
    }
  }

  return (
    <Shell>
      <Header title="Safety centre" back />
      <Text style={[styles.title, { color: colors.foreground }]}>
        Your comfort comes first.
      </Text>
      <Text style={[styles.copy, { color: colors.mutedForeground }]}>
        Clear standards help keep Chikondi265 safer for adults across Malawi.
      </Text>
      <Text style={[styles.sectionTitle, { color: colors.foreground }]}>
        Child safety standards
      </Text>
      {items.map(([icon, title, body]) => (
        <View
          key={title}
          style={[
            styles.row,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <View style={[styles.icon, { backgroundColor: colors.secondary }]}>
            <Feather name={icon} size={18} color={colors.secondaryForeground} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.itemTitle, { color: colors.foreground }]}>
              {title}
            </Text>
            <Text style={[styles.itemCopy, { color: colors.mutedForeground }]}>
              {body}
            </Text>
          </View>
        </View>
      ))}
      {pendingAttachments.isSuccess ? (
        <Pressable
          accessibilityRole="button"
          testID="moderator-queue-link"
          onPress={() => router.push('/moderation/attachments')}
          style={[
            styles.contactCard,
            { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder },
          ]}
        >
          <View style={[styles.icon, { backgroundColor: colors.primaryContainer }]}>
            <Feather name="clipboard" size={18} color={colors.onPrimaryContainer} />
          </View>
          <View style={styles.contactCopy}>
            <Text style={[styles.itemTitle, { color: colors.foreground }]}>
              Attachment review
            </Text>
            <Text style={[styles.itemCopy, { color: colors.mutedForeground }]}>
              {pendingAttachments.data.items.length} pending
            </Text>
          </View>
          <Feather name="chevron-right" size={20} color={colors.primary} />
        </Pressable>
      ) : null}
      <View
        style={[
          styles.contactCard,
          { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder },
        ]}
      >
        <View style={[styles.icon, { backgroundColor: colors.primaryContainer }]}>
          <Feather name="flag" size={18} color={colors.onPrimaryContainer} />
        </View>
        <View style={styles.contactCopy}>
          <Text style={[styles.itemTitle, { color: colors.foreground }]}>
            Report a concern
          </Text>
          <Text style={[styles.itemCopy, { color: colors.mutedForeground }]}>
            {contact
              ? `Contact safety support via ${contact.channel}.`
              : 'Support contact is not configured for this app build.'}
          </Text>
          {contact ? (
            <Text style={[styles.contactLabel, { color: colors.primary }]}>
              {contact.label}
            </Text>
          ) : null}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Contact safety support"
          testID="safety-contact-support"
          onPress={() => void contactSupport()}
          style={styles.contactButton}
        >
          <Feather name="arrow-up-right" size={20} color={colors.primary} />
        </Pressable>
      </View>
      <Text style={[styles.footer, { color: colors.mutedForeground }]}>
        To report a specific member through the in-app report form, open their
        profile or chat and choose Report.
      </Text>
    </Shell>
  );
}
const styles = StyleSheet.create({
  title: { fontFamily: 'Inter_700Bold', fontSize: 28, letterSpacing: -1, marginTop: 15 },
  copy: { fontSize: 14, lineHeight: 21, marginTop: 8, marginBottom: 22 },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 16, marginBottom: 12 },
  row: { flexDirection: 'row', gap: 12, padding: 15, borderWidth: 1, borderRadius: 18, marginBottom: 10 },
  icon: { width: 38, height: 38, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  itemTitle: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  itemCopy: { fontSize: 12, lineHeight: 18, marginTop: 4 },
  contactCard: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 15, borderWidth: 1, borderRadius: 20, marginTop: 10 },
  contactCopy: { flex: 1 },
  contactLabel: { fontSize: 12, fontFamily: 'Inter_600SemiBold', marginTop: 5 },
  contactButton: { width: 42, height: 42, alignItems: 'center', justifyContent: 'center' },
  footer: { fontSize: 12, lineHeight: 18, marginTop: 14, marginBottom: 24 },
});