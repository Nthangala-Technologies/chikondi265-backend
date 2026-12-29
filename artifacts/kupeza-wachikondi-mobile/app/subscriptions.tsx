import {
  getGetSubscriptionPlansQueryKey,
  useCreateSubscriptionCheckout,
  useGetSubscriptionPlans,
  useVerifySubscriptionCheckout,
} from '@workspace/api-client-react';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useRef, useState } from 'react';
import Feather from '@expo/vector-icons/Feather';
import {
  Animated,
  ActivityIndicator,
  AppState,
  Easing,
  Linking,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Button, Header, Shell } from '@/components/ui';
import {
  SubscriptionCard,
  type SubscriptionPlanName,
} from '@/components/SubscriptionCard';
import { useColors } from '@/hooks/useColors';

type PendingCheckout = {
  plan: SubscriptionPlanName;
  txRef: string;
  checkoutUrl: string;
};

const periodLabels: Record<SubscriptionPlanName, string> = {
  daily: 'day',
  weekly: 'week',
  monthly: 'month',
};

function planFeatures(plan: SubscriptionPlanName) {
  const duration =
    plan === 'daily' ? 'One day' : plan === 'weekly' ? 'Seven days' : 'One calendar month';
  return [
    `${duration} of messaging with your matches`,
    'Secure PayChangu checkout',
    'No automatic renewal',
  ];
}

function newIdempotencyKey() {
  return `sub-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 16)}`;
}

