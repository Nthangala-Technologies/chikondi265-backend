import Feather from '@expo/vector-icons/Feather';
import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import {
  createConnectionMessage,
  getGetConnectionQueryKey,
  getConnectionMessagesAfterCursor,
  getGetConnectionMessagesQueryKey,
  getGetCurrentUserUnreadCountsQueryKey,
  useClearConnectionMessages,
  useCreateBlock,
  useDeleteConnectionMessage,
  useEditConnectionMessage,
  useGetConnection,
  useGetConnectionMessages,
  type ChatMedia,
  type ConnectionMessage,
  type ConnectionMessagePage,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Animated, FlatList, Image, Keyboard, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View, useWindowDimensions, type ImageSourcePropType, type TextInputInstance } from 'react-native';
import { KeyboardAvoidingView } from 'react-native-keyboard-controller';
import { router, useLocalSearchParams } from 'expo-router';
import { useApp, getProfile, ChatMessage } from '@/components/AppProvider';
import { getStoredSessionToken, useAuth } from '@/components/AuthProvider';
import { friendlyApiError, useErrorModal } from '@/components/ErrorModal';
import { Button, imageFor, PressScale, Shell } from '@/components/ui';
import { ChatSnackbarHost, useChatSnackbar } from '@/components/ChatSnackbarProvider';
import { ChatAttachmentComposer } from '@/components/ChatAttachmentComposer';
import { ChatActionSheet, type ChatSheetAction } from '@/components/ChatActionSheet';
import { ChatAttachmentViewer } from '@/components/ChatAttachmentViewer';
import { OnlineIndicator } from '@/components/OnlineIndicator';
import { API_BASE_URL, USE_LIVE_API } from '@/constants/config';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { chatAccessFor } from '@/utils/chat-access';
import {
  clearPendingChatAttachment,
  updatePendingChatAttachment,
  type ChatAttachmentUploadUpdate,
  type PendingChatAttachment,
} from '@/utils/chat-attachment-state';

const MIN_COMPOSER_INPUT_HEIGHT = 44;
const MAX_COMPOSER_INPUT_HEIGHT = 84;

type ChatListItem =
  | { kind: 'message'; message: ConnectionMessage }
  | { kind: 'pending-attachment'; attachment: PendingChatAttachment };

