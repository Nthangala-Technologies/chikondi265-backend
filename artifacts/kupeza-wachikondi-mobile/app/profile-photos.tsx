import {
  getGetConnectionsQueryKey,
  getGetCurrentUserQueryKey,
  getGetDiscoveryQueryKey,
  getGetIncomingLikesQueryKey,
  getGetNotificationsQueryKey,
  saveCurrentUserProfile,
  uploadCurrentUserPhoto,
  type CurrentUserResponse,
} from '@workspace/api-client-react';
import Feather from '@expo/vector-icons/Feather';
import { File as ExpoFile } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import { useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import { Alert, Image, Platform, Pressable, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import {
  defaultAvatarForGender,
  profileImages,
  useApp,
} from '@/components/AppProvider';
import { useAuth } from '@/components/AuthProvider';
import { Header, imageFor, Shell } from '@/components/ui';
import { useColors } from '@/hooks/useColors';
import { applyConfirmedProfilePhoto } from '@/utils/profile-photo-state';

const photoMimeTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;
type PhotoMimeType = (typeof photoMimeTypes)[number];
type PendingPhoto = {
  file: Blob;
  mimeType: PhotoMimeType;
  previewUri: string;
};
const maxPhotoBytes = 5 * 1024 * 1024;

function isPhotoMimeType(value: string): value is PhotoMimeType {
  return photoMimeTypes.includes(value as PhotoMimeType);
}

async function fileToBase64(file: Blob): Promise<string> {
  const localFile = file as Blob & { base64?: () => Promise<string> };
  if (typeof localFile.base64 === 'function') {
    return localFile.base64();
  }

  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('The selected photo could not be read.'));
    reader.onload = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('The selected photo could not be read.'));
        return;
      }
      const separator = reader.result.indexOf(',');
      if (separator < 0) {
        reject(new Error('The selected photo could not be encoded.'));
        return;
      }
      resolve(reader.result.slice(separator + 1));
    };
    reader.readAsDataURL(file);
  });
}

