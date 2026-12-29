import Feather from '@expo/vector-icons/Feather';
import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useColors } from '@/hooks/useColors';

export type SubscriptionPlanName = 'daily' | 'weekly' | 'monthly';

type SubscriptionCardProps = {
  plan: SubscriptionPlanName;
  amount: number;
  period: string;
  features: string[];
  highlighted?: boolean;
  loading?: boolean;
  actionLabel?: string;
  onSubscribe: () => void;
};

const labels: Record<SubscriptionPlanName, string> = {
  daily: 'Daily',
  weekly: 'Weekly',
  monthly: 'Monthly',
};

export function SubscriptionCard({
  plan,
  amount,
  period,
  features,
  highlighted = false,
  loading = false,
  actionLabel = 'Subscribe',
  onSubscribe,
}: SubscriptionCardProps) {
  const colors = useColors();
  const foreground = highlighted
    ? colors.billingAccentForeground
    : colors.foreground;
  const muted = highlighted
    ? colors.billingAccentForeground
    : colors.mutedForeground;

  return (
    <View
      style={[
        styles.wrapper,
        { shadowColor: colors.shadow },
        highlighted && styles.highlightedWrapper,
        highlighted && { backgroundColor: colors.billingAccent },
        !highlighted && {
          backgroundColor: colors.card,
          borderColor: colors.border,
        },
      ]}
      testID={`subscription-card-${plan}`}
    >
      {highlighted ? (
        <View
          style={[
            styles.badge,
            { backgroundColor: colors.accent },
          ]}
        >
          <Text style={[styles.badgeText, { color: colors.accentForeground }]}>
            Most Popular
          </Text>
        </View>
      ) : null}

      <Text style={[styles.plan, { color: foreground }]}>{labels[plan]}</Text>
      <View style={styles.priceRow}>
        <Text style={[styles.currency, { color: muted }]}>MWK</Text>
        <Text style={[styles.amount, { color: foreground }]}>
          {amount.toLocaleString('en-MW')}
        </Text>
        <Text style={[styles.period, { color: muted }]}>/{period}</Text>
      </View>

      <View style={styles.features}>
        {features.map((feature) => (
          <View key={feature} style={styles.feature}>
            <Feather
              name="check"
              size={17}
              color={highlighted ? colors.billingAccentForeground : colors.primary}
            />
            <Text style={[styles.featureText, { color: foreground }]}>
              {feature}
            </Text>
          </View>
        ))}
      </View>

      <TouchableOpacity
        accessibilityRole="button"
        accessibilityState={{ disabled: loading }}
        disabled={loading}
        onPress={onSubscribe}
        activeOpacity={0.82}
        style={[
          styles.button,
          {
            backgroundColor: highlighted
              ? colors.billingAccentForeground
              : colors.billingAccent,
            opacity: loading ? 0.55 : 1,
          },
        ]}
        testID={`subscription-checkout-${plan}`}
      >
        <Text
          style={[
            styles.buttonText,
            {
              color: highlighted
                ? colors.billingAccent
                : colors.billingAccentForeground,
            },
          ]}
        >
          {actionLabel}
        </Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    marginBottom: 16,
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.08,
    shadowRadius: 14,
    elevation: 3,
  },
  highlightedWrapper: {
    marginTop: 12,
    marginBottom: 20,
    transform: [{ scale: 1.03 }],
    elevation: 6,
  },
  badge: {
    position: 'absolute',
    alignSelf: 'center',
    top: -14,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 11,
    letterSpacing: 0.2,
  },
  plan: {
    fontFamily: 'Inter_700Bold',
    fontSize: 18,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    marginTop: 8,
  },
  currency: {
    fontFamily: 'Inter_600SemiBold',
    fontSize: 13,
    marginRight: 6,
  },
  amount: {
    fontFamily: 'Inter_700Bold',
    fontSize: 30,
    letterSpacing: -0.8,
  },
  period: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    marginLeft: 4,
  },
  features: {
    gap: 10,
    marginTop: 18,
    marginBottom: 20,
  },
  feature: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
  },
  featureText: {
    flex: 1,
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    lineHeight: 19,
  },
  button: {
    minHeight: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
  },
  buttonText: {
    fontFamily: 'Inter_700Bold',
    fontSize: 14,
  },
});