export default function ChatScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { matchId } = useLocalSearchParams<{ matchId: string }>();
  const { matches, chats, sendMessage } = useApp();
  const { account } = useAuth();
  const { showError } = useErrorModal();
  const queryClient = useQueryClient();
  const clearMessagesMutation = useClearConnectionMessages();
  const deleteMessageMutation = useDeleteConnectionMessage();
  const editMessageMutation = useEditConnectionMessage();
  const blockMutation = useCreateBlock();
  const connectionQuery = useGetConnection(matchId ?? '', {
    query: { enabled: USE_LIVE_API && Boolean(matchId) },
  });
  const chatAccess = connectionQuery.data ? chatAccessFor(connectionQuery.data) : 'unavailable';
  const chatEnabled = USE_LIVE_API && Boolean(matchId) && chatAccess === 'available';
  const entitlementEnd = connectionQuery.data?.chatAccessExpiresAt;
  const [socketFallbackActive, setSocketFallbackActive] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const [composerInputHeight, setComposerInputHeight] = useState(
    MIN_COMPOSER_INPUT_HEIGHT,
  );
  const [sending, setSending] = useState(false);
  const [pendingAttachment, setPendingAttachment] =
    useState<PendingChatAttachment | null>(null);
  const [failedMessageId, setFailedMessageId] = useState<string | null>(null);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [editingMessage, setEditingMessage] = useState<ConnectionMessage | null>(null);
  const [messageActionsMessage, setMessageActionsMessage] = useState<ConnectionMessage | null>(null);
  const [viewingMedia, setViewingMedia] = useState<ChatMedia | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [failedEditDraft, setFailedEditDraft] = useState<{ messageId: string; body: string } | null>(null);
  const [editFocused, setEditFocused] = useState(false);
  const [editedMessageIds, setEditedMessageIds] = useState<Set<string>>(() => new Set());
  const [chatActionsVisible, setChatActionsVisible] = useState(false);
  const messagesQuery = useGetConnectionMessages(matchId ?? '', {
    query: {
      enabled: chatEnabled,
      refetchInterval: chatEnabled && socketFallbackActive ? 5_000 : false,
    },
  });
  const chatListItems = useMemo<ChatListItem[]>(() => {
    const messages = messagesQuery.data?.items ?? [];
    const items: ChatListItem[] = messages.map((message) => ({
      kind: 'message',
      message,
    }));
    if (
      pendingAttachment &&
      !messages.some(
        (message) =>
          message.clientMessageId === pendingAttachment.clientMessageId,
      )
    ) {
      items.push({ kind: 'pending-attachment', attachment: pendingAttachment });
    }
    return items.sort((left, right) => {
      const leftCreatedAt =
        left.kind === 'message'
          ? left.message.createdAt
          : left.attachment.createdAt;
      const rightCreatedAt =
        right.kind === 'message'
          ? right.message.createdAt
          : right.attachment.createdAt;
      return Date.parse(rightCreatedAt) - Date.parse(leftCreatedAt);
    });
  }, [messagesQuery.data?.items, pendingAttachment]);
  const [text, setText] = useState('');
  const match = matches.find((item) => item.id === matchId);
  const profile = match ? getProfile(match.profileId) : undefined;
  const messages = match ? chats[match.id] ?? [] : [];
  const editInput = useRef<TextInputInstance>(null);
  const input = useRef<TextInputInstance>(null);
  const { width: screenWidth } = useWindowDimensions();
  const wideEditDialog = screenWidth >= 600;
  const conversationId = matchId ?? '';
  const goBackFromChat = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/messages');
  };

  useEffect(() => {
    if (!chatEnabled || !matchId || !entitlementEnd) return;
    const remaining = Date.parse(entitlementEnd) - Date.now();
    const timer = setTimeout(() => {
      void queryClient.invalidateQueries({ queryKey: getGetConnectionQueryKey(matchId) });
    }, Math.min(Math.max(0, remaining + 50), 2 ** 31 - 1));
    return () => clearTimeout(timer);
  }, [chatEnabled, entitlementEnd, matchId, queryClient]);

  useEffect(() => {
    if (!chatEnabled || !messagesQuery.dataUpdatedAt) return;
    void queryClient.invalidateQueries({
      queryKey: getGetCurrentUserUnreadCountsQueryKey(),
    });
  }, [chatEnabled, messagesQuery.dataUpdatedAt, queryClient]);

  const updateComposerInputHeight = (contentHeight: number) => {
    const measuredTextHeight = Math.max(0, contentHeight - 16);
    const lineCount = Math.max(1, Math.ceil(measuredTextHeight / 20));
    setComposerInputHeight(
      Math.min(
        MAX_COMPOSER_INPUT_HEIGHT,
        MIN_COMPOSER_INPUT_HEIGHT + (lineCount - 1) * 20,
      ),
    );
  };

  const showChatSnackbar = useChatSnackbar();

  const removeMessageFromCache = useCallback(
    (messageId: string) => {
      queryClient.setQueryData<ConnectionMessagePage>(
        getGetConnectionMessagesQueryKey(conversationId),
        (current) =>
          current
            ? { ...current, items: current.items.filter((item) => item.id !== messageId) }
            : current,
      );
    },
    [conversationId, queryClient],
  );

  const clearMessagesFromCache = useCallback(() => {
    queryClient.setQueryData<ConnectionMessagePage>(
      getGetConnectionMessagesQueryKey(conversationId),
      { items: [], nextCursor: null },
    );
  }, [conversationId, queryClient]);

  const refreshChatData = useCallback(() => {
    void queryClient.invalidateQueries({ refetchType: 'active' });
  }, [queryClient]);

  const appendMessage = useCallback(
    (message: ConnectionMessage) => {
      setPendingAttachment((current) =>
        clearPendingChatAttachment(current, message.clientMessageId),
      );
      queryClient.setQueryData<ConnectionMessagePage>(
        getGetConnectionMessagesQueryKey(conversationId),
        (current) => {
          const items = current?.items ?? [];
          const existingIndex = items.findIndex(
            (item) =>
              item.id === message.id ||
              item.clientMessageId === message.clientMessageId,
          );
          const nextItems =
            existingIndex >= 0
              ? items.map((item, index) =>
                  index === existingIndex ? message : item,
                )
              : [...items, message];
          return {
            nextCursor: current?.nextCursor ?? null,
            items: nextItems
              .sort(
                (left, right) =>
                  new Date(right.createdAt).getTime() -
                  new Date(left.createdAt).getTime(),
              )
              .slice(0, 30),
          };
        },
      );
    },
    [conversationId, queryClient],
  );

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  useEffect(() => {
    if (!editingMessage) return;
    const timer = setTimeout(() => editInput.current?.focus(), Platform.OS === 'web' ? 0 : 120);
    return () => clearTimeout(timer);
  }, [editingMessage?.id]);

  const performDelete = useCallback(
    async (message: ConnectionMessage, scope: 'me' | 'everyone') => {
      if (Date.now() - new Date(message.createdAt).getTime() > 2 * 60 * 60 * 1000) {
        showChatSnackbar('Messages older than 2 hours cannot be deleted.');
        return;
      }
      try {
        await deleteMessageMutation.mutateAsync({
          messageId: message.id,
          data: { scope },
        });
        removeMessageFromCache(message.id);
        refreshChatData();
      } catch (error) {
        showChatSnackbar(
          friendlyApiError(error, 'We couldn’t delete this message. Check your connection and try again.'),
        );
      }
    },
    [deleteMessageMutation, refreshChatData, removeMessageFromCache, showChatSnackbar],
  );

  const showMessageActions = useCallback(
    (message: ConnectionMessage) => {
      if (Date.now() - new Date(message.createdAt).getTime() > 2 * 60 * 60 * 1000) {
        showChatSnackbar('Messages older than 2 hours cannot be deleted.');
        return;
      }
      setMessageActionsMessage(message);
    },
    [showChatSnackbar],
  );

  const performClear = useCallback(
    async (scope: 'me' | 'everyone') => {
      if (!conversationId) return;
      try {
        await clearMessagesMutation.mutateAsync({
          id: conversationId,
          data: { scope },
        });
        clearMessagesFromCache();
        refreshChatData();
      } catch (error) {
        showError(
          friendlyApiError(error, 'We couldn’t clear this chat. Check your connection and try again.'),
          'Chat not cleared',
        );
      }
    },
    [clearMessagesMutation, clearMessagesFromCache, conversationId, refreshChatData, showError],
  );

  const confirmClearChat = useCallback(() => {
    Alert.alert(
      'Clear chat?',
      'Choose whether to remove this chat from your history or for both participants.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Clear for me',
          style: 'destructive',
          onPress: () => void performClear('me'),
        },
        {
          text: 'Clear for everyone',
          style: 'destructive',
          onPress: () => void performClear('everyone'),
        },
      ],
    );
  }, [performClear]);

  const blockOtherUser = useCallback(() => {
    setChatActionsVisible(false);
    const otherUserId = connectionQuery.data?.otherProfile?.userId;
    if (!otherUserId) return;
    Alert.alert(
      'Block this person?',
      'You will no longer see each other in discovery or be able to use this chat.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Block user',
          style: 'destructive',
          onPress: () => {
            void blockMutation
              .mutateAsync({ data: { blockedUserId: otherUserId } })
              .then(() => {
                refreshChatData();
                router.back();
              })
              .catch((error) =>
                showError(
                  friendlyApiError(error, 'We couldn’t block this person. Please try again.'),
                  'Could not block user',
                ),
              );
          },
        },
      ],
    );
  }, [blockMutation, connectionQuery.data?.otherProfile?.userId, refreshChatData, showError]);

  const showChatActions = useCallback(() => {
    setChatActionsVisible(true);
  }, []);

  const finishFailedMessageAnimation = useCallback((messageId: string) => {
    queryClient.setQueryData<ConnectionMessagePage>(
      getGetConnectionMessagesQueryKey(conversationId),
      (current) =>
        current
          ? { ...current, items: current.items.filter((item) => item.id !== messageId) }
          : current,
    );
    setFailedMessageId(null);
    void queryClient.invalidateQueries({
      queryKey: getGetConnectionMessagesQueryKey(conversationId),
    });
  }, [conversationId, queryClient]);

  const saveEditedMessage = useCallback(async () => {
    if (
      !editingMessage ||
      !editDraft.trim() ||
      editDraft.trim() === editingMessage.body ||
      editMessageMutation.isPending
    ) return;
    try {
      const updated = await editMessageMutation.mutateAsync({
        messageId: editingMessage.id,
        data: { body: editDraft.trim() },
      });
      appendMessage(updated);
      setEditedMessageIds((current) => new Set(current).add(updated.id));
      setFailedEditDraft(null);
      setEditingMessage(null);
      setEditDraft('');
      refreshChatData();
    } catch (error) {
      setFailedEditDraft({ messageId: editingMessage.id, body: editDraft });
      setEditingMessage(null);
      setEditFocused(false);
      showChatSnackbar(
        friendlyApiError(error, 'We couldn’t update this message. Check your connection and try again.'),
      );
    }
  }, [appendMessage, editDraft, editMessageMutation, editingMessage, refreshChatData, showChatSnackbar]);

  useEffect(() => {
    if (!chatEnabled || !conversationId || !API_BASE_URL) {
      setSocketFallbackActive(false);
      return;
    }

    let active = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    let fallbackTimer: ReturnType<typeof setTimeout> | undefined;
    let socket: WebSocket | undefined;
    let retryDelay = 1_000;
    const startPollingFallback = () => {
      if (fallbackTimer) clearTimeout(fallbackTimer);
      fallbackTimer = setTimeout(() => {
        if (active) setSocketFallbackActive(true);
      }, 5_000);
    };

    const connect = async () => {
      startPollingFallback();
      try {
        const token = await getStoredSessionToken();
        if (!active || !token) return;

        const endpoint = new URL('/ws', API_BASE_URL);
        endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
        socket = new WebSocket(endpoint.toString());

        socket.onopen = () => {
          socket?.send(
            JSON.stringify({
              type: 'auth',
              token,
              connectionId: conversationId,
            }),
          );
        };
        socket.onmessage = (event) => {
          try {
            const frame = JSON.parse(String(event.data)) as {
              type?: string;
              message?: ConnectionMessage;
              messageId?: string;
              scope?: 'me' | 'everyone';
              userId?: string;
            };
            if (frame.type === 'ready') {
              retryDelay = 1_000;
              if (fallbackTimer) clearTimeout(fallbackTimer);
              fallbackTimer = undefined;
              setSocketFallbackActive(false);
            } else if (frame.type === 'message' && frame.message) {
              appendMessage(frame.message);
            } else if (
              frame.type === 'message-deleted' &&
              frame.messageId &&
              (frame.scope === 'everyone' || frame.userId === account?.userId)
            ) {
              removeMessageFromCache(frame.messageId);
            } else if (
              frame.type === 'chat-cleared' &&
              (frame.scope === 'everyone' || frame.userId === account?.userId)
            ) {
              clearMessagesFromCache();
            }
          } catch {
            // Ignore malformed frames; the timed polling fallback remains available.
          }
        };
        socket.onerror = startPollingFallback;
        socket.onclose = (event) => {
          if (!active) return;
          if (event.code === 4403) {
            refreshChatData();
            return;
          }
          startPollingFallback();
          if (active) {
            reconnectTimer = setTimeout(() => {
              retryDelay = Math.min(retryDelay * 2, 30_000);
              void connect();
            }, retryDelay);
          }
        };
      } catch {
        startPollingFallback();
      }
    };

    setSocketFallbackActive(false);
    void connect();
    return () => {
      active = false;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      if (fallbackTimer) clearTimeout(fallbackTimer);
      socket?.close();
    };
  }, [
    account?.userId,
    appendMessage,
    chatEnabled,
    clearMessagesFromCache,
    conversationId,
    refreshChatData,
    removeMessageFromCache,
  ]);

  const sendLiveMessage = async () => {
    const body = text.trim();
    if (!body || sending || !conversationId) return;

    const clientMessageId = createClientMessageId();
    const optimisticMessage: ConnectionMessage = {
      id: `optimistic-${clientMessageId}`,
      connectionId: conversationId,
      senderUserId: account?.userId ?? '',
      clientMessageId,
      body,
      createdAt: new Date().toISOString(),
      readAt: null,
    };
    appendMessage(optimisticMessage);
    setText('');
    setComposerInputHeight(MIN_COMPOSER_INPUT_HEIGHT);
    Keyboard.dismiss();
    setSending(true);
    try {
      const result = await createConnectionMessage(conversationId, {
        body,
        clientMessageId,
      });
      appendMessage(result);
    } catch (error) {
      setFailedMessageId(optimisticMessage.id);
      showError(
        friendlyApiError(
          error,
          'We couldn’t send your message. Please check your connection and try again.',
        ),
        'Message not sent',
      );
    } finally {
      setSending(false);
    }
  };

  const loadOlderMessages = async () => {
    const cursor = messagesQuery.data?.nextCursor;
    if (!cursor || loadingOlder || !conversationId) return;
    setLoadingOlder(true);
    try {
      const older = await getConnectionMessagesAfterCursor(conversationId, cursor);
      queryClient.setQueryData<ConnectionMessagePage>(
        getGetConnectionMessagesQueryKey(conversationId),
        (current) => {
          if (!current) return older;
          const byId = new Map(
            [...current.items, ...older.items].map((message) => [
              message.id,
              message,
            ]),
          );
          return {
            items: [...byId.values()].sort(
              (left, right) =>
                new Date(right.createdAt).getTime() -
                new Date(left.createdAt).getTime(),
            ),
            nextCursor: older.nextCursor,
          };
        },
      );
    } catch (error) {
      showError(
        friendlyApiError(
          error,
          'Earlier messages could not be loaded. Check your connection and try again.',
        ),
        'Messages unavailable',
      );
    } finally {
      setLoadingOlder(false);
    }
  };

  const chatOptionActions: ChatSheetAction[] = [
    {
      label: 'Block',
      icon: 'block',
      description: 'Stop this person from contacting you.',
      destructive: true,
      onPress: blockOtherUser,
    },
    {
      label: 'Report',
      icon: 'flag',
      description: 'Tell us about a safety concern.',
      onPress: () => {
        const otherProfile = connectionQuery.data?.otherProfile;
        if (!otherProfile) return;
        router.push({
          pathname: '/report',
          params: { userId: otherProfile.userId, connectionId: conversationId },
        });
      },
    },
    {
      label: 'Clear chat',
      icon: 'delete-outline',
      description: 'Remove messages from this conversation.',
      destructive: true,
      onPress: confirmClearChat,
    },
  ];
  const messageOptionActions: ChatSheetAction[] = messageActionsMessage
    ? [
        ...(messageActionsMessage.senderUserId === account?.userId && !messageActionsMessage.media
          ? [
              {
                label: 'Edit message',
                icon: 'edit' as const,
                description: 'Change the text you sent.',
                onPress: () => {
                  const body = failedEditDraft?.messageId === messageActionsMessage.id
                    ? failedEditDraft.body
                    : messageActionsMessage.body;
                  setEditingMessage(messageActionsMessage);
                  setEditDraft(body);
                  setFailedEditDraft(null);
                },
              },
            ]
          : []),
        {
          label: 'Delete for me',
          icon: 'delete-outline',
          description: 'Remove this message from your chat.',
          destructive: true,
          onPress: () => void performDelete(messageActionsMessage, 'me'),
        },
        ...(messageActionsMessage.senderUserId === account?.userId
          ? [
              {
                label: 'Delete for everyone',
                icon: 'delete-forever' as const,
                description: 'Remove this message for both people.',
                destructive: true,
                onPress: () => void performDelete(messageActionsMessage, 'everyone'),
              },
            ]
          : []),
      ]
    : [];

  if (USE_LIVE_API) {
    if (connectionQuery.isPending) {
      return (
        <Shell>
          <ChatHeader
            title="Conversation"
            onBack={goBackFromChat}
            topInset={Platform.OS === 'web' ? 67 : 0}
          />
          <View style={{ minHeight: 260, alignItems: 'center', justifyContent: 'center' }}>
            <ActivityIndicator color={colors.primary} />
          </View>
        </Shell>
      );
    }
    if (connectionQuery.isError || !connectionQuery.data) {
      return (
        <Shell>
          <ChatHeader
            title="Conversation"
            onBack={goBackFromChat}
            topInset={Platform.OS === 'web' ? 67 : 0}
          />
          <Text style={{ color: colors.mutedForeground, padding: 20, lineHeight: 21 }}>
            This conversation couldn’t be loaded. Check your connection and try again.
          </Text>
        </Shell>
      );
    }

    const connection = connectionQuery.data;
    const otherProfile = connection.otherProfile;
    const title = otherProfile?.displayName ?? 'Conversation';
    if (!chatEnabled) {
      return (
        <Shell>
          <ChatHeader
            title={title}
            photo={otherProfile?.photoUrl ? imageFor(otherProfile.photoUrl) : undefined}
            isOnline={otherProfile?.is_online === true}
            onBack={goBackFromChat}
            onProfilePress={otherProfile
              ? () => router.push({ pathname: '/discover/[id]', params: { id: otherProfile.userId } })
              : undefined}
            topInset={Platform.OS === 'web' ? 67 : 0}
          />
          <View style={{ minHeight: 320, alignItems: 'center', justifyContent: 'center', padding: 26, gap: 12 }}>
            <Feather name="lock" size={24} color={colors.primary} />
            <Text style={{ color: colors.foreground, fontFamily: 'Inter_700Bold', fontSize: 20, textAlign: 'center' }}>
              {chatAccess === 'unavailable' ? 'Chat unavailable' : 'Subscription required'}
            </Text>
            <Text style={{ color: colors.mutedForeground, fontSize: 14, lineHeight: 21, textAlign: 'center' }}>
              {chatAccess === 'unavailable'
                ? 'You can’t message in this conversation.'
                : 'An active subscription lets you message your matches.'}
            </Text>
            {chatAccess === 'subscription_required' ? (
              <Button onPress={() => router.push('/subscriptions')}>View plans</Button>
            ) : null}
          </View>
        </Shell>
      );
    }

    const canSaveEdit = Boolean(
      editingMessage &&
      editDraft.trim() &&
      editDraft.trim() !== editingMessage.body,
    );
    const closeEditModal = () => {
      if (editMessageMutation.isPending) return;
      setEditingMessage(null);
      setEditDraft('');
      setEditFocused(false);
    };

    return (
        <Shell scroll={false} contentBottomPadding={0}>
        <ChatHeader
          title={title}
          photo={otherProfile?.photoUrl ? imageFor(otherProfile.photoUrl) : undefined}
          isOnline={otherProfile?.is_online === true}
          onBack={goBackFromChat}
          onProfilePress={otherProfile
            ? () => router.push({ pathname: '/discover/[id]', params: { id: otherProfile.userId } })
            : undefined}
          topInset={Platform.OS === 'web' ? 67 : 0}
          right={
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Chat options"
              onPress={showChatActions}
              style={styles.headerAction}
              hitSlop={10}
            >
              <Feather name="more-horizontal" size={20} color={colors.foreground} />
            </Pressable>
          }
        />
        <KeyboardAvoidingView
          style={styles.root}
          behavior="padding"
          keyboardVerticalOffset={0}
        >
          {messagesQuery.data?.nextCursor ? (
            <Pressable
              accessibilityRole="button"
              disabled={loadingOlder}
              onPress={() => void loadOlderMessages()}
              style={{ alignItems: 'center', paddingVertical: 10 }}
            >
              <Text style={{ color: colors.primary, fontSize: 13 }}>
                {loadingOlder ? 'Loading…' : 'Load earlier messages'}
              </Text>
            </Pressable>
          ) : null}
          <FlatList
            style={styles.messageList}
            data={chatListItems}
            inverted
            keyExtractor={(item) =>
              item.kind === 'message' ? item.message.id : item.attachment.id
            }
            contentContainerStyle={styles.list}
            keyboardDismissMode="interactive"
            keyboardShouldPersistTaps="handled"
            onTouchStart={() => Keyboard.dismiss()}
            ListEmptyComponent={
              <Text style={{ color: colors.mutedForeground, textAlign: 'center', padding: 24 }}>
                No messages yet. Start the conversation.
              </Text>
            }
            renderItem={({ item }) =>
              item.kind === 'pending-attachment' ? (
                <PendingAttachmentBubble attachment={item.attachment} />
              ) : (
                <AnimatedMessageBubble
                  message={item.message}
                  currentUserId={account?.userId ?? ''}
                  edited={editedMessageIds.has(item.message.id)}
                  status={
                    item.message.id === failedMessageId
                      ? 'failed'
                      : item.message.id.startsWith('optimistic-')
                        ? 'sending'
                        : 'idle'
                  }
                  onLongPress={() => showMessageActions(item.message)}
                  onOpenMedia={(media) => setViewingMedia(media)}
                  onExpiredMedia={() =>
                    showError(
                      'This attachment has expired and can no longer be opened.',
                      'Attachment expired',
                    )
                  }
                  onFailureAnimationComplete={finishFailedMessageAnimation}
                />
              )
            }
          />
          <ChatSnackbarHost />
          <ChatAttachmentComposer
            connectionId={connection.id}
            createMessageId={createClientMessageId}
            onSent={(message) => {
              appendMessage(message);
              refreshChatData();
            }}
            onUploadError={showChatSnackbar}
            onUploadStateChange={(update: ChatAttachmentUploadUpdate) => {
              setPendingAttachment((current) =>
                updatePendingChatAttachment(
                  current,
                  update,
                  account?.userId ?? '',
                ),
              );
            }}
            messageText={text}
            onMessageTextChange={setText}
            onSendMessage={() => void sendLiveMessage()}
            sending={sending}
            inputHeight={composerInputHeight}
            onInputContentSizeChange={updateComposerInputHeight}
          />
          {viewingMedia ? (
            <ChatAttachmentViewer key={viewingMedia.id} media={viewingMedia} onClose={() => setViewingMedia(null)} />
          ) : null}
        </KeyboardAvoidingView>
        <Modal
          transparent
          animationType="slide"
          statusBarTranslucent
          visible={Boolean(editingMessage)}
          onRequestClose={closeEditModal}
        >
          <View
            accessibilityViewIsModal
            style={[
              styles.modalBackdrop,
              {
                backgroundColor: colors.overlay,
                justifyContent: wideEditDialog ? 'center' : 'flex-end',
                padding: wideEditDialog ? 24 : 0,
              },
            ]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Dismiss edit message"
              onPress={closeEditModal}
              style={StyleSheet.absoluteFill}
            />
            <KeyboardAvoidingView
              behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
              keyboardVerticalOffset={0}
              style={[
                styles.editKeyboard,
                { justifyContent: wideEditDialog ? 'center' : 'flex-end' },
              ]}
            >
              <View
                style={[
                  styles.editModal,
                  {
                    backgroundColor: colors.surfaceContainerHigh,
                    maxWidth: wideEditDialog ? 560 : undefined,
                    borderBottomLeftRadius: wideEditDialog ? 28 : 0,
                    borderBottomRightRadius: wideEditDialog ? 28 : 0,
                    paddingBottom: wideEditDialog ? 20 : Math.max(insets.bottom, 16),
                  },
                ]}
              >
                <View style={styles.editHeader}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close without saving"
                    disabled={editMessageMutation.isPending}
                    onPress={closeEditModal}
                    android_ripple={{ color: colors.ripple, borderless: true }}
                    style={styles.editCloseButton}
                  >
                    <MaterialIcons name="close" size={24} color={colors.onSurfaceVariant} />
                  </Pressable>
                  <Text style={[styles.editTitle, { color: colors.onSurface }]}>
                    Edit message
                  </Text>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Save edited message"
                    disabled={!canSaveEdit || editMessageMutation.isPending}
                    onPress={() => void saveEditedMessage()}
                    android_ripple={{ color: colors.ripple, borderless: true }}
                    style={[
                      styles.editHeaderSave,
                      { opacity: !canSaveEdit || editMessageMutation.isPending ? 0.45 : 1 },
                    ]}
                    testID="edit-message-header-save"
                  >
                    {editMessageMutation.isPending ? (
                      <ActivityIndicator size="small" color={colors.primary} />
                    ) : (
                      <Text style={[styles.editHeaderSaveText, { color: colors.primary }]}>
                        Save
                      </Text>
                    )}
                  </Pressable>
                </View>
                <ScrollView
                  keyboardShouldPersistTaps="handled"
                  style={styles.editBody}
                  contentContainerStyle={styles.editBodyContent}
                >
                  <View
                    style={[
                      styles.editInputContainer,
                      {
                        backgroundColor: colors.surfaceContainerHighest,
                        borderColor: editFocused ? colors.primary : colors.border,
                      },
                    ]}
                  >
                    <TextInput
                      ref={editInput}
                      value={editDraft}
                      onChangeText={(value) => {
                        setEditDraft(value);
                      }}
                      multiline
                      scrollEnabled
                      maxLength={2000}
                      autoFocus
                      placeholder="Write your message"
                      placeholderTextColor={colors.onSurfaceVariant}
                      selectionColor={colors.primary}
                      onFocus={() => setEditFocused(true)}
                      onBlur={() => setEditFocused(false)}
                      style={[styles.editInput, { color: colors.onSurface }]}
                      accessibilityLabel="Message text"
                      testID="edit-message-input"
                    />
                  </View>
                  {2000 - editDraft.length <= 20 ? (
                    <Text style={[styles.characterCount, { color: colors.onSurfaceVariant }]}>
                      {2000 - editDraft.length} characters left
                    </Text>
                  ) : null}
                </ScrollView>
                <View
                  style={[
                    styles.editActions,
                    { flexDirection: wideEditDialog ? 'row' : 'column-reverse' },
                  ]}
                >
                  <Pressable
                    accessibilityRole="button"
                    disabled={editMessageMutation.isPending}
                    onPress={closeEditModal}
                    android_ripple={{ color: colors.ripple }}
                    style={[
                      styles.editCancelButton,
                      { width: wideEditDialog ? undefined : '100%' },
                    ]}
                  >
                    <Text style={[styles.editCancelText, { color: colors.onSurfaceVariant }]}>
                      Cancel
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Save edited message"
                    accessibilityState={{
                      disabled: !canSaveEdit || editMessageMutation.isPending,
                    }}
                    disabled={!canSaveEdit || editMessageMutation.isPending}
                    onPress={() => void saveEditedMessage()}
                    style={[
                      styles.editSaveButton,
                      {
                        width: wideEditDialog ? undefined : '100%',
                        backgroundColor: colors.primary,
                        opacity: !canSaveEdit || editMessageMutation.isPending ? 0.48 : 1,
                      },
                    ]}
                    testID="edit-message-save"
                  >
                    {editMessageMutation.isPending ? (
                      <ActivityIndicator size="small" color={colors.primaryForeground} />
                    ) : (
                      <Text style={[styles.editSaveText, { color: colors.primaryForeground }]}>
                        Save
                      </Text>
                    )}
                  </Pressable>
                </View>
              </View>
            </KeyboardAvoidingView>
          </View>
        </Modal>
        <ChatActionSheet
          visible={chatActionsVisible}
          title="Chat options"
          description="Manage this conversation."
          actions={chatOptionActions}
          layout="grid"
          onClose={() => setChatActionsVisible(false)}
        />
        <ChatActionSheet
          visible={Boolean(messageActionsMessage)}
          title="Message options"
          description="Choose what to do with this message."
          actions={messageOptionActions}
          onClose={() => setMessageActionsMessage(null)}
        />
      </Shell>
    );
  }

  if (!profile || !match) return <View />;
  const send = () => {
    sendMessage(match.id, text);
    setText('');
    setComposerInputHeight(MIN_COMPOSER_INPUT_HEIGHT);
    Keyboard.dismiss();
  };
  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior="padding"
      keyboardVerticalOffset={0}
    >
      <ChatHeader
        title={profile.name}
        photo={imageFor(profile.photo)}
        onBack={goBackFromChat}
        topInset={Math.max(insets.top, Platform.OS === 'web' ? 67 : 0)}
      />
      <FlatList
        style={styles.messageList}
        data={[...messages].reverse()}
        inverted
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        keyboardDismissMode="interactive"
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }: { item: ChatMessage }) => {
          const mine = item.sender === 'me';
          return (
            <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
              <View style={[styles.bubble, mine ? [styles.outgoing, { backgroundColor: colors.primary }] : [styles.incoming, { backgroundColor: colors.surfaceVariant }]]}>
                <Text style={{ color: mine ? colors.primaryForeground : colors.onSurface, lineHeight: 20, flexWrap: 'wrap' }}>{item.text}</Text>
                <Text style={{ color: mine ? colors.primaryForeground : colors.onSurfaceVariant, opacity: mine ? 0.68 : 1, fontSize: 12, marginTop: 4, textAlign: 'right' }}>{item.time}</Text>
              </View>
            </View>
          );
        }}
        ListHeaderComponent={<View style={{ height: 32 }} />}
      />
      <View style={[styles.composer, { paddingBottom: keyboardVisible ? 8 : Math.max(insets.bottom, 8), backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder }]}>
        <TextInput
          ref={input}
          value={text}
          onChangeText={setText}
          multiline
          scrollEnabled={composerInputHeight >= MAX_COMPOSER_INPUT_HEIGHT}
          onContentSizeChange={(event) =>
            updateComposerInputHeight(event.nativeEvent.contentSize.height)
          }
          placeholder="Write a thoughtful message…"
          placeholderTextColor={colors.onSurfaceVariant}
          style={[
            styles.field,
            { color: colors.onSurface, height: composerInputHeight },
          ]}
          onSubmitEditing={send}
          returnKeyType="send"
        />
        <PressScale onPress={send} style={[styles.send, { backgroundColor: colors.primary }]}>
          <Feather name="send" size={20} color={colors.primaryForeground} />
        </PressScale>
      </View>
    </KeyboardAvoidingView>
  );
}

