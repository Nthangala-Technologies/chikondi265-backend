import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import type { ConnectionMessage } from '@workspace/api-client-react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AudioQuality,
  IOSOutputFormat,
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioRecorder,
  useAudioRecorderState,
} from 'expo-audio';
import { File as ExpoFile } from 'expo-file-system';
import { Image } from 'expo-image';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  AppState,
  Linking,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputInstance,
} from 'react-native';
import { ChatActionSheet } from '@/components/ChatActionSheet';
import { useAuth } from '@/components/AuthProvider';
import { useColors } from '@/hooks/useColors';
import {
  isChatAttachmentSendDisabled,
  type ChatAttachmentUploadUpdate,
} from '@/utils/chat-attachment-state';
import { compressChatPhoto, releaseCompressedChatPhoto } from '@/utils/chat-image-compression';
import {
  ChatMediaUploadError,
  sendChatAttachment,
  type MediaDraft,
} from '@/utils/chat-media-upload';

const mimeTypes: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp',
  heic: 'image/heic', heif: 'image/heif', avif: 'image/avif',
};
const maxImageBytes = 5 * 1024 * 1024;
const labels = { audio: 'Voice note', image: 'Photo' };
const chatMediaRulesVersion = 'v1';

function releaseDraft(draft: MediaDraft | null) {
  if (draft?.ownedRecording) {
    try {
      if (Platform.OS === 'web') URL.revokeObjectURL(draft.uri);
      else new ExpoFile(draft.uri).delete();
    } catch {
      // The device may already have cleared its cache.
    }
  }
  if (draft?.ownedCompressedImage) releaseCompressedChatPhoto(draft.uri);
}

