import './safe-area.css';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useRef, useState } from 'react';
import { createClient } from '@ably/pubsub-device';
import {
  ActivityIndicator,
  AppState,
  Platform,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import * as Notifications from 'expo-notifications';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { Inter_400Regular } from '@expo-google-fonts/inter/400Regular';
import { Inter_500Medium } from '@expo-google-fonts/inter/500Medium';
import { Inter_600SemiBold } from '@expo-google-fonts/inter/600SemiBold';
import { Inter_700Bold } from '@expo-google-fonts/inter/700Bold';
import { useFonts } from 'expo-font';
import {
  DefaultTheme,
  Stack,
  ThemeProvider as NavigationThemeProvider,
  useGlobalSearchParams,
  usePathname,
  useRouter,
  type Href,
} from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import {
  setApiDebugLogging,
  setAuthTokenGetter,
  setBaseUrl,
} from '@workspace/api-client-react';
import { AppProvider } from '@/components/AppProvider';
import { AuthProvider, getStoredSessionToken, useAuth } from '@/components/AuthProvider';
import { BrandBackdrop } from '@/components/BrandBackdrop';
import { PresenceController } from '@/components/PresenceController';
import { ErrorModalProvider } from '@/components/ErrorModal';
import { ChatSnackbarProvider } from '@/components/ChatSnackbarProvider';
import {
  RequiredUpdateScreen,
  UpdateAvailableModal,
  VersionCheckLoading,
} from '@/components/VersionGate';
import { ThemeProvider, useTheme } from '@/components/ThemeProvider';
import { API_BASE_URL } from '@/constants/config';
import { useColors } from '@/hooks/useColors';
import { useVersionGate } from '@/hooks/useVersionGate';
import { GenderProfileNotice } from '@/components/GenderProfileNotice';
import { registerForGenderPushReminder } from '@/utils/gender-push-notifications';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
    }),
  });
}

// Prevent the splash screen from auto-hiding before asset loading is complete.
SplashScreen.preventAutoHideAsync();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 0,
      refetchOnMount: 'always',
      refetchOnWindowFocus: 'always',
      refetchOnReconnect: 'always',
    },
  },
});
const lastRouteStoragePrefix = 'kupeza.navigation.last-route:';

function isRestorableRoute(path: string | null): path is string {
  if (!path || path === '/' || path.startsWith('//')) return false;
  return /^\/(likes|matches|messages|profile|discover|chat|notifications|filters|profile-edit|profile-photos|settings|subscriptions|payment-history|password-change|safety|report|moderation|help)(\/|$)/.test(
    path,
  );
}

setBaseUrl(API_BASE_URL);
setApiDebugLogging(__DEV__);
setAuthTokenGetter(getStoredSessionToken);