export default function SubscriptionsScreen() {
  const colors = useColors();
  const queryClient = useQueryClient();
  const query = useGetSubscriptionPlans();
  const checkoutMutation = useCreateSubscriptionCheckout({
    mutation: { retry: false },
  });
  const verifyMutation = useVerifySubscriptionCheckout({
    mutation: { retry: false },
  });
  const [openingPlan, setOpeningPlan] = useState<SubscriptionPlanName | null>(null);
  const [pendingCheckout, setPendingCheckout] = useState<PendingCheckout | null>(
    null,
  );
  const [feedback, setFeedback] = useState<string | null>(null);
  const pendingCheckoutRef = useRef<PendingCheckout | null>(null);
  const activeCardOpacity = useRef(new Animated.Value(0)).current;
  const activeCardOffset = useRef(new Animated.Value(14)).current;
  const idempotencyKeys = useRef<Partial<Record<SubscriptionPlanName, string>>>(
    {},
  );
  const loading =
    checkoutMutation.isPending ||
    verifyMutation.isPending ||
    openingPlan !== null;

  const verifyPayment = useCallback(
    async (txRef: string) => {
      try {
        const result = await verifyMutation.mutateAsync({ txRef });
        await queryClient.invalidateQueries({
          queryKey: getGetSubscriptionPlansQueryKey(),
        });
        if (result.status === 'succeeded') {
          setFeedback('Payment confirmed. Your subscription is active.');
          const paidPlan = pendingCheckoutRef.current?.plan;
          if (paidPlan) delete idempotencyKeys.current[paidPlan];
          pendingCheckoutRef.current = null;
          setPendingCheckout(null);
          setOpeningPlan(null);
        } else if (result.status === 'failed') {
          setFeedback('The payment was not completed. You can choose a plan to try again.');
          const failedPlan = pendingCheckoutRef.current?.plan;
          if (failedPlan) delete idempotencyKeys.current[failedPlan];
          pendingCheckoutRef.current = null;
          setPendingCheckout(null);
          setOpeningPlan(null);
        } else {
          setFeedback(
            'PayChangu is still confirming the payment. Check again in a moment.',
          );
          setOpeningPlan(null);
        }
      } catch {
        setFeedback(
          'We could not verify the payment yet. You can check its status again.',
        );
        setOpeningPlan(null);
      }
    },
    [queryClient, verifyMutation],
  );

  useEffect(() => {
    let leftApp = AppState.currentState !== 'active';
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') {
        leftApp = true;
        return;
      }
      if (!leftApp) return;
      leftApp = false;
      const pending = pendingCheckoutRef.current;
      if (pending) void verifyPayment(pending.txRef);
    });
    return () => subscription.remove();
  }, [verifyPayment]);

  const openCheckout = async (
    plan: SubscriptionPlanName,
    amountMwk: number,
  ) => {
    if (loading) return;
    setFeedback(null);
    setOpeningPlan(plan);
    try {
      const savedCheckout = pendingCheckoutRef.current;
      let checkout: PendingCheckout;
      if (savedCheckout?.plan === plan) {
        checkout = savedCheckout;
      } else {
        const idempotencyKey =
          idempotencyKeys.current[plan] ?? newIdempotencyKey();
        idempotencyKeys.current[plan] = idempotencyKey;
        const response = await checkoutMutation.mutateAsync({
          data: { plan, amountMwk, idempotencyKey },
        });
        checkout = {
          plan,
          txRef: response.txRef,
          checkoutUrl: response.checkoutUrl,
        };
        pendingCheckoutRef.current = checkout;
        setPendingCheckout(checkout);
      }

      const parsedUrl = new URL(checkout.checkoutUrl);
      if (parsedUrl.protocol !== 'https:') {
        throw new Error('Checkout URL must use HTTPS.');
      }
      await Linking.openURL(parsedUrl.toString());
    } catch {
      setFeedback(
        'We could not open checkout. Check your connection and try again.',
      );
      setOpeningPlan(null);
    }
  };

  const activeUntil = query.data?.activeUntil;
  const isActive = Boolean(activeUntil && Date.parse(activeUntil) > Date.now());
  const verifyPending = Boolean(
    pendingCheckout && !openingPlan && !verifyMutation.isPending,
  );

  useEffect(() => {
    if (!isActive) return;
    activeCardOpacity.setValue(0);
    activeCardOffset.setValue(14);
    const animation = Animated.parallel([
      Animated.timing(activeCardOpacity, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }),
      Animated.timing(activeCardOffset, {
        toValue: 0,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: Platform.OS !== 'web',
      }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [activeCardOffset, activeCardOpacity, isActive]);

  return (
    <Shell>
      <Header title="Chat subscription" back />
      <Text style={[styles.heading, { color: colors.foreground }]}>
        Message your matches
      </Text>
      {activeUntil && isActive ? (
        <Animated.View
          accessibilityLabel={`Your subscription is active until ${new Date(activeUntil).toLocaleString()}.`}
          style={[
            styles.activeCard,
            {
              backgroundColor: colors.glassSurface,
              borderColor: colors.glassBorder,
              opacity: activeCardOpacity,
              transform: [{ translateY: activeCardOffset }],
            },
          ]}
          testID="subscription-active-card"
        >
          <View
            style={[
              styles.activeIcon,
              { backgroundColor: colors.primaryContainer },
            ]}
          >
            <Feather name="check" size={18} color={colors.accent} />
          </View>
          <View style={styles.activeCopy}>
            <Text style={[styles.activeEyebrow, { color: colors.accent }]}>
              SUBSCRIPTION ACTIVE
            </Text>
            <Text style={[styles.activeMessage, { color: colors.foreground }]}>
              Your subscription is active until{' '}
              <Text style={styles.activeDate}>
                {new Date(activeUntil).toLocaleString()}
              </Text>
              .
            </Text>
          </View>
          <Feather
            name="star"
            size={17}
            color={colors.onGradientSubtle}
            style={styles.activeSparkle}
          />
        </Animated.View>
      ) : (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          Choose a plan to message your matches.
        </Text>
      )}

      {query.isPending ? <ActivityIndicator color={colors.primary} /> : null}
      {query.isError ? (
        <>
          <Text
            accessibilityRole="alert"
            style={[styles.note, { color: colors.mutedForeground }]}
          >
            The plans could not be loaded.
          </Text>
          <Button onPress={() => void query.refetch()} testID="subscription-plans-retry">
            Try again
          </Button>
        </>
      ) : null}

      {query.isSuccess ? (
        <Text style={[styles.note, { color: colors.mutedForeground }]}>
          Pay securely with PayChangu. Plans do not renew automatically.
        </Text>
      ) : null}

      {query.data?.items.map((item) => (
        <SubscriptionCard
          key={item.plan}
          plan={item.plan}
          amount={item.amountMwk}
          period={periodLabels[item.plan]}
          features={planFeatures(item.plan)}
          highlighted={item.plan === 'weekly'}
          loading={loading}
          actionLabel={
            openingPlan === item.plan
              ? 'Redirecting…'
              : 'Continue to PayChangu'
          }
          onSubscribe={() => void openCheckout(item.plan, item.amountMwk)}
        />
      ))}

      {feedback ? (
        <View style={[styles.feedback, { backgroundColor: colors.secondary }]}>
          <Text
            accessibilityRole="alert"
            style={[styles.feedbackText, { color: colors.secondaryForeground }]}
          >
            {feedback}
          </Text>
        </View>
      ) : null}

      {verifyPending ? (
        <Button
          disabled={verifyMutation.isPending}
          onPress={() => {
            const pending = pendingCheckoutRef.current;
            if (pending) void verifyPayment(pending.txRef);
          }}
          testID="subscription-verify-payment"
        >
          {verifyMutation.isPending ? 'Checking…' : 'Check payment status'}
        </Button>
      ) : null}
    </Shell>
  );
}

const styles = StyleSheet.create({
  heading: {
    fontFamily: 'Inter_700Bold',
    fontSize: 24,
    marginVertical: 12,
  },
  note: {
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 16,
  },
  activeCard: {
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 14,
    marginBottom: 18,
    overflow: 'hidden',
    paddingHorizontal: 16,
    paddingVertical: 17,
  },
  activeIcon: {
    alignItems: 'center',
    borderRadius: 16,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  activeCopy: {
    flex: 1,
    gap: 5,
  },
  activeEyebrow: {
    fontFamily: 'Inter_700Bold',
    fontSize: 10,
    letterSpacing: 1.1,
  },
  activeMessage: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    lineHeight: 19,
  },
  activeDate: {
    fontFamily: 'Inter_700Bold',
  },
  activeSparkle: {
    alignSelf: 'flex-start',
    marginTop: 2,
  },
  feedback: {
    borderRadius: 14,
    padding: 14,
    marginBottom: 16,
  },
  feedbackText: {
    fontFamily: 'Inter_500Medium',
    fontSize: 13,
    lineHeight: 19,
  },
});
