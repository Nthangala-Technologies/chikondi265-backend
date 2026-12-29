import { router } from "expo-router";
import type { GoogleSignInInput } from "@workspace/api-client-react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as AuthSession from "expo-auth-session";
import Constants from "expo-constants";
import * as Crypto from "expo-crypto";
import * as WebBrowser from "expo-web-browser";
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import Feather from "@expo/vector-icons/Feather";
import FontAwesome from "@expo/vector-icons/FontAwesome";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { profileImages } from "@/components/AppProvider";
import { ForgotPasswordSupportModal } from "@/components/ForgotPasswordSupportModal";
import { AnimatedDatePickerField } from "@/components/AnimatedDatePickerField";
import { AnimatedDistrictPickerField } from "@/components/AnimatedDistrictPickerField";
import { IntentionPicker } from "@/components/IntentionPicker";
import { KeyboardAwareScrollViewCompat } from "@/components/KeyboardAwareScrollViewCompat";
import { useAuth } from "@/components/AuthProvider";
import { Button, Chip } from "@/components/ui";
import { useColors } from "@/hooks/useColors";
import {
  googleSignInBlockMessage,
  resolveGoogleClientId,
} from "@/utils/google-auth-config";
import type { Intention } from "@/utils/intentions";

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_SIGN_IN_ENABLED = true;

type AuthStep = "welcome" | "login" | "register" | "google-profile";
type PendingGoogleProfile =
  | {
      method: "web";
      idToken: string;
      nonce: string;
      email: string;
    }
  | {
      method: "android";
      registrationToken: string;
      email: string;
    };
type LoginAttemptState = {
  failedAttempts: number;
  lockedUntil: number;
};

const loginAttemptStorageKey = "kupeza.auth.login-attempts";
const loginAttemptLimit = 3;
const loginLockoutDurationMs = 60_000;
const emptyLoginAttemptState: LoginAttemptState = {
  failedAttempts: 0,
  lockedUntil: 0,
};

function parseLoginAttemptState(raw: string | null): LoginAttemptState {
  if (raw === null) return emptyLoginAttemptState;
  const parsed: unknown = JSON.parse(raw);
  if (!parsed || typeof parsed !== "object") {
    throw new Error("Stored login attempt state is invalid.");
  }
  const state = parsed as Partial<LoginAttemptState>;
  if (
    !Number.isInteger(state.failedAttempts) ||
    (state.failedAttempts ?? -1) < 0 ||
    (state.failedAttempts ?? 0) > loginAttemptLimit ||
    !Number.isFinite(state.lockedUntil) ||
    (state.lockedUntil ?? -1) < 0 ||
    ((state.failedAttempts ?? 0) >= loginAttemptLimit) !==
      ((state.lockedUntil ?? 0) > 0)
  ) {
    throw new Error("Stored login attempt state is invalid.");
  }
  return {
    failedAttempts: state.failedAttempts!,
    lockedUntil: state.lockedUntil!,
  };
}

function validateName(value: string, label: string): string | undefined {
  const normalized = value.trim();
  if (!normalized) return `${label} is required.`;
  if (normalized.length > 50) return `${label} must be 50 characters or fewer.`;
  if (/\d/.test(normalized)) return `${label} cannot include numbers.`;
  return undefined;
}

function validatePassword(value: string): string | undefined {
  if (value.length < 8) return "Use at least 8 characters.";
  if (!/[A-Z]/.test(value)) return "Add an uppercase letter.";
  if (!/[a-z]/.test(value)) return "Add a lowercase letter.";
  if (!/[0-9]/.test(value)) return "Add a number.";
  if (!/[^A-Za-z0-9]/.test(value)) return "Add a symbol.";
  return undefined;
}

function getPasswordStrength(value: string): {
  score: number;
  label: string;
  color: string;
} {
  if (!value) return { score: 0, label: "", color: "transparent" };
  let score = 0;
  if (value.length >= 8) score += 1;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score += 1;
  if (/[0-9]/.test(value)) score += 1;
  if (/[^A-Za-z0-9]/.test(value)) score += 1;

  if (score <= 1) return { score: 1, label: "Weak", color: "#F27888" };
  if (score === 2) return { score: 2, label: "Fair", color: "#F5C86F" };
  if (score === 3) return { score: 3, label: "Good", color: "#FF9BD0" };
  return { score: 4, label: "Strong", color: "#7CE5B5" };
}