async function logApiReachability() {
  if (!API_BASE_URL) {
    console.error('[API diagnostics] No API base URL is configured.');
    return;
  }

  console.info('[API diagnostics] Backend base URL:', API_BASE_URL);

  for (const endpoint of ['/api/healthz', '/api/readyz']) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 10_000);
    const startedAt = Date.now();

    try {
      const response = await fetch(`${API_BASE_URL}${endpoint}`, {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const body = (await response.text()).slice(0, 500);
      console.info('[API diagnostics] Reachability probe:', {
        endpoint,
        status: response.status,
        ok: response.ok,
        durationMs: Date.now() - startedAt,
        contentType: response.headers.get('content-type'),
        requestId:
          response.headers.get('x-request-id') ??
          response.headers.get('request-id'),
        body,
      });
    } catch (error) {
      console.error('[API diagnostics] Reachability probe failed:', {
        endpoint,
        durationMs: Date.now() - startedAt,
        errorName: error instanceof Error ? error.name : 'UnknownError',
        errorMessage: error instanceof Error ? error.message : String(error),
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

function RootLayoutNav() {
  const { status, account } = useAuth();
  const signedIn = status === 'signed-in';
  const requiresPasswordChange =
    signedIn && account?.requiresPasswordChange === true;
  const versionGate = useVersionGate(signedIn && !requiresPasswordChange);
  const colors = useColors();
  const pathname = usePathname();
  const launchPath = useRef(pathname);
  const params = useGlobalSearchParams();
  const router = useRouter();
  const pushRegistrationKey = useRef<string | null>(null);
  const routeKey = JSON.stringify([pathname, params]);
  const previousRouteKey = useRef<string | null>(null);
  const [routeRestoreUserId, setRouteRestoreUserId] = useState<string | null>(
    null,
  );

  useEffect(() => {
    if (
      requiresPasswordChange &&
      pathname !== '/password-change'
    ) {
      router.replace('/password-change');
    }
  }, [pathname, requiresPasswordChange, router]);

  useEffect(() => {
    if (Platform.OS === 'web') return;

    focusManager.setFocused(AppState.currentState === 'active');
    const subscription = AppState.addEventListener('change', (nextState) => {
      focusManager.setFocused(nextState === 'active');
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    if (status !== 'signed-in' || requiresPasswordChange || !account?.userId) {
      return;
    }
    const gender = account.profile?.gender;
    const needsGender = gender !== 'male' && gender !== 'female';
    const registrationKey = `${account.userId}:${needsGender ? 'missing' : 'set'}`;
    if (pushRegistrationKey.current === registrationKey) return;
    pushRegistrationKey.current = registrationKey;

    void registerForGenderPushReminder(needsGender).catch((error: unknown) => {
      pushRegistrationKey.current = null;
      if (__DEV__) {
        console.warn('[push] Device reminder registration failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    });
  }, [
    account?.profile?.gender,
    account?.userId,
    requiresPasswordChange,
    status,
  ]);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const subscription = Notifications.addNotificationResponseReceivedListener(
      (response) => {
        const data = response.notification.request.content.data as {
          type?: unknown;
        };
        if (data.type === 'gender-required') {
          router.push('/profile-edit');
        }
      },
    );
    return () => subscription.remove();
  }, [router]);

  useEffect(() => {
    const previous = previousRouteKey.current;
    previousRouteKey.current = routeKey;
    if (!previous || previous === routeKey || status !== 'signed-in') return;

    void queryClient.invalidateQueries(
      { refetchType: 'active' },
      { cancelRefetch: false },
    );
  }, [routeKey, status]);

  useEffect(() => {
    const userId = status === 'signed-in' ? account?.userId : null;
    if (!userId) {
      setRouteRestoreUserId(null);
      return;
    }
    if (requiresPasswordChange) {
      setRouteRestoreUserId(userId);
      return;
    }

    let active = true;
    setRouteRestoreUserId(null);
    void AsyncStorage.getItem(`${lastRouteStoragePrefix}${userId}`)
      .then((savedPath) => {
        if (
          !active ||
          launchPath.current !== '/' ||
          !isRestorableRoute(savedPath)
        ) return;
        // Keep the signed-in tab route underneath a restored screen so both
        // the header back action and Android hardware back have a parent.
        router.push(savedPath as Href);
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) setRouteRestoreUserId(userId);
      });

    return () => {
      active = false;
    };
  }, [account?.userId, requiresPasswordChange, router, status]);

  useEffect(() => {
    const userId = account?.userId;
    if (
      status !== 'signed-in' ||
      !userId ||
      (requiresPasswordChange && pathname === '/password-change') ||
      routeRestoreUserId !== userId ||
      !isRestorableRoute(pathname)
    ) {
      return;
    }
    void AsyncStorage.setItem(
      `${lastRouteStoragePrefix}${userId}`,
      pathname,
    ).catch(() => undefined);
  }, [
    account?.userId,
    pathname,
    requiresPasswordChange,
    routeRestoreUserId,
    status,
  ]);

  useEffect(() => {
    if (status !== 'signed-in' || requiresPasswordChange) return;

    let active = true;
    let client: ReturnType<typeof createClient> | null = null;
    let subscribedChannel: string | null = null;
    const onDataUpdated = () => {
      void queryClient.invalidateQueries(
        { refetchType: 'active' },
        { cancelRefetch: false },
      );
    };
    const subscribeToOwnChannel = () => {
      if (!client || subscribedChannel) return;
      const userId = client.auth.clientId;
      if (typeof userId !== 'string' || userId.length === 0) return;

      subscribedChannel = `user:${userId}`;
      client.channels
        .get(subscribedChannel)
        .subscribe('data-updated', onDataUpdated);
    };

    void (async () => {
      const token = await getStoredSessionToken();
      if (!active || !token) return;

      client = createClient({
        authCallback: async (_tokenParams, callback) => {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 10_000);
          try {
            const currentToken = await getStoredSessionToken();
            if (!currentToken) throw new Error('Sign in to enable realtime updates.');
            // Ably's authUrl XHR enables withCredentials for Authorization
            // headers. This bearer-only API does not accept browser cookies.
            const response = await fetch(`${API_BASE_URL}/api/v1/realtime/token`, {
              method: 'POST',
              credentials: 'omit',
              headers: {
                Authorization: `Bearer ${currentToken}`,
                Accept: 'application/json',
                'Content-Type': 'application/json',
              },
              body: '{}',
              signal: controller.signal,
            });
            if (!response.ok) {
              throw new Error(`Realtime authorization failed (HTTP ${response.status}).`);
            }
            callback(null, await response.json());
          } catch (error) {
            callback(
              error instanceof Error ? error.message : 'Realtime authorization failed.',
              null,
            );
          } finally {
            clearTimeout(timeout);
          }
        },
      });
      client.connection.on('connected', subscribeToOwnChannel);
      if (client.connection.state === 'connected') subscribeToOwnChannel();
    })().catch((error: unknown) => {
      if (__DEV__ && active) {
        console.warn('[realtime] Connection setup failed', {
          errorName: error instanceof Error ? error.name : 'UnknownError',
        });
      }
    });

    return () => {
      active = false;
      if (client && subscribedChannel) {
        client.channels
          .get(subscribedChannel)
          .unsubscribe('data-updated', onDataUpdated);
      }
      client?.close();
    };
  }, [requiresPasswordChange, status]);

  if (status === 'checking') {
    return <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}><ActivityIndicator /></View>;
  }
  if (status === 'signed-in' && versionGate.kind === 'checking') {
    return <VersionCheckLoading />;
  }
  if (!requiresPasswordChange && versionGate.kind === 'required') {
    return <RequiredUpdateScreen update={versionGate} />;
  }
  return (
    <>
      <Stack
        screenOptions={{
          headerBackButtonDisplayMode: 'minimal',
          headerShown: false,
          headerStyle: { backgroundColor: 'transparent' },
          headerTintColor: colors.foreground,
          contentStyle: { backgroundColor: 'transparent' },
          animation: 'slide_from_right',
          animationDuration: 280,
          gestureEnabled: true,
          fullScreenGestureEnabled: true,
        }}
      >
        <Stack.Protected guard={!signedIn}>
          <Stack.Screen name="index" options={{ animation: 'fade', animationDuration: 220 }} />
          {__DEV__ ? (
            <Stack.Screen
              name="chat-preview"
              options={{
                presentation: 'card',
                animation: 'slide_from_right',
                headerShown: false,
              }}
            />
          ) : null}
        </Stack.Protected>
        <Stack.Protected guard={signedIn && !requiresPasswordChange}>
          <Stack.Screen name="(tabs)" options={{ headerShown: false, animation: 'fade' }} />
          <Stack.Screen
            name="discover/[id]"
            options={{
              presentation: 'transparentModal',
              animation: 'none',
              contentStyle: { backgroundColor: 'transparent' },
              gestureEnabled: false,
            }}
          />
          <Stack.Screen
            name="chat/[matchId]"
            options={{
              presentation: 'card',
              animation: 'slide_from_right',
              animationDuration: 260,
              fullScreenGestureEnabled: true,
            }}
          />
          <Stack.Screen
            name="notifications"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.72, 1],
              sheetGrabberVisible: true,
              animationDuration: 300,
              contentStyle: { backgroundColor: colors.surfaceContainerHigh },
            }}
          />
          <Stack.Screen
            name="filters"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.72, 1],
              sheetGrabberVisible: true,
              animationDuration: 300,
              contentStyle: { backgroundColor: colors.surfaceContainerHigh },
            }}
          />
          <Stack.Screen
            name="profile-edit"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.62, 1],
              sheetGrabberVisible: true,
              animationDuration: 300,
              contentStyle: { backgroundColor: colors.surfaceContainerHigh },
            }}
          />
          <Stack.Screen name="profile-photos" options={{ presentation: 'card', animation: 'slide_from_right' }} />
          <Stack.Screen name="settings" options={{ presentation: 'card', animation: 'slide_from_right' }} />
          <Stack.Screen name="help" options={{ presentation: 'card', animation: 'slide_from_right' }} />
          <Stack.Screen name="subscriptions" options={{ presentation: 'card', animation: 'slide_from_right' }} />
          <Stack.Screen name="payment-history" options={{ presentation: 'card', animation: 'slide_from_right' }} />
          <Stack.Screen
            name="safety"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.72, 1],
              sheetGrabberVisible: true,
              animationDuration: 300,
              contentStyle: { backgroundColor: colors.surfaceContainerHigh },
            }}
          />
          <Stack.Screen
            name="report"
            options={{
              presentation: 'formSheet',
              sheetAllowedDetents: [0.62, 1],
              sheetGrabberVisible: true,
              animationDuration: 300,
              contentStyle: { backgroundColor: colors.surfaceContainerHigh },
            }}
          />
          <Stack.Screen
            name="moderation/attachments"
            options={{ presentation: 'card', animation: 'slide_from_right' }}
          />
        </Stack.Protected>
        <Stack.Protected guard={signedIn}>
          <Stack.Screen
            name="password-change"
            options={{
              presentation: 'card',
              animation: 'slide_from_right',
              gestureEnabled: !requiresPasswordChange,
            }}
          />
        </Stack.Protected>
      </Stack>
      <UpdateAvailableModal
        update={versionGate.kind === 'optional' ? versionGate : null}
        onDismiss={versionGate.kind === 'optional' ? versionGate.dismiss : undefined}
      />
      <GenderProfileNotice />
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    Inter_700Bold,
  });

  useEffect(() => {
    if (fontsLoaded || fontError) {
      SplashScreen.hideAsync();
    }
  }, [fontsLoaded, fontError]);

  useEffect(() => {
    void logApiReachability();
  }, []);

  if (!fontsLoaded && !fontError) return null;

  return (
    <SafeAreaProvider>
      <QueryClientProvider client={queryClient}>
        <ThemeProvider>
          <ThemedAppRoot />
        </ThemeProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function ThemedAppRoot() {
  const colors = useColors();
  const { scheme } = useTheme();
  const navigationTheme = {
    ...DefaultTheme,
    dark: scheme === 'dark',
    colors: {
      ...DefaultTheme.colors,
      background: 'transparent',
      card: 'transparent',
      text: colors.foreground,
      border: colors.border,
      primary: colors.primary,
    },
  };
  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.gradientStart }}>
      <BrandBackdrop hearts />
      <NavigationThemeProvider value={navigationTheme}>
        <KeyboardProvider>
          <ThemeStatusBar />
          <ErrorBoundary>
            <AuthProvider>
              <AppProvider>
                <ErrorModalProvider>
                  <ChatSnackbarProvider>
                    <RootLayoutNav />
                    <PresenceController />
                  </ChatSnackbarProvider>
                </ErrorModalProvider>
              </AppProvider>
            </AuthProvider>
          </ErrorBoundary>
        </KeyboardProvider>
      </NavigationThemeProvider>
    </GestureHandlerRootView>
  );
}

function ThemeStatusBar() {
  return <StatusBar style="light" />;
}
