export type GoogleOAuthClientIds = {
  web?: string;
  android?: string;
  ios?: string;
};

export function resolveGoogleClientId(
  platform: string,
  appOwnership: string | null,
  clientIds: GoogleOAuthClientIds,
): string {
  if (platform === "web" || appOwnership === "expo") {
    return clientIds.web?.trim() ?? "";
  }
  if (platform === "android") {
    return clientIds.android?.trim() ?? "";
  }
  if (platform === "ios") {
    return clientIds.ios?.trim() ?? "";
  }
  return "";
}

export function googleSignInBlockMessage(
  appOwnership: string | null,
  clientId: string,
): string | null {
  if (appOwnership === "expo") {
    return "Google sign-in needs the installed app build because Expo Go cannot return to the app scheme. Use email or phone sign-in in Expo Go.";
  }
  if (!clientId) {
    return "Google sign-in is not configured for this app build yet. Use email or phone sign-in.";
  }
  return null;
}
