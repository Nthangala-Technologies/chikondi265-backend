import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { useColors } from '@/hooks/useColors';

type Props = {
  count: number;
  label: string;
  style?: StyleProp<ViewStyle>;
};

export function formatUnreadCount(count: number): string {
  const safeCount = Math.max(0, Math.floor(count));
  return safeCount > 99 ? '99+' : String(safeCount);
}

export function UnreadBadge({ count, label, style }: Props) {
  const colors = useColors();
  if (!Number.isFinite(count) || count <= 0) return null;

  const displayCount = formatUnreadCount(count);
  const accessibilityCount = count > 99 ? '99 or more' : String(Math.floor(count));

  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={`${accessibilityCount} ${label}`}
      style={[
        styles.badge,
        { backgroundColor: colors.error },
        style,
      ]}
    >
      <Text
        numberOfLines={1}
        style={[styles.label, { color: colors.onError }]}
      >
        {displayCount}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: {
    minWidth: 16,
    height: 16,
    paddingHorizontal: 3,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontFamily: 'Inter_700Bold',
    fontSize: 10,
    lineHeight: 12,
    textAlign: 'center',
    includeFontPadding: false,
  },
});
