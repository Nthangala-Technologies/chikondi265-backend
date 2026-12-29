import Feather from '@expo/vector-icons/Feather';
import { router } from 'expo-router';
import React, { ReactElement, ReactNode, useEffect, useRef } from 'react';
import {
  Animated,
  Image,
  ImageSourcePropType,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type RefreshControlProps,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { profileImages, Profile } from '@/components/AppProvider';
import { GradientFill } from '@/components/BrandBackdrop';
import { KeyboardAwareScrollViewCompat } from '@/components/KeyboardAwareScrollViewCompat';
import { API_BASE_URL } from '@/constants/config';
import { useColors } from '@/hooks/useColors';

export function Shell({
  children,
  scroll = true,
  keyboardAware = false,
  contentBottomPadding,
  refreshControl,
}: {
  children: ReactNode;
  scroll?: boolean;
  keyboardAware?: boolean;
  contentBottomPadding?: number;
  refreshControl?: ReactElement<RefreshControlProps>;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const content = (
    <View
      style={[
        styles.content,
        !scroll && styles.fillContent,
        {
          paddingTop: insets.top + 12,
          paddingBottom: contentBottomPadding ?? insets.bottom + 100,
        },
      ]}
    >
      {children}
    </View>
  );
  const scrollContent = keyboardAware ? (
    <KeyboardAwareScrollViewCompat
      bottomOffset={40}
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scroll}
      refreshControl={refreshControl}
    >
      {content}
    </KeyboardAwareScrollViewCompat>
  ) : (
    <ScrollView
      showsVerticalScrollIndicator={false}
      contentContainerStyle={styles.scroll}
      refreshControl={refreshControl}
    >
      {content}
    </ScrollView>
  );
  return (
    <View style={styles.shell}>
      {scroll ? scrollContent : content}
    </View>
  );
}

export function Brand({ light = false }: { light?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={light ? 'Chikondi265 App' : 'Go to home'}
      onPress={() => router.push('/(tabs)')}
      style={({ pressed }) => [styles.brand, pressed && { opacity: 0.78 }]}
    >
      <Image
        source={profileImages.logo}
        resizeMode="contain"
        style={styles.brandLogo}
      />
    </Pressable>
  );
}

export function Header({
  back,
  right,
}: {
  title?: string;
  back?: boolean;
  right?: ReactNode;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.header, { paddingTop: insets.top + 8 }]}>
      <Brand />
      {back && (
        <Pressable
          onPress={() => router.back()}
          style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Feather name="arrow-left" size={20} color={colors.foreground} />
        </Pressable>
      )}
      <View style={styles.headerSpacer} />
      {right ?? (
        <Pressable
          onPress={() => router.push('/notifications')}
          style={({ pressed }) => [styles.iconButton, pressed && { opacity: 0.7 }]}
          accessibilityRole="button"
          accessibilityLabel="Notifications"
        >
          <Feather name="bell" size={20} color={colors.foreground} />
        </Pressable>
      )}
    </View>
  );
}

export function Avatar({ profile, size = 52 }: { profile: Profile; size?: number }) {
  return <PhotoAvatar photo={profile.photo} size={size} />;
}

export function PhotoAvatar({ photo, size = 52 }: { photo: number | string; size?: number }) {
  return (
    <Image
      source={imageFor(photo)}
      style={{ width: size, height: size, borderRadius: size / 2 }}
    />
  );
}

export function imageFor(photo: number | string): ImageSourcePropType {
  if (
    typeof photo === 'string' &&
    /^data:image\/(?:jpeg|png|webp);base64,/.test(photo)
  ) {
    return { uri: photo };
  }
  if (typeof photo === 'string' && photo.startsWith('/uploads/')) {
    return { uri: `${API_BASE_URL}${photo}` };
  }
  if (typeof photo === 'string' && /^https?:\/\//i.test(photo)) {
    return { uri: photo };
  }
  if (typeof photo === 'string' && photo in profileImages) {
    return profileImages[photo as keyof typeof profileImages];
  }
  const index = typeof photo === 'number' ? photo : 0;
  return [profileImages.chisomo, profileImages.thoko, profileImages.mwayi][
    ((index % 3) + 3) % 3
  ];
}

