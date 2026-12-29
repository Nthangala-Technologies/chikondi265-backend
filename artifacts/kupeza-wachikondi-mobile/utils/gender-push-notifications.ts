import {
  registerCurrentUserPushToken,
  removeCurrentUserPushToken,
} from "@workspace/api-client-react";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

const storedPushTokenKey = "kupeza.push.expo-token";

function expoProjectId(): string | null {
  const id =
    Constants.easConfig?.projectId ??
    Constants.expoConfig?.extra?.eas?.projectId ??
    process.env.EXPO_PUBLIC_EAS_PROJECT_ID;
  return typeof id === "string" && id.length > 0 ? id : null;
}

export async function registerForGenderPushReminder(
  requestPermission: boolean,
): Promise<void> {
  if (Platform.OS !== "ios" && Platform.OS !== "android") return;
  const projectId = expoProjectId();
  if (!projectId) {
    if (__DEV__ && requestPermission) {
      console.warn(
        "[push] Set EXPO_PUBLIC_EAS_PROJECT_ID to enable push reminders.",
      );
    }
    return;
  }

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync("default", {
      name: "Default",
      importance: Notifications.AndroidImportance.HIGH,
      sound: null,
    });
  }

  let permissions = await Notifications.getPermissionsAsync();
  if (!permissions.granted && requestPermission) {
    permissions = await Notifications.requestPermissionsAsync();
  }
  if (!permissions.granted) {
    await unregisterGenderPushReminder();
    return;
  }

  const expoPushToken = (
    await Notifications.getExpoPushTokenAsync({ projectId })
  ).data;
  const platform = Platform.OS;
  if (platform !== "ios" && platform !== "android") return;

  await registerCurrentUserPushToken({ expoPushToken, platform });
  await SecureStore.setItemAsync(storedPushTokenKey, expoPushToken);
}

export async function unregisterGenderPushReminder(): Promise<void> {
  const expoPushToken = await SecureStore.getItemAsync(storedPushTokenKey);
  if (!expoPushToken) return;
  await removeCurrentUserPushToken({ expoPushToken });
  await SecureStore.deleteItemAsync(storedPushTokenKey);
}
