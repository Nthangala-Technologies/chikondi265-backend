/**
 * Semantic design tokens for the mobile app.
 *
 * These tokens provide a consistent palette for the native app.
 */

const colors = {
  light: {
    // Legacy aliases (kept for backward compatibility)
    text: '#FFF9FC',
    tint: '#FF78B6',

    // Core surfaces (over plum-to-magenta BrandBackdrop)
    background: '#2A102D',
    foreground: '#FFF9FC',
    inverseSurface: '#FFF9FC',
    inverseOnSurface: '#35202F',

    // Frosted glass cards / elevated surfaces
    card: 'rgba(34, 12, 36, 0.38)',
    cardForeground: '#FFF9FC',
    surfaceContainerHigh: 'rgba(46, 16, 49, 0.92)',
    surfaceContainerHighest: 'rgba(255, 249, 252, 0.16)',
    primaryContainer: 'rgba(255, 92, 168, 0.24)',
    onPrimaryContainer: '#FFE6F2',

    // Primary action color (buttons, links, active states)
    primary: '#E03E86',
    primaryForeground: '#FFF9FC',
    billingAccent: '#3B82F6',
    billingAccentForeground: '#FFFFFF',

    // Secondary / less-emphasis interactive surfaces
    secondary: 'rgba(255, 249, 252, 0.16)',
    secondaryForeground: '#FFF9FC',

    // Muted / subdued elements (dividers, timestamps, placeholders)
    muted: 'rgba(255, 249, 252, 0.14)',
    mutedForeground: '#F4DCEB',

    // Accent highlights (badges, selected items, focus rings)
    accent: '#FF5CA8',
    accentForeground: '#FFFFFF',

    // Destructive actions (delete, error states)
    destructive: '#FF6B81',
    destructiveForeground: '#2B0B14',
    error: '#FFB4B9',
    onError: '#5F1725',

    // Borders and input outlines
    border: 'rgba(255, 249, 252, 0.24)',
    input: 'rgba(255, 249, 252, 0.24)',

    // Plum-to-magenta gradient & frosted glass tokens
    gradientStart: '#2A102D',
    gradientMid: '#6E1E52',
    gradientEnd: '#C83E78',
    buttonGradientStart: '#8D2D74',
    buttonGradientEnd: '#FF5CA8',
    glassSurface: 'rgba(255, 249, 252, 0.14)',
    glassInput: 'rgba(255, 249, 252, 0.16)',
    glassBorder: 'rgba(255, 249, 252, 0.26)',
    glassBorderFocused: 'rgba(255, 92, 168, 0.85)',
    onGradient: '#FFF9FC',
    onGradientMuted: 'rgba(255, 238, 247, 0.84)',
    onGradientSubtle: 'rgba(255, 238, 247, 0.64)',
    onGradientErrorBg: 'rgba(179, 38, 30, 0.3)',
    onGradientErrorText: '#FFDCE5',
    blush: '#FFE6F1',
  },

  dark: {
    text: '#FFF3F8',
    tint: '#FF78B6',
    background: '#1D0C21',
    foreground: '#FFF3F8',
    inverseSurface: '#FFF3F8',
    inverseOnSurface: '#35202F',
    card: 'rgba(22, 9, 26, 0.56)',
    cardForeground: '#FFF3F8',
    surfaceContainerHigh: 'rgba(28, 11, 34, 0.94)',
    surfaceContainerHighest: 'rgba(255, 243, 248, 0.14)',
    primaryContainer: 'rgba(224, 72, 137, 0.26)',
    onPrimaryContainer: '#FFDCEB',
    primary: '#E04889',
    primaryForeground: '#FFF9FC',
    billingAccent: '#3B82F6',
    billingAccentForeground: '#FFFFFF',
    secondary: 'rgba(255, 243, 248, 0.13)',
    secondaryForeground: '#FFF3F8',
    muted: 'rgba(255, 243, 248, 0.12)',
    mutedForeground: '#E6D0E0',
    accent: '#FF5CA8',
    accentForeground: '#FFFFFF',
    destructive: '#F27888',
    destructiveForeground: '#32151D',
    error: '#FFB4B9',
    onError: '#5F1725',
    border: 'rgba(255, 224, 240, 0.20)',
    input: 'rgba(255, 224, 240, 0.22)',

    // Plum-to-magenta gradient & frosted glass tokens
    gradientStart: '#1D0C21',
    gradientMid: '#521840',
    gradientEnd: '#9E2C62',
    buttonGradientStart: '#8D2D74',
    buttonGradientEnd: '#FF5CA8',
    glassSurface: 'rgba(255, 243, 248, 0.12)',
    glassInput: 'rgba(255, 243, 248, 0.14)',
    glassBorder: 'rgba(255, 243, 248, 0.22)',
    glassBorderFocused: 'rgba(255, 92, 168, 0.85)',
    onGradient: '#FFF9FC',
    onGradientMuted: 'rgba(255, 238, 247, 0.82)',
    onGradientSubtle: 'rgba(255, 238, 247, 0.62)',
    onGradientErrorBg: 'rgba(242, 120, 136, 0.24)',
    onGradientErrorText: '#FFDCE5',
    blush: '#FFE6F1',
  },

  // Border radius in points for cards, buttons, inputs, and modals.
  radius: 22,
};

export default colors;