export function Button({
  children,
  onPress,
  secondary = false,
  icon,
  testID,
  disabled = false,
}: {
  children: ReactNode;
  onPress: () => void;
  secondary?: boolean;
  icon?: keyof typeof Feather.glyphMap;
  testID?: string;
  disabled?: boolean;
}) {
  const colors = useColors();
  const labelColor = secondary ? colors.secondaryForeground : '#FFFFFF';
  return (
    <PressScale
      testID={testID}
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.button,
        {
          backgroundColor: secondary ? colors.secondary : colors.primary,
          opacity: disabled ? 0.48 : 1,
        },
      ]}
    >
      {!secondary ? <GradientFill borderRadius={999} /> : null}
      {icon && <Feather name={icon} size={18} color={labelColor} />}
      <Text style={[styles.buttonText, { color: labelColor }]}>{children}</Text>
    </PressScale>
  );
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function PressScale({
  children,
  onPress,
  style,
  disabled = false,
  testID,
  accessibilityLabel,
  accessibilityRole = 'button',
}: {
  children: ReactNode;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  disabled?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityRole?: 'button';
}) {
  const scale = useRef(new Animated.Value(1)).current;
  const animateScale = (value: number) => {
    Animated.timing(scale, {
      toValue: value,
      duration: 120,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  };

  return (
    <AnimatedPressable
      accessibilityRole={accessibilityRole}
      accessibilityLabel={accessibilityLabel}
      disabled={disabled}
      onPress={onPress}
      onPressIn={() => animateScale(0.97)}
      onPressOut={() => animateScale(1)}
      style={[style, { transform: [{ scale }] }]}
      testID={testID}
    >
      {children}
    </AnimatedPressable>
  );
}

export function IconButton({
  name,
  onPress,
  color,
}: {
  name: keyof typeof Feather.glyphMap;
  onPress: () => void;
  color?: string;
}) {
  const colors = useColors();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.roundButton,
        { backgroundColor: colors.card, opacity: pressed ? 0.7 : 1 },
      ]}
    >
      <Feather name={name} size={20} color={color ?? colors.foreground} />
    </Pressable>
  );
}

export function Chip({
  label,
  active = false,
  onPress,
}: {
  label: string;
  active?: boolean;
  onPress?: () => void;
}) {
  const colors = useColors();
  return (
    <Pressable
      disabled={!onPress}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        {
          backgroundColor: active ? colors.accent : colors.surface,
          borderColor: active ? colors.accent : colors.border,
          opacity: pressed && onPress ? 0.74 : 1,
        },
      ]}
    >
      <Text
        style={{
          color: active ? colors.accentForeground : colors.onSurfaceVariant,
          fontSize: 12,
          fontWeight: '600',
        }}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function SkeletonBox({
  width = '100%',
  height = 16,
  borderRadius = 10,
  style,
}: {
  width?: number | `${number}%`;
  height?: number;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const colors = useColors();
  const opacity = useRef(new Animated.Value(0.45)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, {
          toValue: 0.9,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
        Animated.timing(opacity, {
          toValue: 0.45,
          duration: 750,
          useNativeDriver: Platform.OS !== 'web',
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);

  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius,
          backgroundColor: colors.muted,
          opacity,
        },
        style,
      ]}
    />
  );
}

export function SkeletonRowList({ count = 4 }: { count?: number }) {
  const colors = useColors();
  return (
    <View style={styles.skeletonList}>
      {Array.from({ length: count }).map((_, index) => (
        <View
          key={index}
          style={[
            styles.skeletonRow,
            { backgroundColor: colors.card, borderColor: colors.border },
          ]}
        >
          <SkeletonBox width={52} height={52} borderRadius={26} />
          <View style={styles.skeletonCopy}>
            <SkeletonBox width="58%" height={15} borderRadius={8} />
            <SkeletonBox width="82%" height={12} borderRadius={6} />
          </View>
        </View>
      ))}
    </View>
  );
}

export function ChatSnackbar({
  message,
  visible,
}: {
  message: string;
  visible: boolean;
}) {
  const colors = useColors();
  if (!visible || !message) return null;

  return (
    <View
      pointerEvents="none"
      style={[styles.chatSnackbar, { backgroundColor: colors.inverseSurface }]}
      testID="chat-snackbar"
    >
      <Text
        accessibilityLiveRegion="polite"
        numberOfLines={1}
        ellipsizeMode="tail"
        style={[styles.chatSnackbarText, { color: colors.inverseOnSurface }]}
      >
        {message}
      </Text>
    </View>
  );
}

export const styles = StyleSheet.create({
  shell: { flex: 1 },
  fillContent: { flex: 1 },
  scroll: { flexGrow: 1 },
  content: { paddingHorizontal: 18 },
  header: {
    minHeight: 64,
    marginHorizontal: -18,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerSpacer: { flex: 1 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  brandLogo: { width: 42, height: 42 },
  headerBrand: { marginBottom: 20 },
  iconButton: {
    width: 42,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  roundButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOpacity: 0.12,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 3,
  },
  button: {
    minHeight: 52,
    paddingHorizontal: 20,
    borderRadius: 999,
    overflow: 'hidden',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  buttonText: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
  },
  skeletonList: { gap: 10, paddingVertical: 8 },
  skeletonRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderWidth: 1,
    borderRadius: 20,
  },
  skeletonCopy: { flex: 1, gap: 8 },
  chatSnackbar: {
    alignSelf: 'center',
    width: '92%',
    maxWidth: 560,
    minHeight: 48,
    marginBottom: 8,
    justifyContent: 'center',
    paddingHorizontal: 16,
    borderRadius: 16,
  },
  chatSnackbarText: { fontSize: 14, lineHeight: 20 },
});
