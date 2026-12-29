import React from 'react';
import {
  StyleSheet,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

export function OnlineIndicator({
  style,
  size = 11,
}: {
  style?: StyleProp<ViewStyle>;
  size?: number;
}) {
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="Online now"
      pointerEvents="none"
      style={[
        styles.dot,
        { width: size, height: size, borderRadius: size / 2 },
        style,
      ]}
    />
  );
}

const styles = StyleSheet.create({
  dot: {
    backgroundColor: '#35D07F',
    borderColor: '#FFFFFF',
    borderWidth: 2,
  },
});