export default function WelcomeScreen() {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const auth = useAuth();
  const [step, setStep] = useState<AuthStep>("welcome");
  const [forgotPasswordOpen, setForgotPasswordOpen] = useState(false);
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPasswords, setShowPasswords] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [registrationAttempted, setRegistrationAttempted] = useState(false);
  const [birthDate, setBirthDate] = useState("");
  const [city, setCity] = useState("");
  const [intention, setIntention] = useState<Intention | "">("");
  const [gender, setGender] = useState<"male" | "female" | "unspecified" | "">("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loginAttempts, setLoginAttempts] = useState<LoginAttemptState>(
    emptyLoginAttemptState,
  );
  const [loginAttemptsReady, setLoginAttemptsReady] = useState(false);
  const [loginGuardError, setLoginGuardError] = useState<string | null>(null);
  const [clock, setClock] = useState(() => Date.now());
  const [googleNonce, setGoogleNonce] = useState(() => Crypto.randomUUID());
  const [googleProfile, setGoogleProfile] =
    useState<PendingGoogleProfile | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  const loginRequestInFlight = useRef(false);
  const googleRequestInFlight = useRef(false);
  const lockoutResetInFlight = useRef(0);

  const googleClientId = resolveGoogleClientId(Platform.OS, Constants.appOwnership, {
    web: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
    android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  });
  const googleWebClientId =
    process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() ?? "";
  const googleRedirectUri = useMemo(
    () =>
      AuthSession.makeRedirectUri({
        scheme: "chikondi265",
        path: "auth/google",
      }),
    [],
  );
  const [googleRequest, , promptGoogleAsync] = AuthSession.useAuthRequest(
    {
      clientId: googleClientId,
      responseType: AuthSession.ResponseType.IdToken,
      redirectUri: googleRedirectUri,
      usePKCE: false,
      scopes: ["openid", "profile", "email"],
      extraParams: {
        nonce: googleNonce,
        prompt: "select_account",
      },
    },
    {
      authorizationEndpoint: "https://accounts.google.com/o/oauth2/v2/auth",
    },
  );

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        let saved = parseLoginAttemptState(
          await AsyncStorage.getItem(loginAttemptStorageKey),
        );
        if (saved.lockedUntil > 0 && saved.lockedUntil <= Date.now()) {
          saved = emptyLoginAttemptState;
          await AsyncStorage.setItem(
            loginAttemptStorageKey,
            JSON.stringify(saved),
          );
        }
        if (active) setLoginAttempts(saved);
      } catch {
        if (active) {
          setLoginGuardError(
            "We couldn't load sign-in protection on this device. Please reopen the app before trying again.",
          );
        }
      } finally {
        if (active) setLoginAttemptsReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loginAttempts.lockedUntil) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [loginAttempts.lockedUntil]);

  useEffect(() => {
    const lockedUntil = loginAttempts.lockedUntil;
    if (
      !lockedUntil ||
      clock < lockedUntil ||
      lockoutResetInFlight.current === lockedUntil
    ) {
      return;
    }

    lockoutResetInFlight.current = lockedUntil;
    void AsyncStorage.setItem(
      loginAttemptStorageKey,
      JSON.stringify(emptyLoginAttemptState),
    )
      .then(() => {
        setLoginAttempts((current) =>
          current.lockedUntil === lockedUntil
            ? emptyLoginAttemptState
            : current,
        );
        lockoutResetInFlight.current = 0;
      })
      .catch(() => {
        setLoginGuardError(
          "We couldn't update sign-in protection on this device. Please reopen the app before trying again.",
        );
      });
  }, [clock, loginAttempts.lockedUntil]);

  useEffect(() => {
    if (auth.status === "signed-in") {
      router.replace(
        auth.account?.requiresPasswordChange
          ? "/password-change"
          : "/(tabs)",
      );
    }
  }, [auth.account?.requiresPasswordChange, auth.status]);

  const isRegistering = step === "register";
  const isGoogleProfile = step === "google-profile";
  const isProfileForm = isRegistering || isGoogleProfile;
  const isLoggingIn = step === "login";
  const firstNameError = registrationAttempted
    ? validateName(firstName, "Name")
    : undefined;
  const lastNameError = registrationAttempted
    ? validateName(lastName, "Surname")
    : undefined;
  const passwordError = registrationAttempted
    ? validatePassword(password)
    : undefined;
  const confirmPasswordError =
    registrationAttempted && confirmPassword !== password
      ? "Passwords do not match."
      : undefined;
  const intentionError =
    registrationAttempted && !intention
      ? "Choose what you're looking for."
      : undefined;
  const passwordStrength = getPasswordStrength(password);

  async function continueGoogleSignIn(input: GoogleSignInInput) {
    const result = await auth.googleSignIn(input);
    if ("needsProfile" in result) {
      if ("serverAuthCode" in input) {
        if (!result.registrationToken) {
          throw new Error("Google profile setup expired. Please start again.");
        }
        setGoogleProfile({
          method: "android",
          registrationToken: result.registrationToken,
          email: result.email,
        });
      } else if ("idToken" in input) {
        setGoogleProfile({
          method: "web",
          idToken: input.idToken,
          nonce: input.nonce,
          email: result.email,
        });
      } else {
        throw new Error("Google profile setup expired. Please start again.");
      }
      setFirstName(result.firstName);
      setLastName(result.lastName);
      setBirthDate("");
      setCity("");
      setIntention("");
      setGender("");
      setRegistrationAttempted(false);
      setStep("google-profile");
      return false;
    }

    setGoogleProfile(null);
    return true;
  }

  async function startGoogleSignIn() {
    if (googleRequestInFlight.current) return;
    const blockMessage = googleSignInBlockMessage(
      Constants.appOwnership,
      googleClientId,
    );
    if (blockMessage) {
      setError(blockMessage);
      return;
    }
    if (!googleRequest) {
      setError("Google sign-in is getting ready. Please try again.");
      return;
    }

    googleRequestInFlight.current = true;
    setGoogleBusy(true);
    setError(null);
    const requestNonce = googleNonce;
    try {
      if (Platform.OS === "android") {
        if (!googleWebClientId) {
          throw new Error(
            "Google sign-in is not configured for this app build yet. Use email or phone sign-in.",
          );
        }
        const { requestGoogleServerAuthCode } =
          await import("@/utils/google-auth-native");
        const serverAuthCode =
          await requestGoogleServerAuthCode(googleWebClientId);
        if (!serverAuthCode) return;
        loginRequestInFlight.current = true;
        setBusy(true);
        await continueGoogleSignIn({ serverAuthCode });
      } else if (Platform.OS === "web") {
        const result = await promptGoogleAsync();
        setGoogleNonce(Crypto.randomUUID());
        if (result.type === "cancel" || result.type === "dismiss") return;
        if (
          result.type !== "success" ||
          typeof result.params.id_token !== "string"
        ) {
          throw new Error(
            "Google sign-in did not return a verified sign-in token.",
          );
        }

        loginRequestInFlight.current = true;
        setBusy(true);
        await continueGoogleSignIn({
          idToken: result.params.id_token,
          nonce: requestNonce,
        });
      } else {
        throw new Error("Google sign-in is not available on this platform.");
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "We couldn't complete Google sign-in. Please try again.",
      );
    } finally {
      setBusy(false);
      loginRequestInFlight.current = false;
      setGoogleBusy(false);
      googleRequestInFlight.current = false;
    }
  }

  async function submit() {
    if (loginRequestInFlight.current || googleRequestInFlight.current) return;
    if (isLoggingIn) {
      if (!loginAttemptsReady || loginGuardError) {
        setError(
          loginGuardError ??
            "Sign-in protection is loading. Please wait a moment.",
        );
        return;
      }
      if (loginAttempts.lockedUntil > 0) {
        const seconds = Math.max(
          1,
          Math.ceil((loginAttempts.lockedUntil - Date.now()) / 1000),
        );
        setError(`Sign-in is paused. Please wait ${seconds} seconds.`);
        return;
      }
    }
    setError(null);
    const invalidProfile =
      isProfileForm &&
      (Boolean(validateName(firstName, "Name")) ||
        Boolean(validateName(lastName, "Surname")) ||
        !birthDate ||
        !city ||
        !intention ||
        !gender ||
        (isRegistering &&
          (Boolean(validatePassword(password)) ||
            !confirmPassword ||
            confirmPassword !== password)));
    if (invalidProfile) {
      setRegistrationAttempted(true);
      if (!birthDate || !city || !intention || !gender) {
        setError("Complete your date of birth, district, gender, and what you're looking for.");
      }
      return;
    }
    loginRequestInFlight.current = true;
    setBusy(true);
    try {
      if (isGoogleProfile) {
        if (!googleProfile) {
          throw new Error("Google sign-in expired. Please start again.");
        }
        const selectedIntention = intention;
        if (!selectedIntention || !gender) {
          setRegistrationAttempted(true);
          return;
        }
        const profile = {
          firstName: firstName.trim(),
          lastName: lastName.trim(),
          birthDate,
          city,
          gender,
          intention: selectedIntention,
        };
        const result =
          googleProfile.method === "android"
            ? await auth.googleSignIn({
                registrationToken: googleProfile.registrationToken,
                profile,
              })
            : await auth.googleSignIn({
                idToken: googleProfile.idToken,
                nonce: googleProfile.nonce,
                profile,
              });
        if ("needsProfile" in result) {
          throw new Error("Please complete the required profile details.");
        }
        setGoogleProfile(null);
      } else if (isRegistering) {
        const selectedIntention = intention;
        if (!selectedIntention || !gender) {
          setRegistrationAttempted(true);
          return;
        }
        await auth.register({
          identifier,
          password,
          profile: {
            firstName: firstName.trim(),
            lastName: lastName.trim(),
            birthDate,
            city,
            gender,
            intention: selectedIntention,
          },
        });
      } else {
        await auth.login({ identifier, password });
      }
    } catch (reason) {
      setError(
        reason instanceof Error
          ? reason.message
          : "We couldn't complete that request. Please try again.",
      );
      if (isLoggingIn) {
        const failedAttempts = loginAttempts.failedAttempts + 1;
        const next: LoginAttemptState = {
          failedAttempts,
          lockedUntil:
            failedAttempts >= loginAttemptLimit
              ? Date.now() + loginLockoutDurationMs
              : 0,
        };
        try {
          await AsyncStorage.setItem(
            loginAttemptStorageKey,
            JSON.stringify(next),
          );
          setLoginAttempts(next);
          if (next.lockedUntil) setClock(Date.now());
        } catch {
          const message =
            "We couldn't save sign-in protection on this device. Sign-in is paused until the app is reopened.";
          setLoginGuardError(message);
          setError(message);
        }
      }
    } finally {
      setBusy(false);
      loginRequestInFlight.current = false;
    }
  }

  const topPad = Platform.OS === "web" ? 67 : Math.max(insets.top + 16, 32);
  const bottomPad = Platform.OS === "web" ? 34 : Math.max(insets.bottom + 24, 32);

  if (auth.status === "checking") {
    return (
      <View style={styles.loading}>
        <Image source={profileImages.logo} resizeMode="contain" style={styles.loadingLogo} />
        <Text style={[styles.loadingText, { color: colors.onGradientMuted }]}>
          Checking your session…
        </Text>
      </View>
    );
  }

  if (auth.status === "session-unavailable") {
    return (
      <View style={styles.sessionRecovery}>
        <Image
          source={profileImages.logo}
          resizeMode="contain"
          style={styles.loadingLogo}
        />
        <Text style={[styles.recoveryTitle, { color: colors.onGradient }]}>
          Your saved sign-in is still here
        </Text>
        <Text style={[styles.loadingText, { color: colors.onGradientMuted, textAlign: "center" }]}>
          {auth.sessionNotice}
        </Text>
        <View style={styles.recoveryButtonWrap}>
          <Button
            onPress={() => void auth.retrySessionRestore()}
            testID="button-retry-session"
          >
            Try again
          </Button>
        </View>
        <Pressable
          accessibilityRole="button"
          onPress={() => void auth.logout().catch(() => undefined)}
          style={({ pressed }) => [styles.switchMode, pressed && { opacity: 0.72 }]}
        >
          <Text style={[styles.switchLabel, { color: colors.accent }]}>
            Sign in with another account
          </Text>
        </Pressable>
      </View>
    );
  }

  if (step === "welcome") {
    return (
      <View style={[styles.welcomeRoot, { paddingTop: topPad, paddingBottom: bottomPad }]}>
        <View style={styles.welcomeHeader}>
          <Image source={profileImages.logo} resizeMode="contain" style={styles.welcomeLogo} />
        </View>

        <View style={styles.welcomeHero}>
          <View style={styles.heroPortraitStack}>
            <Image
              source={require("@/assets/images/profile-generated-woman-1.jpg")}
              resizeMode="cover"
              style={[styles.heroPortrait, styles.heroPortraitLeft]}
              accessibilityLabel="Portrait of a woman"
            />
            <Image
              source={require("@/assets/images/profile-generated-man-1.jpg")}
              resizeMode="cover"
              style={[styles.heroPortrait, styles.heroPortraitRight]}
              accessibilityLabel="Portrait of a man"
            />
            <View style={[styles.heroHeartBadge, { backgroundColor: colors.accent }]}>
              <FontAwesome name="heart" size={24} color="#FFFFFF" />
            </View>
          </View>
        </View>

        <View style={styles.welcomeBottom}>
          <Text style={[styles.welcomeHeadline, { color: colors.onGradient }]}>
            Where Matches Turn into{" "}
            <Text style={{ color: colors.accent }}>Moments</Text>
          </Text>
          <Text style={[styles.welcomeCopy, { color: colors.onGradientMuted }]}>
            Meet intentional adults across Malawi, start real conversations, and build something meaningful at your own pace.
          </Text>

          <View style={styles.welcomeCtaWrap}>
            <Button
              onPress={() => {
                setError(null);
                setStep("login");
              }}
              testID="button-get-started"
            >
              Get Start
            </Button>
          </View>

          <Pressable
            accessibilityRole="button"
            onPress={() => {
              setError(null);
              setRegistrationAttempted(false);
              setStep("register");
            }}
            style={({ pressed }) => [styles.switchMode, pressed && { opacity: 0.72 }]}
            testID="button-welcome-register"
          >
            <Text style={[styles.switchPrompt, { color: colors.onGradientMuted }]}>
              New to Chikondi265?{" "}
              <Text style={[styles.switchLabel, { color: colors.accent }]}>
                Create an account
              </Text>
            </Text>
          </Pressable>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.authRoot}>
      <KeyboardAwareScrollViewCompat
        contentContainerStyle={[
          styles.page,
          { paddingTop: topPad, paddingBottom: bottomPad },
        ]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={36}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.authTopRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isGoogleProfile ? "Back to sign in" : "Back to welcome"}
            onPress={() => {
              setError(null);
              if (isGoogleProfile) {
                setGoogleProfile(null);
                setStep("login");
              } else {
                setStep("welcome");
              }
            }}
            style={({ pressed }) => [
              styles.backPill,
              {
                backgroundColor: colors.glassSurface,
                borderColor: colors.glassBorder,
                opacity: pressed ? 0.72 : 1,
              },
            ]}
            testID="button-auth-back"
          >
            <Feather name="arrow-left" size={18} color={colors.onGradient} />
          </Pressable>
          <View style={styles.authLogoWrap}>
            <Image source={profileImages.logo} resizeMode="contain" style={styles.authLogo} />
          </View>
          <View style={styles.backPillSpacer} />
        </View>

        <Text style={[styles.title, { color: colors.onGradient }]}>
          {isGoogleProfile
            ? "Complete your profile"
            : isRegistering
              ? "Create an account"
              : "Welcome back !"}
        </Text>
        <Text style={[styles.subtitle, { color: colors.onGradientMuted }]}>
          {isGoogleProfile
            ? "Add a few details to finish setting up your account."
            : isRegistering
              ? "Start with a secure account and an adult profile."
              : "Sign in to continue meeting people who want something intentional."}
        </Text>

        <View
          style={[
            styles.form,
            {
              backgroundColor: colors.glassSurface,
              borderColor: colors.glassBorder,
            },
          ]}
        >
          {isGoogleProfile && googleProfile ? (
            <View
              style={[
                styles.googleVerifiedEmail,
                {
                  backgroundColor: colors.glassSurface,
                  borderColor: colors.glassBorder,
                },
              ]}
            >
              <Feather name="check-circle" size={17} color={colors.accent} />
              <Text style={[styles.googleVerifiedEmailText, { color: colors.onGradient }]}>
                Verified Google email: {googleProfile.email}
              </Text>
            </View>
          ) : null}

          {isProfileForm && (
            <>
              <Field
                label="Name"
                icon="user"
                value={firstName}
                onChangeText={setFirstName}
                placeholder="Your first name"
                autoCapitalize="words"
                testID="input-registration-first-name"
                error={firstNameError}
              />
              <Field
                label="Surname"
                icon="user"
                value={lastName}
                onChangeText={setLastName}
                placeholder="Your surname"
                autoCapitalize="words"
                testID="input-registration-last-name"
                error={lastNameError}
              />
              <AnimatedDatePickerField
                label="Date of birth"
                value={birthDate}
                onChange={setBirthDate}
                testID="input-registration-birth-date"
                appearance="glass"
              />
              <AnimatedDistrictPickerField
                label="District"
                value={city}
                onChange={setCity}
                testID="input-registration-city"
                appearance="glass"
              />
              <IntentionPicker
                label="What are you looking for?"
                value={intention}
                onChange={setIntention}
                error={intentionError}
                testID="input-registration-intention"
                appearance="glass"
              />
              <View style={styles.genderField}>
                <Text style={[styles.genderText, { color: colors.onGradient }]}>Gender</Text>
                <View style={styles.genderChoices}>
                  {(["female", "male", "unspecified"] as const).map((value) => (
                    <Chip
                      key={value}
                      label={value === "female" ? "Female" : value === "male" ? "Male" : "Unspecified"}
                      active={gender === value}
                      onPress={() => setGender(value)}
                    />
                  ))}
                </View>
                <Text style={[styles.genderText, { color: colors.onGradientMuted }]}>
                  {registrationAttempted && !gender
                    ? "Choose an option to continue."
                    : "Unspecified means no Discover cards until you change it in Edit profile."}
                </Text>
              </View>
            </>
          )}

          {!isGoogleProfile && (
            <>
              <Field
                label="Email or phone"
                icon="mail"
                value={identifier}
                onChangeText={setIdentifier}
                placeholder="you@example.com or +265…"
                keyboardType="default"
                autoCapitalize="none"
                autoComplete="email"
                testID="input-auth-email"
              />

              <Field
                label="Password"
                icon="lock"
                value={password}
                onChangeText={setPassword}
                placeholder={isRegistering ? "At least 8 characters" : "Enter your password"}
                secureTextEntry={!showPasswords}
                secureToggle={{
                  visible: showPasswords,
                  onPress: () => setShowPasswords((visible) => !visible),
                }}
                autoCapitalize="none"
                autoComplete={isRegistering ? "new-password" : "current-password"}
                testID="input-auth-password"
                error={isRegistering ? passwordError : undefined}
              />
            </>
          )}

          {isRegistering && password.length > 0 ? (
            <View style={styles.strengthWrap}>
              <View style={styles.strengthBars}>
                {[1, 2, 3, 4].map((segment) => (
                  <View
                    key={segment}
                    style={[
                      styles.strengthBar,
                      {
                        backgroundColor:
                          segment <= passwordStrength.score
                            ? passwordStrength.color
                            : colors.glassBorder,
                      },
                    ]}
                  />
                ))}
              </View>
              <Text style={[styles.strengthLabel, { color: passwordStrength.color }]}>
                {passwordStrength.label}
              </Text>
            </View>
          ) : null}

          {isRegistering && (
            <Field
              label="Confirm password"
              icon="lock"
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              placeholder="Re-enter your password"
              secureTextEntry={!showPasswords}
              autoCapitalize="none"
              autoComplete="new-password"
              testID="input-auth-confirm-password"
              error={confirmPasswordError}
            />
          )}

          {isLoggingIn && (
            <View style={styles.rememberRow}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: rememberMe }}
                onPress={() => setRememberMe((current) => !current)}
                style={({ pressed }) => [styles.rememberToggle, pressed && { opacity: 0.75 }]}
                testID="checkbox-remember-me"
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      borderColor: rememberMe ? colors.accent : colors.glassBorder,
                      backgroundColor: rememberMe ? colors.accent : "transparent",
                    },
                  ]}
                >
                  {rememberMe ? <Feather name="check" size={12} color="#FFFFFF" /> : null}
                </View>
                <Text style={[styles.rememberLabel, { color: colors.onGradientMuted }]}>
                  Remember me
                </Text>
              </Pressable>

              <Pressable
                accessibilityRole="button"
                onPress={() => setForgotPasswordOpen(true)}
                style={({ pressed }) => [pressed && { opacity: 0.72 }]}
                testID="button-forgot-password"
              >
                <Text style={[styles.forgotLabel, { color: colors.accent }]}>
                  Forgot password?
                </Text>
              </Pressable>
            </View>
          )}

          {isRegistering && (
            <Text style={[styles.helper, { color: colors.onGradientMuted }]}>
              Use 12+ characters with uppercase, lowercase, a number, and a symbol. Chikondi265 is for adults 18 and over.
            </Text>
          )}

          {(error || loginGuardError || auth.sessionNotice) && (
            <View
              style={[
                styles.errorBanner,
                { backgroundColor: colors.onGradientErrorBg },
              ]}
            >
              <Feather name="alert-circle" size={15} color={colors.onGradientErrorText} />
              <Text
                accessibilityRole="alert"
                style={[styles.error, { color: colors.onGradientErrorText }]}
              >
                {error ?? loginGuardError ?? auth.sessionNotice}
              </Text>
            </View>
          )}

          <View style={styles.submitWrap}>
            <Button
              onPress={submit}
              disabled={
                busy ||
                googleBusy ||
                (isLoggingIn &&
                  (!loginAttemptsReady ||
                    Boolean(loginGuardError) ||
                    loginAttempts.lockedUntil > 0))
              }
              testID={
                isGoogleProfile
                  ? "button-google-profile-submit"
                  : isRegistering
                    ? "button-register"
                    : "button-login"
              }
            >
              {busy
                ? "Please wait…"
                : isGoogleProfile
                  ? "Create account"
                  : isRegistering
                    ? "Sign Up"
                    : !loginAttemptsReady
                    ? "Preparing sign-in…"
                    : loginGuardError
                      ? "Sign-in unavailable"
                      : loginAttempts.lockedUntil > 0
                        ? clock < loginAttempts.lockedUntil
                          ? `Try again in ${Math.ceil((loginAttempts.lockedUntil - clock) / 1000)}s`
                          : "Unlocking sign-in…"
                        : "Login"}
            </Button>
          </View>
        </View>

        {GOOGLE_SIGN_IN_ENABLED &&
          (Platform.OS === "android" || Platform.OS === "web") &&
          (isLoggingIn || isRegistering) && (
          <View style={styles.socialSection}>
            <View style={styles.socialDividerRow}>
              <View style={[styles.socialLine, { backgroundColor: colors.glassBorder }]} />
              <Text style={[styles.socialCaption, { color: colors.onGradientMuted }]}>
                {isRegistering ? "Or sign up with" : "Or sign in with"}
              </Text>
              <View style={[styles.socialLine, { backgroundColor: colors.glassBorder }]} />
            </View>
            <View style={styles.socialRow}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Continue with Google"
                accessibilityState={{ disabled: busy || googleBusy }}
                disabled={busy || googleBusy}
                onPress={() => void startGoogleSignIn()}
                style={({ pressed }) => [
                  styles.googleButton,
                  {
                    backgroundColor: colors.glassSurface,
                    borderColor: colors.glassBorder,
                    opacity: pressed || googleBusy ? 0.72 : 1,
                  },
                ]}
                testID="button-google-sign-in"
              >
                <FontAwesome name="google" size={19} color={colors.onGradient} />
                <Text style={[styles.googleButtonText, { color: colors.onGradient }]}>
                  {googleBusy ? "Connecting to Google…" : "Continue with Google"}
                </Text>
              </Pressable>
            </View>
            {Constants.appOwnership === "expo" ? (
              <Text style={[styles.googleHelper, { color: colors.onGradientMuted }]}>
                Google sign-in needs the installed app build. Use email or phone sign-in in Expo Go.
              </Text>
            ) : null}
          </View>
        )}

        <Pressable
          onPress={() => {
            setError(null);
            setRegistrationAttempted(false);
            if (isGoogleProfile) {
              setGoogleProfile(null);
              setStep("login");
            } else {
              setStep(isRegistering ? "login" : "register");
            }
          }}
          accessibilityRole="button"
          style={({ pressed }) => [styles.switchMode, pressed && { opacity: 0.72 }]}
          testID="button-switch-auth-mode"
        >
          <Text style={[styles.switchPrompt, { color: colors.onGradientMuted }]}>
            {isGoogleProfile
              ? "Want to use another sign-in method? "
              : isRegistering
                ? "Already have an account? "
                : "Don't have an account? "}
            <Text style={[styles.switchLabel, { color: colors.accent }]}>
              {isGoogleProfile
                ? "Use email or phone"
                : isRegistering
                  ? "Login"
                  : "Sign Up"}
            </Text>
          </Text>
        </Pressable>
      </KeyboardAwareScrollViewCompat>
      <ForgotPasswordSupportModal
        visible={forgotPasswordOpen}
        onClose={() => setForgotPasswordOpen(false)}
      />
    </View>
  );
}

