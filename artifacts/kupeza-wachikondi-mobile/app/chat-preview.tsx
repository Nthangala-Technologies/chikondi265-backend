import Feather from '@expo/vector-icons/Feather';
import React, { useState } from 'react';
import {
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { KeyboardAvoidingView as ChatKeyboardAvoidingView } from 'react-native-keyboard-controller';
import { Header, Shell } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type PreviewMessage = {
  id: string;
  sender: 'a-kondwani' | 'auspicious';
  body: string;
  time: string;
};

const initialMessages: PreviewMessage[] = [
  {
    id: 'preview-5',
    sender: 'auspicious',
    body: 'I like places with live music. We should compare recommendations sometime.',
    time: '9:18 AM',
  },
  {
    id: 'preview-4',
    sender: 'a-kondwani',
    body: 'That sounds like a good weekend. Any favourite spots in town?',
    time: '9:17 AM',
  },
  {
    id: 'preview-3',
    sender: 'auspicious',
    body: 'Usually a good meal, music, and catching up with family.',
    time: '9:16 AM',
  },
  {
    id: 'preview-2',
    sender: 'a-kondwani',
    body: 'Hi Auspicious, glad we matched. What do you like doing on a quiet weekend?',
    time: '9:14 AM',
  },
  {
    id: 'preview-1',
    sender: 'auspicious',
    body: 'Hi A-Kondwani! It’s nice to meet you.',
    time: '9:13 AM',
  },
];

export default function ChatPreviewScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const [messages, setMessages] = useState(initialMessages);
  const [draft, setDraft] = useState('');

  if (!__DEV__) {
    return null;
  }

  const sendPreviewMessage = () => {
    const body = draft.trim();
    if (!body) return;
    setMessages((current) => [
      {
        id: `preview-${Date.now()}`,
        sender: 'a-kondwani',
        body,
        time: new Date().toLocaleTimeString([], {
          hour: 'numeric',
          minute: '2-digit',
        }),
      },
      ...current,
    ]);
    setDraft('');
  };

  return (
    <Shell scroll={false} contentBottomPadding={0}>
      <Header
        back
        right={
          <View style={styles.headerAction}>
            <Feather name="more-horizontal" size={20} color={colors.foreground} />
          </View>
        }
      />
      <View style={styles.identity}>
        <View style={[styles.avatar, { backgroundColor: colors.secondary }]}>
          <Text style={[styles.avatarText, { color: colors.secondaryForeground }]}>
            A
          </Text>
        </View>
        <View style={styles.identityCopy}>
          <Text style={[styles.name, { color: colors.foreground }]}>Auspicious</Text>
          <Text style={[styles.pair, { color: colors.mutedForeground }]}>
            Chat with A-Kondwani
          </Text>
        </View>
      </View>

      <View style={[styles.previewNotice, { backgroundColor: colors.secondary }]}>
        <Feather name="eye" size={14} color={colors.secondaryForeground} />
        <Text style={[styles.previewNoticeText, { color: colors.secondaryForeground }]}>
          Local preview · messages are not sent
        </Text>
      </View>

      <ChatKeyboardAvoidingView
        style={styles.chat}
        behavior="padding"
        keyboardVerticalOffset={0}
      >
        <FlatList
          style={styles.messageList}
          data={messages}
          inverted
          keyExtractor={(item) => item.id}
          contentContainerStyle={styles.messageContent}
          keyboardDismissMode="interactive"
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => {
            const mine = item.sender === 'a-kondwani';
            return (
              <View
                style={[
                  styles.messageRow,
                  { alignItems: mine ? 'flex-end' : 'flex-start' },
                ]}
              >
                <View
                  style={[
                    styles.bubble,
                    mine
                      ? [
                          styles.outgoing,
                          { backgroundColor: colors.primary },
                        ]
                      : [
                          styles.incoming,
                          { backgroundColor: colors.surfaceVariant },
                        ],
                  ]}
                >
                  <Text
                    style={[
                      styles.messageText,
                      {
                        color: mine
                          ? colors.primaryForeground
                          : colors.onSurface,
                      },
                    ]}
                  >
                    {item.body}
                  </Text>
                  <Text
                    style={[
                      styles.time,
                      {
                        color: mine
                          ? colors.primaryForeground
                          : colors.onSurfaceVariant,
                        opacity: mine ? 0.72 : 1,
                      },
                    ]}
                  >
                    {item.time}
                  </Text>
                </View>
              </View>
            );
          }}
          ListHeaderComponent={<View style={{ height: 16 }} />}
        />

        <View
          style={[
            styles.composer,
            {
              paddingBottom: Math.max(insets.bottom, 8),
              backgroundColor: colors.surfaceContainerHigh,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          <TextInput
            value={draft}
            onChangeText={setDraft}
            multiline
            placeholder="Write a preview message…"
            placeholderTextColor={colors.mutedForeground}
            style={[styles.field, { color: colors.foreground }]}
            onSubmitEditing={sendPreviewMessage}
            returnKeyType="send"
            accessibilityLabel="Preview message"
            testID="input-chat-preview"
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Add local preview message"
            disabled={!draft.trim()}
            onPress={sendPreviewMessage}
            style={[
              styles.send,
              {
                backgroundColor: colors.primary,
                opacity: draft.trim() ? 1 : 0.55,
              },
            ]}
            testID="button-send-preview-message"
          >
            <Feather name="send" size={19} color={colors.primaryForeground} />
          </Pressable>
        </View>
      </ChatKeyboardAvoidingView>
    </Shell>
  );
}

const styles = StyleSheet.create({
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  avatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
  },
  identityCopy: {
    flex: 1,
    gap: 3,
  },
  headerAction: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: {
    fontFamily: 'Inter_700Bold',
    fontSize: 17,
  },
  pair: {
    fontSize: 12,
  },
  previewNotice: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'center',
    gap: 7,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 14,
    marginBottom: 6,
  },
  previewNoticeText: {
    fontSize: 11,
    fontFamily: 'Inter_500Medium',
  },
  chat: {
    flex: 1,
  },
  messageList: {
    flex: 1,
  },
  messageContent: {
    paddingTop: 8,
    paddingBottom: 8,
  },
  messageRow: {
    flexDirection: 'row',
    marginBottom: 12,
  },
  bubble: {
    maxWidth: '78%',
    flexShrink: 1,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 16,
  },
  incoming: {
    borderBottomLeftRadius: 4,
  },
  outgoing: {
    borderBottomRightRadius: 4,
  },
  messageText: {
    fontSize: 14,
    lineHeight: 20,
  },
  time: {
    fontSize: 11,
    marginTop: 4,
    textAlign: 'right',
  },
  composer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
    paddingHorizontal: 12,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  field: {
    flex: 1,
    minHeight: 40,
    maxHeight: 84,
    fontSize: 14,
    lineHeight: 20,
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  send: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
});
