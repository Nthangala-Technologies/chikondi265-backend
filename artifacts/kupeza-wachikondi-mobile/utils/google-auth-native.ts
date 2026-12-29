import {
  GoogleSignin,
  isSuccessResponse,
} from "@react-native-google-signin/google-signin";

let configuredWebClientId: string | null = null;

export async function requestGoogleServerAuthCode(
  webClientId: string,
): Promise<string | null> {
  if (configuredWebClientId !== webClientId) {
    GoogleSignin.configure({
      webClientId,
      offlineAccess: true,
      scopes: ["openid", "profile", "email"],
    });
    configuredWebClientId = webClientId;
  }

  await GoogleSignin.hasPlayServices({
    showPlayServicesUpdateDialog: true,
  });
  const response = await GoogleSignin.signIn();
  if (!isSuccessResponse(response)) return null;

  const serverAuthCode = response.data.serverAuthCode;
  if (!serverAuthCode) {
    throw new Error(
      "Google did not return a server sign-in code. Check the Web client configuration.",
    );
  }
  return serverAuthCode;
}
