import React, { useId } from 'react';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import { StyleSheet, View } from 'react-native';
import { useColors } from '@/hooks/useColors';

export function BrandBackdrop({ hearts = true }: { hearts?: boolean }) {
  const colors = useColors();
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <View
      pointerEvents="none"
      style={StyleSheet.absoluteFill}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id={`brandBg-${gradientId}`} x1="0" y1="0" x2="1" y2="1">
            <Stop offset="0" stopColor={colors.gradientStart} />
            <Stop offset="0.54" stopColor={colors.gradientMid} />
            <Stop offset="1" stopColor={colors.gradientEnd} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#brandBg-${gradientId})`} />
        {hearts ? (
          <>
            <Path
              d="M24 148 C24 124 56 118 71 141 C86 118 118 124 118 148 C118 175 71 206 71 206 C71 206 24 175 24 148Z"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.1"
              strokeWidth="1.8"
            />
            <Path
              d="M292 78 C292 63 313 59 323 74 C333 59 354 63 354 78 C354 95 323 116 323 116 C323 116 292 95 292 78Z"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.09"
              strokeWidth="1.6"
            />
            <Path
              d="M254 344 C254 321 286 315 301 337 C316 315 348 321 348 344 C348 370 301 402 301 402 C301 402 254 370 254 344Z"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.08"
              strokeWidth="1.8"
            />
            <Path
              d="M42 548 C42 533 63 529 73 544 C83 529 104 533 104 548 C104 566 73 586 73 586 C73 586 42 566 42 548Z"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.07"
              strokeWidth="1.5"
            />
            <Path
              d="M288 640 C288 627 306 623 315 636 C324 623 342 627 342 640 C342 655 315 673 315 673 C315 673 288 655 288 640Z"
              fill="none"
              stroke="#FFFFFF"
              strokeOpacity="0.07"
              strokeWidth="1.5"
            />
          </>
        ) : null}
      </Svg>
    </View>
  );
}

export function GradientFill({ borderRadius = 999 }: { borderRadius?: number }) {
  const colors = useColors();
  const gradientId = useId().replace(/[^a-zA-Z0-9_-]/g, '');

  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderRadius, overflow: 'hidden' }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Svg
        style={StyleSheet.absoluteFill}
        width="100%"
        height="100%"
        preserveAspectRatio="none"
      >
        <Defs>
          <LinearGradient id={`btnGrad-${gradientId}`} x1="0" y1="0" x2="1" y2="0">
            <Stop offset="0" stopColor={colors.buttonGradientStart} />
            <Stop offset="1" stopColor={colors.buttonGradientEnd} />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill={`url(#btnGrad-${gradientId})`} />
      </Svg>
    </View>
  );
}
