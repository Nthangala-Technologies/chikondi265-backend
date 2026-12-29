import type { CurrentUserResponse } from '@workspace/api-client-react';

const photoCompletenessMessages = [
  'Someone might want to see your picture',
  'Add a photo to stand out',
] as const;

const otherCompletenessMessages = [
  'A complete profile gets more matches',
] as const;

export function applyConfirmedProfilePhoto(
  account: CurrentUserResponse | null | undefined,
  photoUrl: string | null | undefined,
): CurrentUserResponse | undefined {
  if (!account?.profile || !photoUrl) return account ?? undefined;
  return {
    ...account,
    profile: {
      ...account.profile,
      hasPhoto: true,
      photoUrl,
    },
  };
}

export function getProfileCompletenessMessages(
  hasPhoto: boolean,
): readonly string[] {
  return hasPhoto ? otherCompletenessMessages : photoCompletenessMessages;
}

export function shouldClearPromptAfterPhotoUpload(
  previousHasPhoto: boolean,
  currentHasPhoto: boolean,
): boolean {
  return !previousHasPhoto && currentHasPhoto;
}
