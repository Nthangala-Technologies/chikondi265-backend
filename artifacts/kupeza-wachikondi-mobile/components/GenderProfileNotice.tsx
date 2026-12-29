import Feather from "@expo/vector-icons/Feather";
import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { router, usePathname } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAuth } from "@/components/AuthProvider";
import { useColors } from "@/hooks/useColors";

export function GenderProfileNotice() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const { account, status } = useAuth();
  const gender = account?.profile?.gender;
  const needsGender = gender !== "male" && gender !== "female";

  if (
    status !== "signed-in" ||
    !needsGender ||
    pathname === "/profile-edit" ||
    pathname === "/password-change"
  ) {
    return null;
  }

  return (
    <View
      accessibilityRole="alert"
      style={[
        styles.banner,
        {
          top: insets.top + 10,
          backgroundColor: colors.primaryContainer,
          borderColor: colors.border,
        },
      ]}
      testID="gender-required-notice"
    >
      <Feather name="alert-circle" size={20} color={colors.primary} />
      <View style={styles.copy}>
        <Text style={[styles.title, { color: colors.onPrimaryContainer }]}>
          Complete your profile
        </Text>
        <Text style={[styles.message, { color: colors.onPrimaryContainer }]}>
          Choose Male or Female so your profile can appear to others.
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Set your gender in Edit Profile"
        onPress={() => router.push("/profile-edit")}
        style={({ pressed }) => [
          styles.action,
          { opacity: pressed ? 0.72 : 1 },
        ]}
        testID="button-set-profile-gender"
      >
        <Text style={[styles.actionText, { color: colors.primary }]}>
          Fix
        </Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 50,
    minHeight: 74,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderRadius: 18,
  },
  copy: { flex: 1, gap: 2 },
  title: { fontFamily: "Inter_700Bold", fontSize: 13 },
  message: { fontSize: 12, lineHeight: 16 },
  action: {
    minWidth: 42,
    minHeight: 40,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
  },
  actionText: { fontFamily: "Inter_700Bold", fontSize: 13 },
});