function PendingAttachmentBubble({
  attachment,
}: {
  attachment: PendingChatAttachment;
}) {
  const colors = useColors();
  const label =
    attachment.status === 'optimizing'
      ? `Preparing ${attachment.kind === 'image' ? 'photo' : 'voice note'}…`
      : attachment.status === 'failed'
        ? 'Not sent · Tap Send to retry'
        : attachment.progress === null
          ? `Sending ${attachment.kind === 'image' ? 'photo' : 'voice note'}…`
          : `Uploading ${Math.round(attachment.progress * 100)}%`;

  return (
    <View style={{ alignItems: 'flex-end' }}>
      <View
        accessibilityLiveRegion="polite"
        accessibilityLabel={label}
        style={[
          styles.bubble,
          styles.outgoing,
          styles.pendingAttachmentBubble,
          { backgroundColor: colors.primary },
        ]}
      >
        {attachment.kind === 'image' ? (
          <Image
            source={{ uri: attachment.uri }}
            resizeMode="cover"
            style={styles.pendingAttachmentPreview}
            accessibilityLabel="Photo being sent"
          />
        ) : (
          <View
            style={[
              styles.pendingAudioIcon,
              { backgroundColor: colors.primaryForeground },
            ]}
          >
            <Feather name="mic" size={18} color={colors.primary} />
          </View>
        )}
        <Text
          style={[
            styles.pendingAttachmentStatus,
            { color: colors.primaryForeground },
          ]}
        >
          {label}
        </Text>
        {attachment.status === 'uploading' &&
        attachment.progress !== null ? (
          <View
            style={[
              styles.pendingProgressTrack,
              { backgroundColor: colors.primaryForeground, opacity: 0.3 },
            ]}
          >
            <View
              style={[
                styles.pendingProgressFill,
                {
                  width: `${Math.round(
                    Math.max(0, Math.min(1, attachment.progress)) * 100,
                  )}%`,
                  backgroundColor: colors.primaryForeground,
                },
              ]}
            />
          </View>
        ) : null}
        {attachment.status === 'failed' && attachment.error ? (
          <Text
            style={[
              styles.pendingAttachmentError,
              { color: colors.primaryForeground },
            ]}
          >
            {attachment.error}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

function AnimatedMessageBubble({
  message,
  currentUserId,
  edited,
  status,
  onLongPress,
  onOpenMedia,
  onExpiredMedia,
  onFailureAnimationComplete,
}: {
  message: ConnectionMessage;
  currentUserId: string;
  edited: boolean;
  status: 'idle' | 'sending' | 'failed';
  onLongPress: () => void;
  onOpenMedia: (media: ChatMedia) => void;
  onExpiredMedia: () => void;
  onFailureAnimationComplete: (messageId: string) => void;
}) {
  const colors = useColors();
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(8)).current;
  const translateX = useRef(new Animated.Value(0)).current;
  const pulse = useRef<Animated.CompositeAnimation | null>(null);
  const mine = message.senderUserId === currentUserId;
  const media = message.media;

  useEffect(() => {
    const isRecent = Date.now() - new Date(message.createdAt).getTime() < 1_500;
    if (!isRecent && status === 'idle') {
      opacity.setValue(1);
      translateY.setValue(0);
      return;
    }
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 180, useNativeDriver: Platform.OS !== 'web' }),
      Animated.timing(translateY, { toValue: 0, duration: 180, useNativeDriver: Platform.OS !== 'web' }),
    ]).start();
    return () => {
      pulse.current?.stop();
      pulse.current = null;
    };
  }, [message.createdAt, message.id, opacity, translateY]);

  useEffect(() => {
    if (status === 'sending') {
      const animation = Animated.loop(
        Animated.sequence([
          Animated.timing(opacity, { toValue: 0.6, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
          Animated.timing(opacity, { toValue: 1, duration: 300, useNativeDriver: Platform.OS !== 'web' }),
        ]),
      );
      pulse.current = animation;
      const timer = setTimeout(() => animation.start(), 180);
      return () => {
        clearTimeout(timer);
        animation.stop();
        if (pulse.current === animation) pulse.current = null;
      };
    }

    pulse.current?.stop();
    pulse.current = null;
    if (status === 'failed') {
      opacity.setValue(1);
      const shake = Animated.sequence([
        Animated.timing(translateX, { toValue: -4, duration: 60, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(translateX, { toValue: 4, duration: 60, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(translateX, { toValue: -4, duration: 60, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(translateX, { toValue: 4, duration: 60, useNativeDriver: Platform.OS !== 'web' }),
        Animated.timing(translateX, { toValue: 0, duration: 60, useNativeDriver: Platform.OS !== 'web' }),
      ]);
      shake.start(({ finished }) => {
        if (finished) onFailureAnimationComplete(message.id);
      });
      return () => shake.stop();
    }
    opacity.setValue(1);
    return undefined;
  }, [message.id, onFailureAnimationComplete, opacity, status, translateX]);

  return (
    <View style={{ alignItems: mine ? 'flex-end' : 'flex-start' }}>
      <Animated.View
        style={[
          styles.bubble,
          mine
            ? [styles.outgoing, { backgroundColor: colors.primary }]
            : [styles.incoming, { backgroundColor: colors.surfaceVariant }],
          { opacity, transform: [{ translateY }, { translateX }] },
        ]}
      >
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${mine ? 'Your' : 'Their'} ${media?.expiredAt ? 'expired attachment. Tap for details' : media?.kind === 'video' ? 'video attachment; no longer supported' : media ? message.body : 'message'}. Hold for options.`}
          onPress={
            media?.expiredAt
              ? onExpiredMedia
              : media && media.kind !== 'video' && media.moderationStatus === 'approved'
                ? () => onOpenMedia(media)
                : undefined
          }
          onLongPress={onLongPress}
          delayLongPress={350}
        >
          <Text style={{ color: mine ? colors.primaryForeground : colors.onSurface, lineHeight: 20, flexWrap: 'wrap' }}>
            {media?.expiredAt ? 'Attachment expired' : message.body}
          </Text>
          {media?.expiredAt ? (
            <Text
              style={{
                color: mine ? colors.primaryForeground : colors.onSurfaceVariant,
                fontSize: 12,
                marginTop: 3,
              }}
            >
              Tap for details
            </Text>
          ) : media?.kind === 'video' ? (
            <View
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                alignSelf: 'flex-start',
                gap: 6,
                marginTop: 6,
                paddingHorizontal: 10,
                paddingVertical: 6,
                borderRadius: 999,
                backgroundColor: colors.surfaceContainerHigh,
              }}
            >
              <Feather name="video" size={14} color={colors.onSurfaceVariant} />
              <Text style={{ color: colors.onSurfaceVariant, fontSize: 12 }}>
                Video no longer supported
              </Text>
            </View>
          ) : media ? (
            <Text style={{ color: mine ? colors.primaryForeground : colors.onSurface, fontSize: 12, opacity: 0.85 }}>
              {media.moderationStatus === 'pending'
                ? 'Pending moderation'
                : media.moderationStatus === 'rejected'
                  ? 'Attachment not approved'
                  : 'Tap to open'}
            </Text>
          ) : null}
          <Text
            style={{
              color: mine ? colors.primaryForeground : colors.onSurfaceVariant,
              opacity: mine ? 0.68 : 1,
              fontSize: 12,
              marginTop: 4,
              textAlign: 'right',
            }}
          >
            {edited ? 'Edited · ' : ''}
            {new Date(message.createdAt).toLocaleTimeString([], {
              hour: 'numeric',
              minute: '2-digit',
            })}
          </Text>
        </Pressable>
      </Animated.View>
    </View>
  );
}

function createClientMessageId(): string {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    return (character === 'x' ? random : (random & 0x3) | 0x8).toString(16);
  });
}

function profileInitials(name: string) {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length > 1) return `${parts[0][0]}${parts.at(-1)?.[0]}`.toUpperCase();
  return (parts[0]?.slice(0, 2) || '?').toUpperCase();
}

function ChatHeader({
  title,
  photo,
  isOnline = false,
  onBack,
  onProfilePress,
  right,
  topInset = 0,
}: {
  title: string;
  photo?: ImageSourcePropType;
  isOnline?: boolean;
  onBack: () => void;
  onProfilePress?: () => void;
  right?: React.ReactNode;
  topInset?: number;
}) {
  const colors = useColors();
  const [photoFailed, setPhotoFailed] = useState(false);
  const showPhoto = Boolean(photo && !photoFailed);

  return (
    <View
      style={[
        chatHeaderStyles.container,
        { paddingTop: topInset ? topInset + 8 : 4, borderBottomColor: colors.border },
      ]}
    >
      <View style={chatHeaderStyles.row}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Back to messages"
          onPress={onBack}
          style={chatHeaderStyles.iconButton}
          testID="chat-header-back"
        >
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={onProfilePress ? `Open ${title}'s profile` : `Conversation with ${title}`}
          accessibilityState={{ disabled: !onProfilePress }}
          disabled={!onProfilePress}
          onPress={onProfilePress}
          style={chatHeaderStyles.identity}
          testID="chat-header-profile"
        >
          <View style={chatHeaderStyles.avatarWrap}>
            {showPhoto && photo ? (
              <Image
                source={photo}
                resizeMode="cover"
                style={chatHeaderStyles.avatar}
                accessibilityLabel={`${title}'s profile photo`}
                onError={() => setPhotoFailed(true)}
              />
            ) : (
              <View style={[chatHeaderStyles.avatar, { backgroundColor: colors.primaryContainer }]}>
                <Text style={[chatHeaderStyles.initials, { color: colors.onPrimaryContainer }]}>
                  {profileInitials(title)}
                </Text>
              </View>
            )}
            {isOnline ? (
              <OnlineIndicator size={13} style={chatHeaderStyles.onlineDot} />
            ) : null}
          </View>
          <Text
            numberOfLines={1}
            style={[chatHeaderStyles.title, { color: colors.foreground }]}
          >
            {title}
          </Text>
        </Pressable>
        {right ?? <View style={chatHeaderStyles.rightSpacer} />}
      </View>
    </View>
  );
}

const chatHeaderStyles = StyleSheet.create({
  container: {
    paddingHorizontal: 8,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  row: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  identity: {
    minWidth: 0,
    flex: 1,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarWrap: { width: 40, height: 40 },
  onlineDot: { position: 'absolute', right: 0, bottom: 0 },
  initials: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 14,
  },
  title: {
    flexShrink: 1,
    fontFamily: 'Inter_600SemiBold',
    fontSize: 17,
    lineHeight: 24,
  },
  rightSpacer: {
    width: 48,
    height: 48,
  },
});

const styles = StyleSheet.create({
  root: { flex: 1 },
  messageList: { flex: 1 },
  list: { paddingTop: 8, paddingBottom: 8 },
  bubble: { maxWidth: '75%', flexShrink: 1, marginHorizontal: 16, paddingHorizontal: 5, paddingVertical: 12, borderRadius: 16, marginBottom: 12 },
  pendingAttachmentBubble: { maxWidth: '82%', minWidth: 150, paddingHorizontal: 12, gap: 8 },
  pendingAttachmentPreview: { width: 180, height: 128, borderRadius: 10 },
  pendingAudioIcon: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  pendingAttachmentStatus: { fontSize: 12, fontFamily: 'Inter_600SemiBold' },
  pendingAttachmentError: { fontSize: 11, lineHeight: 16 },
  pendingProgressTrack: { width: '100%', height: 4, borderRadius: 2, overflow: 'hidden' },
  pendingProgressFill: { height: '100%', borderRadius: 2 },
  incoming: { alignSelf: 'flex-start', borderBottomLeftRadius: 4 },
  outgoing: { alignSelf: 'flex-end', borderBottomRightRadius: 4 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 8, borderTopWidth: 1 },
  field: { flex: 1, minHeight: MIN_COMPOSER_INPUT_HEIGHT, maxHeight: MAX_COMPOSER_INPUT_HEIGHT, fontSize: 16, lineHeight: 22, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 24, textAlignVertical: 'center' },
  send: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  headerAction: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  modalBackdrop: { flex: 1 },
  editKeyboard: { flex: 1, width: '100%', justifyContent: 'flex-end' },
  editModal: {
    width: '100%',
    alignSelf: 'center',
    maxHeight: '92%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingTop: 8,
    paddingHorizontal: 20,
    gap: 12,
    elevation: 12,
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: -5 },
  },
  editHeader: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  editCloseButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
    overflow: 'hidden',
  },
  editTitle: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 20, lineHeight: 26, marginLeft: 8 },
  editHeaderSave: { minWidth: 56, minHeight: 48, alignItems: 'center', justifyContent: 'center', borderRadius: 24 },
  editHeaderSaveText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  editBody: { flexShrink: 1 },
  editBodyContent: { gap: 8, paddingBottom: 4 },
  editInputContainer: { minHeight: 92, maxHeight: 208, borderWidth: 1.5, borderRadius: 12 },
  editInput: {
    minHeight: 90,
    maxHeight: 206,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: 'top',
  },
  characterCount: { alignSelf: 'flex-end', fontSize: 12, lineHeight: 16 },
  editActions: { gap: 8, justifyContent: 'flex-end', alignItems: 'stretch', paddingTop: 4 },
  editCancelButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 18, borderRadius: 24, overflow: 'hidden' },
  editCancelText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  editSaveButton: { minHeight: 48, justifyContent: 'center', alignItems: 'center', paddingHorizontal: 24, borderRadius: 24 },
  editSaveText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
});