export default function ProfilePhotosScreen() {
  const colors = useColors();
  const { width: windowWidth } = useWindowDimensions();
  const queryClient = useQueryClient();
  const { account, confirmProfilePhoto } = useAuth();
  const { markProfileUpdated } = useApp();
  const [uploadingPhoto, setUploadingPhoto] = useState(false);
  const [pendingPhoto, setPendingPhoto] = useState<PendingPhoto | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const webPreviewUri = useRef<string | null>(null);
  const contentWidth = Math.min(Math.max(0, windowWidth - 36), 720);

  useEffect(
    () => () => {
      if (webPreviewUri.current) {
        URL.revokeObjectURL(webPreviewUri.current);
      }
    },
    [],
  );

  const stagePhoto = (
    file: Blob,
    mimeType: string,
    previewUri: string,
    webPreview = false,
  ) => {
    setPhotoError(null);
    if (!isPhotoMimeType(mimeType)) {
      if (webPreview) URL.revokeObjectURL(previewUri);
      setPhotoError('Choose a JPEG, PNG, or WebP image.');
      return;
    }
    if (file.size > maxPhotoBytes) {
      if (webPreview) URL.revokeObjectURL(previewUri);
      setPhotoError('The image must be 5 MB or smaller.');
      return;
    }

    if (webPreviewUri.current) {
      URL.revokeObjectURL(webPreviewUri.current);
    }
    webPreviewUri.current = webPreview ? previewUri : null;
    setPendingPhoto({ file, mimeType, previewUri });
  };

  const discardPendingPhoto = () => {
    if (webPreviewUri.current) {
      URL.revokeObjectURL(webPreviewUri.current);
      webPreviewUri.current = null;
    }
    setPendingPhoto(null);
    setPhotoError(null);
  };

  const uploadPhoto = async () => {
    if (!pendingPhoto || uploadingPhoto) return;
    setUploadingPhoto(true);
    try {
      const base64 = await fileToBase64(pendingPhoto.file);
      const uploaded = await uploadCurrentUserPhoto({
        mimeType: pendingPhoto.mimeType,
        base64,
      });

      confirmProfilePhoto(uploaded.photoUrl);
      queryClient.setQueryData<CurrentUserResponse>(
        getGetCurrentUserQueryKey(),
        (current) => applyConfirmedProfilePhoto(current ?? account, uploaded.photoUrl),
      );
      await markProfileUpdated();
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: getGetCurrentUserQueryKey(),
        }),
        queryClient.invalidateQueries({ queryKey: getGetConnectionsQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetDiscoveryQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetIncomingLikesQueryKey() }),
        queryClient.invalidateQueries({ queryKey: getGetNotificationsQueryKey() }),
      ]);
      discardPendingPhoto();
      Alert.alert(
        'Photo saved',
        'Your photo is saved to your account and visible to other people across devices.',
      );
      router.back();
    } catch (error) {
      setPhotoError(
        error instanceof Error ? error.message : 'The photo could not be uploaded.',
      );
    } finally {
      setUploadingPhoto(false);
    }
  };

  const chooseFile = async () => {
    setPhotoError(null);
    if (Platform.OS === 'web') {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = 'image/jpeg,image/png,image/webp';
      input.onchange = () => {
        const file = input.files?.[0];
        if (file) {
          stagePhoto(file, file.type, URL.createObjectURL(file), true);
        }
      };
      input.click();
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      preferredAssetRepresentationMode: ImagePicker.UIImagePickerPreferredAssetRepresentationMode.Compatible,
      quality: 0.9,
    });
    if (result.canceled || !result.assets[0]) return;

    const asset = result.assets[0];
    const extension = asset.fileName?.split('.').pop()?.toLowerCase();
    const mimeType =
      asset.mimeType ??
      (extension === 'jpg' || extension === 'jpeg'
        ? 'image/jpeg'
        : extension === 'png'
          ? 'image/png'
          : extension === 'webp'
            ? 'image/webp'
            : '');
    if (asset.fileSize && asset.fileSize > 5 * 1024 * 1024) {
      setPhotoError('The image must be 5 MB or smaller.');
      return;
    }
    if (!isPhotoMimeType(mimeType)) {
      setPhotoError('Choose a JPEG, PNG, or WebP image.');
      return;
    }

    const file = new ExpoFile(asset.uri);
    stagePhoto(file, mimeType, asset.uri);
  };

  return (
    <Shell>
      <Header title="Profile photo" back />
      <Text style={[styles.notice, { color: colors.mutedForeground }]}>
        Your default avatar is selected automatically from your gender setting.
        You can upload a photo after reviewing it here.
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Choose a photo from your device"
        disabled={uploadingPhoto}
        onPress={() => void chooseFile()}
        style={[
          styles.uploadButton,
          { borderColor: colors.border, backgroundColor: colors.card },
        ]}
        testID="profile-photo-upload"
      >
        <Feather
          name="image"
          size={18}
          color={colors.primary}
        />
        <Text style={[styles.uploadLabel, { color: colors.foreground }]}>
          {pendingPhoto ? 'Choose a different photo' : 'Choose a photo'}
        </Text>
      </Pressable>
      {pendingPhoto ? (
        <View style={[styles.reviewCard, { width: contentWidth, backgroundColor: colors.card, borderColor: colors.border }]}>
          <Image
            source={{ uri: pendingPhoto.previewUri }}
            resizeMode="cover"
            style={styles.reviewImage}
          />
          <View style={styles.reviewCopy}>
            <Text style={[styles.reviewTitle, { color: colors.foreground }]}>
              Review before uploading
            </Text>
            <Text style={[styles.notice, { color: colors.mutedForeground }]}>
              This photo will be shared on your profile. Change it if it is not the one you want.
            </Text>
          </View>
          <View style={styles.reviewActions}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Choose a different photo"
              disabled={uploadingPhoto}
              onPress={() => void chooseFile()}
              style={[styles.actionButton, styles.secondaryAction, { borderColor: colors.border }]}
              testID="profile-photo-change"
            >
              <Feather name="refresh-cw" size={16} color={colors.foreground} />
              <Text style={[styles.actionLabel, { color: colors.foreground }]}>Change</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={uploadingPhoto ? 'Uploading photo' : 'Upload this photo'}
              accessibilityState={{ disabled: uploadingPhoto }}
              disabled={uploadingPhoto}
              onPress={() => void uploadPhoto()}
              style={[styles.actionButton, { backgroundColor: colors.primary, opacity: uploadingPhoto ? 0.65 : 1 }]}
              testID="profile-photo-submit"
            >
              <Feather name={uploadingPhoto ? 'loader' : 'upload'} size={16} color={colors.primaryForeground} />
              <Text style={[styles.actionLabel, { color: colors.primaryForeground }]}>
                {uploadingPhoto ? 'Uploading…' : 'Upload photo'}
              </Text>
            </Pressable>
          </View>
          {photoError ? (
            <Text accessibilityRole="alert" style={[styles.error, { color: colors.primary }]}>
              {photoError}
            </Text>
          ) : null}
          {!uploadingPhoto ? (
            <Pressable
              accessibilityRole="button"
              onPress={discardPendingPhoto}
              style={styles.discardButton}
              testID="profile-photo-cancel"
            >
              <Text style={[styles.discardLabel, { color: colors.mutedForeground }]}>Cancel review</Text>
            </Pressable>
          ) : null}
        </View>
      ) : (
        <View style={[styles.currentPhoto, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <Image
            source={
              account?.profile?.photoUrl
                ? imageFor(account.profile.photoUrl)
                : profileImages[defaultAvatarForGender(account?.profile?.gender)]
            }
            resizeMode="cover"
            style={styles.currentPhotoImage}
          />
          <View style={styles.currentPhotoCopy}>
            <Text style={[styles.uploadLabel, { color: colors.foreground }]}>
              {account?.profile?.photoUrl ? 'Your current photo' : 'Your automatic avatar'}
            </Text>
            <Text style={[styles.notice, { color: colors.mutedForeground }]}>
              {account?.profile?.photoUrl
                ? 'This photo is saved to your account and visible across devices.'
                : 'This avatar follows your gender setting. If gender is unset, the female default is used.'}
            </Text>
          </View>
        </View>
      )}
      <Text style={[styles.storageNote, { color: colors.mutedForeground }]}>
        Uploaded photos are saved to your profile and sync across devices. They are not submitted until you confirm.
      </Text>
      {!pendingPhoto && photoError ? (
        <Text accessibilityRole="alert" style={[styles.error, { color: colors.primary }]}>
          {photoError}
        </Text>
      ) : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  notice: { fontFamily: 'Inter_400Regular', fontSize: 13, lineHeight: 19, marginBottom: 18 },
  uploadButton: { alignSelf: 'flex-start', borderWidth: 1, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', gap: 9, marginBottom: 12 },
  uploadLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  currentPhoto: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12, padding: 12, borderWidth: 1, borderRadius: 18 },
  currentPhotoImage: { width: 76, height: 76, borderRadius: 18 },
  currentPhotoCopy: { flex: 1 },
  storageNote: { fontFamily: 'Inter_400Regular', fontSize: 12, lineHeight: 17, marginBottom: 12 },
  error: { fontFamily: 'Inter_500Medium', fontSize: 13, lineHeight: 18, marginBottom: 12 },
  reviewCard: { alignSelf: 'center', borderWidth: 1, borderRadius: 20, padding: 12, marginBottom: 12 },
  reviewImage: { width: '100%', aspectRatio: 0.82, borderRadius: 14 },
  reviewCopy: { paddingTop: 14 },
  reviewTitle: { fontFamily: 'Inter_700Bold', fontSize: 18, marginBottom: 6 },
  reviewActions: { flexDirection: 'row', gap: 10, marginTop: 2 },
  actionButton: { flex: 1, minHeight: 48, borderRadius: 14, paddingHorizontal: 10, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  secondaryAction: { borderWidth: 1 },
  actionLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  discardButton: { alignSelf: 'center', padding: 12, marginTop: 4 },
  discardLabel: { fontFamily: 'Inter_500Medium', fontSize: 13 },
});