function Field({
  label,
  icon,
  testID,
  error,
  secureToggle,
  ...inputProps
}: {
  label: string;
  icon?: keyof typeof Feather.glyphMap;
  testID: string;
  error?: string;
  secureToggle?: { visible: boolean; onPress: () => void };
} & React.ComponentProps<typeof TextInput>) {
  const colors = useColors();
  const [focused, setFocused] = useState(false);

  return (
    <View style={styles.field}>
      <Text style={[styles.label, { color: colors.onGradient }]}>{label}</Text>
      <View
        style={[
          styles.inputWrap,
          {
            borderColor: error
              ? colors.onGradientErrorText
              : focused
                ? colors.glassBorderFocused
                : colors.glassBorder,
            backgroundColor: colors.glassInput,
          },
        ]}
      >
        {icon ? (
          <Feather
            name={icon}
            size={18}
            color={focused ? colors.accent : colors.onGradientMuted}
            style={styles.leadingIcon}
          />
        ) : null}
        <TextInput
          {...inputProps}
          testID={testID}
          onFocus={(event) => {
            setFocused(true);
            inputProps.onFocus?.(event);
          }}
          onBlur={(event) => {
            setFocused(false);
            inputProps.onBlur?.(event);
          }}
          style={[
            styles.input,
            { color: colors.onGradient },
          ]}
          placeholderTextColor={colors.onGradientSubtle}
          autoCorrect={false}
          accessibilityLabel={label}
        />
        {secureToggle ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={secureToggle.visible ? "Hide passwords" : "Show passwords"}
            onPress={secureToggle.onPress}
            style={({ pressed }) => [styles.visibilityButton, pressed && { opacity: 0.7 }]}
            testID={`${testID}-visibility`}
          >
            <Feather
              name={secureToggle.visible ? "eye-off" : "eye"}
              size={18}
              color={colors.onGradientMuted}
            />
          </Pressable>
        ) : null}
      </View>
      {error ? (
        <Text
          accessibilityRole="alert"
          style={[styles.fieldError, { color: colors.onGradientErrorText }]}
        >
          {error}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  genderField: { gap: 8 },
  genderChoices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  genderText: { fontSize: 12, lineHeight: 18 },
  authRoot: {
    flex: 1,
  },
  loading: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    gap: 14,
  },
  sessionRecovery: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    gap: 16,
    paddingHorizontal: 28,
  },
  recoveryButtonWrap: {
    width: "100%",
    marginTop: 4,
  },
  loadingText: { fontSize: 14, lineHeight: 20 },
  recoveryTitle: {
    fontFamily: "Inter_700Bold",
    fontSize: 22,
    textAlign: "center",
  },
  loadingLogo: { width: 64, height: 64 },

  welcomeRoot: {
    flex: 1,
    paddingHorizontal: 24,
    justifyContent: "space-between",
  },
  welcomeHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  welcomeLogo: {
    width: 38,
    height: 38,
  },
  welcomeHero: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 16,
  },
  heroPortraitStack: {
    width: 280,
    height: 230,
    alignItems: "center",
    justifyContent: "center",
    position: "relative",
  },
  heroPortrait: {
    position: "absolute",
    width: 146,
    height: 196,
    borderRadius: 28,
    borderWidth: 3.5,
    borderColor: "rgba(255, 249, 252, 0.88)",
  },
  heroPortraitLeft: {
    left: 10,
    top: 12,
    transform: [{ rotate: "-9deg" }],
  },
  heroPortraitRight: {
    right: 10,
    top: 18,
    transform: [{ rotate: "9deg" }],
  },
  heroHeartBadge: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 4,
    borderColor: "rgba(255, 249, 252, 0.94)",
    zIndex: 2,
    shadowColor: "#000000",
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  welcomeBottom: {
    gap: 14,
  },
  welcomeHeadline: {
    fontFamily: "Inter_700Bold",
    fontSize: 34,
    lineHeight: 41,
    letterSpacing: -1,
    textAlign: "left",
  },
  welcomeCopy: {
    fontFamily: "Inter_400Regular",
    fontSize: 15,
    lineHeight: 22,
    textAlign: "left",
  },
  welcomeCtaWrap: {
    marginTop: 8,
  },

  page: {
    flexGrow: 1,
    paddingHorizontal: 22,
  },
  authTopRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 14,
  },
  backPill: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  backPillSpacer: {
    width: 40,
    height: 40,
  },
  authLogoWrap: {
    alignItems: "center",
    justifyContent: "center",
  },
  authLogo: {
    width: 68,
    height: 68,
  },
  eyebrow: {
    fontFamily: "Inter_700Bold",
    letterSpacing: 1.6,
    textTransform: "uppercase",
    fontSize: 11,
  },
  title: {
    fontFamily: "Inter_700Bold",
    fontSize: 32,
    lineHeight: 38,
    textAlign: "center",
    letterSpacing: -0.9,
  },
  subtitle: {
    fontFamily: "Inter_400Regular",
    textAlign: "center",
    fontSize: 14,
    lineHeight: 21,
    maxWidth: 320,
    alignSelf: "center",
    marginTop: 8,
  },
  form: {
    gap: 14,
    marginTop: 22,
    padding: 18,
    borderWidth: 1,
    borderRadius: 26,
  },
  googleVerifiedEmail: {
    minHeight: 42,
    borderWidth: 1,
    borderRadius: 14,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  googleVerifiedEmailText: {
    flex: 1,
    fontFamily: "Inter_500Medium",
    fontSize: 12,
    lineHeight: 17,
  },
  field: { gap: 7 },
  fieldError: { fontSize: 12, lineHeight: 17 },
  label: { fontFamily: "Inter_600SemiBold", fontSize: 13 },
  inputWrap: {
    minHeight: 54,
    borderWidth: 1,
    borderRadius: 20,
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 14,
  },
  leadingIcon: {
    marginRight: 10,
  },
  input: {
    flex: 1,
    minHeight: 52,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
  },
  visibilityButton: {
    width: 34,
    height: 34,
    alignItems: "center",
    justifyContent: "center",
    marginLeft: 6,
  },
  strengthWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginTop: -4,
  },
  strengthBars: {
    flex: 1,
    flexDirection: "row",
    gap: 6,
  },
  strengthBar: {
    flex: 1,
    height: 4,
    borderRadius: 2,
  },
  strengthLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 11,
    minWidth: 44,
    textAlign: "right",
  },
  rememberRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  rememberToggle: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  checkbox: {
    width: 19,
    height: 19,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  rememberLabel: {
    fontFamily: "Inter_500Medium",
    fontSize: 13,
  },
  forgotLabel: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 13,
  },
  helper: { fontSize: 12, lineHeight: 18 },
  errorBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 14,
  },
  error: { flex: 1, fontSize: 13, lineHeight: 18 },
  submitWrap: {
    marginTop: 4,
  },
  socialSection: {
    marginTop: 22,
    gap: 14,
    alignItems: "center",
  },
  socialDividerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    width: "100%",
  },
  socialLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  socialCaption: {
    fontFamily: "Inter_500Medium",
    fontSize: 12,
  },
  socialRow: {
    width: "100%",
  },
  googleButton: {
    width: "100%",
    minHeight: 54,
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
    paddingHorizontal: 16,
  },
  googleButtonText: {
    fontFamily: "Inter_600SemiBold",
    fontSize: 14,
  },
  googleHelper: {
    fontFamily: "Inter_400Regular",
    fontSize: 12,
    lineHeight: 17,
    textAlign: "center",
    maxWidth: 320,
  },
  switchMode: { alignItems: "center", paddingVertical: 12 },
  switchPrompt: { fontSize: 13, fontFamily: "Inter_400Regular" },
  switchLabel: { fontFamily: "Inter_700Bold" },
});