export function ChatAttachmentComposer({
  connectionId,
  createMessageId,
  onSent,
  onUploadError,
  onUploadStateChange,
  messageText,
  onMessageTextChange,
  onSendMessage,
  sending,
  inputHeight,
  onInputContentSizeChange,
}: {
  connectionId: string;
  createMessageId: () => string;
  onSent: (message: ConnectionMessage) => void;
  onUploadError: (message: string) => void;
  onUploadStateChange: (update: ChatAttachmentUploadUpdate) => void;
  messageText: string;
  onMessageTextChange: (value: string) => void;
  onSendMessage: () => void;
  sending: boolean;
  inputHeight: number;
  onInputContentSizeChange: (height: number) => void;
}) {
  const colors = useColors();
  const { account } = useAuth();
  const [draft, setDraft] = useState<MediaDraft | null>(null);
  const [mediaRulesVisible, setMediaRulesVisible] = useState(false);
  const [mediaRulesChecked, setMediaRulesChecked] = useState(false);
  const [attachmentSheetVisible, setAttachmentSheetVisible] = useState(false);
  const [choosing, setChoosing] = useState(false);
  const [optimizing, setOptimizing] = useState(false);
  const [sendingAttachment, setSendingAttachment] = useState(false);
  const [voiceRecording, setVoiceRecording] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [error, setError] = useState('');
  const active = useRef(true);
  const currentDraft = useRef<MediaDraft | null>(null);
  const acceptedMediaTerms = useRef(false);
  const mediaTermsLoad = useRef<Promise<boolean>>(Promise.resolve(false));
  const photoPreparation = useRef<Promise<MediaDraft> | null>(null);
  const draftMessageId = useRef<string | null>(null);
  const upload = useRef<AbortController | null>(null);
  const recordedDuration = useRef(0);
  const webMime = Platform.OS === 'web' && typeof MediaRecorder !== 'undefined'
    ? ['audio/webm', 'audio/mp4'].find((mime) => MediaRecorder.isTypeSupported(mime))
    : undefined;
  const audioMime = useRef('audio/mp4');
  const voiceRecordingOptions = {
    ...RecordingPresets.HIGH_QUALITY,
    extension: '.m4a',
    sampleRate: 44_100,
    numberOfChannels: 1,
    bitRate: 64_000,
    android: {
      ...RecordingPresets.HIGH_QUALITY.android,
      extension: '.m4a',
      outputFormat: 'mpeg4',
      audioEncoder: 'aac',
      maxFileSize: 5 * 1024 * 1024,
    },
    ios: {
      ...RecordingPresets.HIGH_QUALITY.ios,
      extension: '.m4a',
      sampleRate: 44_100,
      outputFormat: IOSOutputFormat.MPEG4AAC,
      audioQuality: AudioQuality.LOW,
    },
    web: {
      ...RecordingPresets.HIGH_QUALITY.web,
      mimeType: webMime ?? 'audio/webm',
      bitsPerSecond: 64_000,
    },
  } as const;
  const recording = useRef(false);
  const discardVoice = useRef(false);
  const recorder = useAudioRecorder(voiceRecordingOptions, (status) => {
    if (!status.isFinished && !status.hasError) return;
    recording.current = false;
    void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
    const mime = audioMime.current;
    const asset: MediaDraft | null = status.url ? {
      uri: status.url, kind: 'audio', mime,
      name: mime === 'audio/webm' ? 'voice-note.webm' : 'voice-note.m4a',
      ownedRecording: true,
      durationMillis: recordedDuration.current,
    } : null;
    if (!active.current || discardVoice.current) {
      releaseDraft(asset);
      if (active.current) setVoiceRecording(false);
      return;
    }
    setVoiceRecording(false);
    if (!asset || status.hasError) {
      releaseDraft(asset);
      setError('Could not record a voice note.');
      return;
    }
    releaseDraft(currentDraft.current);
    draftMessageId.current = null;
    currentDraft.current = asset;
    setDraft(asset);
  });
  const recorderState = useAudioRecorderState(recorder, 300);
  const inputRef = useRef<TextInputInstance>(null);

  useEffect(() => {
    let current = true;
    acceptedMediaTerms.current = false;
    const userId = account?.userId;
    mediaTermsLoad.current = userId
      ? AsyncStorage.getItem(`chat-media-rules:${chatMediaRulesVersion}:${userId}`)
          .then((value) => {
            const accepted = value === 'accepted';
            if (current) acceptedMediaTerms.current = accepted;
            return accepted;
          })
          .catch(() => false)
      : Promise.resolve(false);
    return () => {
      current = false;
    };
  }, [account?.userId]);

  useEffect(() => {
    if (recording.current) recordedDuration.current = recorderState.durationMillis;
  }, [recorderState.durationMillis]);

  useEffect(() => {
    active.current = true;
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active' || !recording.current) return;
      discardVoice.current = true;
      if (recorder.isRecording) void recorder.stop().catch(() => undefined);
    });
    return () => {
      active.current = false;
      subscription.remove();
      upload.current?.abort();
      releaseDraft(currentDraft.current);
      if (recording.current) {
        if (Platform.OS === 'web') {
          void recorder.stop().then(() => {
            if (recorder.uri) URL.revokeObjectURL(recorder.uri);
          }).catch(() => undefined);
        }
        void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      }
    };
  }, [recorder]);

  function permissionDenied(feature: string, canAskAgain: boolean) {
    setError(`Allow ${feature} access to use this control.`);
    if (!canAskAgain && Platform.OS !== 'web') {
      Alert.alert(`${feature} access`, `Allow ${feature.toLowerCase()} access in Settings.`, [
        { text: 'Not now', style: 'cancel' },
        { text: 'Open Settings', onPress: () => void Linking.openSettings().catch(() => undefined) },
      ]);
    }
  }

  async function toggleVoice() {
    setError('');
    if (recording.current) {
      recordedDuration.current = recorderState.durationMillis;
      try { await recorder.stop(); }
      catch { setVoiceRecording(false); recording.current = false; setError('The voice note could not be saved.'); }
      return;
    }
    setChoosing(true);
    try {
      const permission = await requestRecordingPermissionsAsync();
      if (!permission.granted) {
        permissionDenied('Microphone', permission.canAskAgain);
        return;
      }
      if (!active.current) return;
      if (Platform.OS === 'web') {
        if (!webMime) throw new Error('This browser does not support voice notes.');
        audioMime.current = webMime;
      }
      discardVoice.current = false;
      await setAudioModeAsync({ allowsRecording: true, playsInSilentMode: true });
      await recorder.prepareToRecordAsync();
      if (!active.current) {
        await setAudioModeAsync({ allowsRecording: false });
        return;
      }
      recordedDuration.current = 0;
      recorder.record({ forDuration: 119 });
      recording.current = true;
      setVoiceRecording(true);
    } catch (cause) {
      void setAudioModeAsync({ allowsRecording: false }).catch(() => undefined);
      setError(cause instanceof Error ? cause.message : 'The microphone could not be started.');
    } finally {
      setChoosing(false);
    }
  }

  async function choosePhoto(camera = false) {
    setError('');
    setChoosing(true);
    try {
      if (camera && Platform.OS !== 'web') {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          permissionDenied('Camera', permission.canAskAgain);
          return;
        }
      }
      const options: ImagePicker.ImagePickerOptions = {
        mediaTypes: ['images'],
        quality: 0.85,
        preferredAssetRepresentationMode:
          ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      };
      const result = await (camera ? ImagePicker.launchCameraAsync(options) : ImagePicker.launchImageLibraryAsync(options));
      if (result.canceled || !active.current) return;
      const asset = result.assets[0];
      if (!asset) return;
      const name = asset.fileName || asset.file?.name || asset.uri.split('/').at(-1) || 'attachment';
      const mime = asset.mimeType || asset.file?.type || mimeTypes[name.split('.').at(-1)?.toLowerCase() ?? ''];
      let sizeBytes = asset.fileSize ?? asset.file?.size;
      if (typeof sizeBytes !== 'number' || !Number.isFinite(sizeBytes) || sizeBytes <= 0) {
        try {
          sizeBytes = new ExpoFile(asset.uri).size ?? undefined;
        } catch {
          sizeBytes = undefined;
        }
      }
      if (!mime?.startsWith('image/')) {
        throw new Error('Choose a JPEG, PNG, or WebP photo.');
      }

      draftMessageId.current = null;
      releaseDraft(currentDraft.current);
      const attachment: MediaDraft = {
        kind: 'image',
        uri: asset.uri,
        mime,
        name,
        originalUri: asset.uri,
        imageWidth: asset.width,
        imageHeight: asset.height,
        sizeBytes,
      };
      currentDraft.current = attachment;
      setDraft(attachment);
      setChoosing(false);
      setOptimizing(true);
      const preparation = compressChatPhoto({
        uri: asset.uri,
        name,
        width: asset.width,
        height: asset.height,
        maxBytes: maxImageBytes,
      }).then((compressed): MediaDraft => ({
        ...attachment,
        ...compressed,
        originalUri: asset.uri,
        imageWidth: asset.width,
        imageHeight: asset.height,
        ownedCompressedImage: true,
      }));
      photoPreparation.current = preparation;
      try {
        const optimized = await preparation;
        if (!active.current) {
          releaseDraft(optimized);
          return;
        }
        currentDraft.current = optimized;
        setDraft(optimized);
      } catch (cause) {
        if (active.current) {
          currentDraft.current = null;
          setDraft(null);
          setError(cause instanceof Error ? cause.message : 'The photo could not be compressed.');
        }
      } finally {
        if (photoPreparation.current === preparation) {
          photoPreparation.current = null;
        }
        if (active.current) setOptimizing(false);
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not choose an attachment.');
    } finally {
      setChoosing(false);
    }
  }

  function discard() {
    releaseDraft(currentDraft.current);
    currentDraft.current = null;
    photoPreparation.current = null;
    draftMessageId.current = null;
    setDraft(null);
    setError('');
  }

  async function requestSend() {
    const persistedAcceptance = await mediaTermsLoad.current;
    if (acceptedMediaTerms.current || persistedAcceptance) {
      acceptedMediaTerms.current = true;
      await sendAcceptedDraft();
      return;
    }
    setMediaRulesChecked(false);
    setMediaRulesVisible(true);
  }

  async function acceptMediaRulesAndSend() {
    if (!mediaRulesChecked) return;
    acceptedMediaTerms.current = true;
    if (account?.userId) {
      await AsyncStorage.setItem(
        `chat-media-rules:${chatMediaRulesVersion}:${account.userId}`,
        'accepted',
      ).catch(() => undefined);
    }
    setMediaRulesVisible(false);
    await sendAcceptedDraft();
  }

  async function sendAcceptedDraft() {
    const selectedDraft = currentDraft.current ?? draft;
    if (!selectedDraft || upload.current) return;
    const controller = new AbortController();
    upload.current = controller;
    setProgress(null);
    setSendingAttachment(true);
    setError('');
    const clientMessageId = draftMessageId.current ?? createMessageId();
    draftMessageId.current = clientMessageId;
    const emitUploadState = (
      currentDraftValue: MediaDraft,
      status: ChatAttachmentUploadUpdate['status'],
      progress: number | null,
      error?: string,
    ) => {
      onUploadStateChange({
        clientMessageId,
        uri: currentDraftValue.uri,
        kind: currentDraftValue.kind,
        name: currentDraftValue.name,
        status,
        progress,
        error,
      });
    };
    const preparation = photoPreparation.current;
    emitUploadState(
      selectedDraft,
      preparation ? 'optimizing' : 'uploading',
      null,
    );
    try {
      const readyDraft = preparation ? await preparation : selectedDraft;
      if (!active.current || controller.signal.aborted) return;
      emitUploadState(readyDraft, 'uploading', 0);
      setProgress(0);
      let message: ConnectionMessage;
      try {
        message = await sendChatAttachment(readyDraft, connectionId, clientMessageId,
          (value) => {
            if (!active.current) return;
            setProgress(value);
            emitUploadState(readyDraft, 'uploading', value);
          }, controller.signal);
      } catch (cause) {
        if (
          readyDraft.kind !== 'image' ||
          !(cause instanceof ChatMediaUploadError) ||
          cause.status !== 413 ||
          cause.code !== 'FILE_TOO_LARGE' ||
          readyDraft.compressionStage === undefined
        ) {
          throw cause;
        }

        setOptimizing(true);
        emitUploadState(readyDraft, 'optimizing', null);
        const compressed = await compressChatPhoto({
          uri: readyDraft.originalUri ?? readyDraft.uri,
          name: readyDraft.name,
          width: readyDraft.imageWidth,
          height: readyDraft.imageHeight,
          maxBytes: cause.maxBytes ?? maxImageBytes,
          startAt: readyDraft.compressionStage + 1,
        });
        if (!active.current) {
          releaseCompressedChatPhoto(compressed.uri);
          return;
        }
        const retryDraft: MediaDraft = {
          ...readyDraft,
          ...compressed,
          originalUri: readyDraft.originalUri ?? readyDraft.uri,
          ownedCompressedImage: true,
        };
        releaseDraft(readyDraft);
        currentDraft.current = retryDraft;
        setDraft(retryDraft);
        setOptimizing(false);
        emitUploadState(retryDraft, 'uploading', 0);
        setProgress(0);
        message = await sendChatAttachment(retryDraft, connectionId, clientMessageId,
          (value) => {
            if (!active.current) return;
            setProgress(value);
            emitUploadState(retryDraft, 'uploading', value);
          }, controller.signal);
      }
      if (active.current) {
        discard();
        onSent(message);
      }
    } catch (cause) {
      if (active.current && !controller.signal.aborted) {
        const message =
          cause instanceof Error
            ? cause.message
            : 'Could not send the attachment.';
        emitUploadState(selectedDraft, 'failed', null, message);
        onUploadError(
          message,
        );
      }
    } finally {
      upload.current = null;
      if (active.current) {
        setProgress(null);
        setOptimizing(false);
        setSendingAttachment(false);
      }
    }
  }

  const hasText = Boolean(messageText.trim());
  const isUploading = progress !== null;
  const sendDisabled = isChatAttachmentSendDisabled({
    sending: sending || sendingAttachment,
    choosing,
    uploadActive: isUploading,
    optimizing,
  });
  const sendAction = () => {
    if (draft) void requestSend();
    else if (voiceRecording) void toggleVoice();
    else if (hasText) onSendMessage();
    else void toggleVoice();
  };
  const sendLabel = draft
    ? 'Send attachment'
    : voiceRecording
      ? 'Stop voice recording'
      : hasText
        ? 'Send message'
        : 'Record voice note';

  return (
    <View style={styles.container}>
      {draft ? (
        <View style={[styles.previewChip, { backgroundColor: colors.surfaceContainerHigh }]}>
          {draft.kind === 'image' ? (
            <Image
              source={{ uri: draft.uri }}
              contentFit="cover"
              style={styles.previewImage}
              accessibilityLabel="Selected photo preview"
            />
          ) : (
            <View style={[styles.audioPreviewIcon, { backgroundColor: colors.primaryContainer }]}>
              <View style={styles.waveform}>
                {[10, 18, 13, 24, 15, 20, 11].map((barHeight, index) => (
                  <View
                    key={index}
                    style={[styles.waveBar, { height: barHeight, backgroundColor: colors.onPrimaryContainer }]}
                  />
                ))}
              </View>
            </View>
          )}
          <View style={styles.previewCopy}>
            <Text numberOfLines={1} style={[styles.previewTitle, { color: colors.onSurface }]}>
              {draft.kind === 'audio'
                ? `Voice note · ${Math.max(1, Math.round((draft.durationMillis ?? 0) / 1000))} sec`
                : draft.name || labels[draft.kind]}
            </Text>
            <Text style={[styles.previewSubtitle, { color: colors.onSurfaceVariant }]}>
              {optimizing
                ? `Optimizing ${labels[draft.kind].toLowerCase()}…`
                : draft.kind === 'image' && draft.sizeBytes
                  ? `${labels[draft.kind]} ready · ${(draft.sizeBytes / (1024 * 1024)).toFixed(1)} MiB`
                  : `${labels[draft.kind]} ready to send`}
            </Text>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Remove attachment"
            disabled={isUploading || optimizing}
            onPress={discard}
            style={styles.iconButton}
          >
            {optimizing
              ? <ActivityIndicator size="small" color={colors.primary} />
              : <MaterialIcons name="close" size={22} color={colors.onSurfaceVariant} />}
          </Pressable>
        </View>
      ) : voiceRecording ? (
        <View
          accessibilityLiveRegion="polite"
          style={[styles.recordingChip, { backgroundColor: colors.primaryContainer }]}
        >
          <View style={[styles.recordingDot, { backgroundColor: colors.destructive }]} />
          <Text style={[styles.recordingText, { color: colors.onPrimaryContainer }]}>
            Recording · {Math.floor(recorderState.durationMillis / 1000)}s
          </Text>
          <Text style={[styles.recordingHint, { color: colors.onPrimaryContainer }]}>
            Stop to preview
          </Text>
        </View>
      ) : null}
      {progress !== null ? (
        <View style={styles.uploadProgress}>
          <ActivityIndicator size="small" color={colors.primary} />
          <Text accessibilityLiveRegion="polite" style={{ color: colors.onSurfaceVariant, fontSize: 13 }}>
            {progress >= 1 ? 'Checking attachment…' : `Uploading ${Math.round(progress * 100)}%`}
          </Text>
        </View>
      ) : null}
      {error ? (
        <Text accessibilityRole="alert" style={{ color: colors.destructive, fontSize: 13, paddingHorizontal: 4 }}>
          {error}
        </Text>
      ) : null}
      <View style={[styles.composer, { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder, borderWidth: 1 }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add attachment"
          accessibilityHint="Choose a photo or voice note"
          disabled={choosing || optimizing || isUploading || voiceRecording}
          onPress={() => setAttachmentSheetVisible(true)}
          style={({ pressed }) => [
            styles.iconButton,
            { opacity: choosing || optimizing || isUploading || voiceRecording ? 0.45 : pressed ? 0.7 : 1 },
          ]}
        >
          <MaterialIcons name="add" size={26} color={colors.onSurfaceVariant} />
        </Pressable>
        <TextInput
          ref={inputRef}
          value={messageText}
          onChangeText={onMessageTextChange}
          multiline
          maxLength={2000}
          scrollEnabled={inputHeight >= 124}
          onContentSizeChange={(event) =>
            onInputContentSizeChange(event.nativeEvent.contentSize.height)
          }
          placeholder={draft ? 'Send the attachment first' : 'Message'}
          accessibilityHint="Type a message to send to your match"
          placeholderTextColor={colors.onSurfaceVariant}
          editable={!draft && !voiceRecording && !isUploading}
          style={[styles.field, { color: colors.onSurface, height: inputHeight }]}
          onSubmitEditing={onSendMessage}
          returnKeyType="send"
          blurOnSubmit={false}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={sendLabel}
          accessibilityState={{ disabled: sendDisabled }}
          disabled={sendDisabled}
          onPress={sendAction}
          style={({ pressed }) => [
            styles.sendButton,
            {
              backgroundColor: colors.primary,
              opacity: sendDisabled ? 0.5 : pressed ? 0.78 : 1,
            },
          ]}
          testID="button-send-message"
        >
          {sending || sendingAttachment || isUploading || choosing ? (
            <ActivityIndicator size="small" color={colors.primaryForeground} />
          ) : (
            <MaterialIcons
              name={draft || hasText ? 'send' : voiceRecording ? 'stop' : 'mic'}
              size={22}
              color={colors.primaryForeground}
            />
          )}
        </Pressable>
      </View>
      <ChatActionSheet
        visible={attachmentSheetVisible}
        title="Add to your message"
        description="Choose a photo or voice note."
        layout="grid"
        onClose={() => setAttachmentSheetVisible(false)}
        actions={[
          { label: 'Camera', icon: 'photo-camera', onPress: () => void choosePhoto(true) },
          { label: 'Photos', icon: 'photo-library', onPress: () => void choosePhoto() },
          { label: 'Voice note', icon: 'mic', onPress: () => void toggleVoice() },
        ]}
      />
      <Modal
        visible={mediaRulesVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setMediaRulesVisible(false)}
      >
        <View style={styles.termsOverlay}>
          <View style={[styles.termsCard, { backgroundColor: colors.surfaceContainerHigh, borderColor: colors.glassBorder }]}>
            <Text style={[styles.termsTitle, { color: colors.onSurface }]}>Chat media rules</Text>
            <ScrollView style={styles.termsScroll} showsVerticalScrollIndicator>
              <Text style={[styles.termsCopy, { color: colors.onSurfaceVariant }]}>
                Only send photos or voice notes that you own or have permission to share. Never send sexual content involving anyone under 18, exploitation, threats, or intimate images without consent. Authorized safety moderators may review attachments. Content that violates these rules may be removed, and accounts may be restricted.
              </Text>
            </ScrollView>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: mediaRulesChecked }}
              accessibilityLabel="I agree to the chat media rules"
              testID="checkbox-chat-media-rules"
              onPress={() => setMediaRulesChecked((checked) => !checked)}
              style={styles.termsCheckRow}
            >
              <View style={[
                styles.termsCheckbox,
                {
                  backgroundColor: mediaRulesChecked ? colors.primary : 'transparent',
                  borderColor: mediaRulesChecked ? colors.primary : colors.border,
                },
              ]}>
                {mediaRulesChecked ? (
                  <MaterialIcons name="check" size={16} color={colors.primaryForeground} />
                ) : null}
              </View>
              <Text style={[styles.termsCheckText, { color: colors.onSurface }]}>
                I agree to the chat media rules
              </Text>
            </Pressable>
            <View style={styles.termsActions}>
              <Pressable
                accessibilityRole="button"
                onPress={() => setMediaRulesVisible(false)}
                style={styles.termsCancel}
              >
                <Text style={[styles.termsCancelText, { color: colors.onSurfaceVariant }]}>Not now</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ disabled: !mediaRulesChecked }}
                testID="accept-chat-media-rules"
                disabled={!mediaRulesChecked}
                onPress={() => void acceptMediaRulesAndSend()}
                style={[
                  styles.termsAccept,
                  {
                    backgroundColor: colors.primary,
                    opacity: mediaRulesChecked ? 1 : 0.45,
                  },
                ]}
              >
                <Text style={[styles.termsAcceptText, { color: colors.primaryForeground }]}>Agree and send</Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 12,
    paddingTop: 8,
    paddingBottom: 4,
    gap: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  composer: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
    paddingHorizontal: 4,
    paddingVertical: 6,
    borderRadius: 28,
  },
  field: {
    flex: 1,
    minHeight: 44,
    maxHeight: 124,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 16,
    lineHeight: 22,
    textAlignVertical: 'center',
  },
  iconButton: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 24,
  },
  sendButton: {
    width: 40,
    height: 40,
    margin: 4,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  previewChip: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 16,
    padding: 8,
  },
  previewImage: { width: 48, height: 48, borderRadius: 8 },
  audioPreviewIcon: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  waveform: { height: 26, flexDirection: 'row', alignItems: 'center', gap: 2 },
  waveBar: { width: 3, borderRadius: 2 },
  previewCopy: { flex: 1, minWidth: 0, gap: 3 },
  previewTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  previewSubtitle: { fontSize: 12 },
  recordingChip: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 22,
    paddingHorizontal: 14,
  },
  recordingDot: { width: 8, height: 8, borderRadius: 4 },
  recordingText: { fontSize: 13, fontFamily: 'Inter_600SemiBold' },
  recordingHint: { marginLeft: 'auto', fontSize: 12 },
  uploadProgress: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 },
  termsOverlay: {
    flex: 1,
    justifyContent: 'center',
    padding: 18,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
  },
  termsCard: {
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
    borderWidth: 1,
    borderRadius: 24,
    padding: 20,
    gap: 16,
  },
  termsTitle: { fontFamily: 'Inter_700Bold', fontSize: 20 },
  termsScroll: { maxHeight: 180 },
  termsCopy: { fontSize: 14, lineHeight: 21 },
  termsCheckRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 4 },
  termsCheckbox: {
    width: 24,
    height: 24,
    borderWidth: 1.5,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
  },
  termsCheckText: { flex: 1, fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  termsActions: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 10 },
  termsCancel: { paddingVertical: 12, paddingHorizontal: 10 },
  termsCancelText: { fontSize: 14, fontFamily: 'Inter_600SemiBold' },
  termsAccept: { borderRadius: 20, paddingVertical: 12, paddingHorizontal: 16 },
  termsAcceptText: { fontSize: 14, fontFamily: 'Inter_700Bold' },
});
