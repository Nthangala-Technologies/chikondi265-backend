import Feather from '@expo/vector-icons/Feather';
import React, { useRef, useState } from 'react';
import {
  Animated,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';

const DISTRICT_GROUPS = [
  {
    region: 'Northern Region',
    shortName: 'North',
    districts: ['Chitipa', 'Karonga', 'Likoma', 'Mzimba', 'Nkhata Bay', 'Rumphi'],
  },
  {
    region: 'Central Region',
    shortName: 'Central',
    districts: [
      'Dedza',
      'Dowa',
      'Kasungu',
      'Lilongwe',
      'Mchinji',
      'Nkhotakota',
      'Ntcheu',
      'Ntchisi',
      'Salima',
    ],
  },
  {
    region: 'Southern Region',
    shortName: 'South',
    districts: [
      'Balaka',
      'Blantyre',
      'Chikwawa',
      'Chiradzulu',
      'Machinga',
      'Mangochi',
      'Mulanje',
      'Mwanza',
      'Neno',
      'Nsanje',
      'Phalombe',
      'Thyolo',
      'Zomba',
    ],
  },
] as const;

const REGIONS = ['All', ...DISTRICT_GROUPS.map(({ shortName }) => shortName)];
const REGION_NAME: Record<string, string> = {
  North: 'Northern Region',
  Central: 'Central Region',
  South: 'Southern Region',
};

export const MALAWI_DISTRICTS = DISTRICT_GROUPS.flatMap(({ districts }) => [
  ...districts,
]);

export function normalizeDistrict(value: string): string {
  const cleaned = value.trim();
  if (cleaned.toLowerCase() === 'mzuzu') return 'Mzimba';
  return MALAWI_DISTRICTS.find(
    (district) => district.toLowerCase() === cleaned.toLowerCase(),
  ) ?? cleaned;
}

export function districtFiltersForApi(districts: string[]): string[] {
  return [
    ...new Set(
      districts.flatMap((district) =>
        district === 'Mzimba' ? ['Mzimba', 'Mzuzu'] : [district],
      ),
    ),
  ];
}

type CommonProps = {
  label: string;
  testID: string;
  error?: string;
  placeholder?: string;
  appearance?: 'default' | 'glass';
};

type SinglePickerProps = CommonProps & {
  mode?: 'single';
  value: string;
  onChange: (district: string) => void;
};

type MultiPickerProps = CommonProps & {
  mode: 'multiple';
  value: string[];
  onChange: (districts: string[]) => void;
};

type AnimatedDistrictPickerFieldProps =
  | SinglePickerProps
  | MultiPickerProps;

export function AnimatedDistrictPickerField(
  props: AnimatedDistrictPickerFieldProps,
) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const progress = useRef(new Animated.Value(0)).current;
  const [visible, setVisible] = useState(false);
  const [focused, setFocused] = useState(false);
  const [activeRegion, setActiveRegion] = useState('All');
  const [draftDistricts, setDraftDistricts] = useState<string[]>([]);
  const glass = props.appearance === 'glass';
  const triggerActive = visible || focused;
  const isMultiple = props.mode === 'multiple';
  const selectedDistricts = isMultiple
    ? props.value
    : props.value
      ? [props.value]
      : [];

  const animateTo = (value: number, onFinished?: () => void) => {
    Animated.spring(progress, {
      toValue: value,
      damping: 24,
      stiffness: 220,
      mass: 0.85,
      useNativeDriver: Platform.OS !== 'web',
    }).start(({ finished }) => {
      if (finished) onFinished?.();
    });
  };

  const openPicker = () => {
    progress.stopAnimation();
    progress.setValue(0);
    setActiveRegion('All');
    setDraftDistricts(selectedDistricts);
    setVisible(true);
    requestAnimationFrame(() => animateTo(1));
  };

  const closePicker = () => {
    progress.stopAnimation();
    animateTo(0, () => setVisible(false));
  };

  const chooseDistrict = (district: string) => {
    if (isMultiple) {
      setDraftDistricts((current) =>
        current.includes(district)
          ? current.filter((item) => item !== district)
          : [...current, district],
      );
      return;
    }
    props.onChange(district);
    closePicker();
  };

  const applyDistricts = () => {
    if (props.mode !== 'multiple') return;
    props.onChange(
      MALAWI_DISTRICTS.filter((district) => draftDistricts.includes(district)),
    );
    closePicker();
  };

  const filteredGroups =
    activeRegion === 'All'
      ? DISTRICT_GROUPS
      : DISTRICT_GROUPS.filter(
          (group) => group.shortName === activeRegion,
        );
  const selectionLabel = isMultiple
    ? selectedDistricts.length === 0
      ? 'Any district'
      : selectedDistricts.length === 1
        ? selectedDistricts[0]
        : `${selectedDistricts[0]} + ${selectedDistricts.length - 1} more`
    : selectedDistricts[0] || props.placeholder || 'Choose a district';

  return (
    <View style={[styles.field, glass && styles.glassField]}>
      <Text
        style={[
          styles.label,
          glass && styles.glassLabel,
          { color: glass ? colors.onGradient : colors.mutedForeground },
        ]}
      >
        {props.label}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${props.label}: ${selectionLabel}`}
        accessibilityHint="Opens an animated list of Malawi districts"
        onPress={openPicker}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        style={({ pressed }) => [
          styles.trigger,
          glass && styles.glassTrigger,
          {
            backgroundColor: glass ? colors.glassInput : colors.card,
            borderColor: props.error
              ? glass
                ? colors.onGradientErrorText
                : colors.primary
              : triggerActive && glass
                ? colors.glassBorderFocused
                : glass
                  ? colors.glassBorder
                  : colors.border,
            opacity: pressed && glass ? 0.8 : 1,
          },
        ]}
        testID={props.testID}
      >
        {glass ? (
          <Feather
            name="map-pin"
            size={18}
            color={triggerActive ? colors.accent : colors.onGradientMuted}
            style={styles.leadingIcon}
          />
        ) : null}
        <Text
          numberOfLines={1}
          style={[
            styles.triggerText,
            glass && styles.glassTriggerText,
            {
              color: glass
                ? selectedDistricts.length > 0
                  ? colors.onGradient
                  : colors.onGradientSubtle
                : selectedDistricts.length > 0
                  ? colors.foreground
                  : colors.mutedForeground,
            },
          ]}
        >
          {selectionLabel}
        </Text>
        <Feather
          name={glass ? 'chevron-down' : 'map-pin'}
          size={18}
          color={glass ? colors.accent : colors.primary}
        />
      </Pressable>
      {props.error ? (
        <Text
          accessibilityRole="alert"
          style={[
            styles.error,
            { color: glass ? colors.onGradientErrorText : colors.primary },
          ]}
        >
          {props.error}
        </Text>
      ) : null}

      <Modal
        transparent
        visible={visible}
        animationType="none"
        statusBarTranslucent
        onRequestClose={closePicker}
      >
        <View style={styles.modalRoot} accessibilityViewIsModal>
          <Animated.View
            pointerEvents="box-none"
            style={[StyleSheet.absoluteFill, { opacity: progress }]}
          >
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Close district selector"
              onPress={closePicker}
              style={[
                StyleSheet.absoluteFill,
                styles.backdrop,
                glass && { backgroundColor: colors.overlay },
              ]}
              testID={`${props.testID}-backdrop`}
            />
          </Animated.View>
          <Animated.View
            style={[
              styles.sheet,
              glass && styles.glassSheet,
              {
                backgroundColor: glass ? colors.glassSurface : colors.card,
                borderColor: glass ? colors.glassBorder : colors.border,
                paddingBottom:
                  Math.max(insets.bottom, Platform.OS === 'web' ? 34 : 0) + 16,
                opacity: progress,
                transform: [
                  {
                    translateY: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [360, 0],
                    }),
                  },
                  {
                    scale: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [0.98, 1],
                    }),
                  },
                ],
              },
            ]}
          >
            <View
              style={[
                styles.grabber,
                { backgroundColor: glass ? colors.glassBorderFocused : colors.border },
              ]}
            />
            <Text
              style={[
                styles.sheetTitle,
                { color: glass ? colors.onGradient : colors.foreground },
              ]}
            >
              Choose {isMultiple ? 'districts' : 'a district'}
            </Text>
            <Text
              style={[
                styles.subtitle,
                { color: glass ? colors.onGradientMuted : colors.mutedForeground },
              ]}
            >
              Malawi · 28 districts
            </Text>

            <View style={styles.regions}>
              {REGIONS.map((region) => {
                const active = activeRegion === region;
                return (
                  <Pressable
                    key={region}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    onPress={() => setActiveRegion(region)}
                    style={({ pressed }) => [
                      styles.regionChip,
                      glass && styles.glassChip,
                      {
                        backgroundColor: glass
                          ? active
                            ? colors.accent
                            : colors.glassInput
                          : active
                            ? colors.primary
                            : colors.muted,
                        borderColor: glass
                          ? active
                            ? colors.accent
                            : colors.glassBorder
                          : 'transparent',
                      },
                      pressed && glass && styles.pressed,
                    ]}
                    testID={`${props.testID}-region-${region.toLowerCase()}`}
                  >
                    <Text
                      style={[
                        styles.regionText,
                        {
                          color: active
                            ? glass
                              ? colors.accentForeground
                              : colors.primaryForeground
                            : glass
                              ? colors.onGradient
                              : colors.foreground,
                        },
                      ]}
                    >
                      {region}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            <ScrollView
              style={styles.districtList}
              contentContainerStyle={styles.districtContent}
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
            >
              {filteredGroups.map((group) => (
                <View key={group.region}>
                  <Text
                    style={[
                      styles.regionHeading,
                      { color: glass ? colors.onGradientMuted : colors.mutedForeground },
                    ]}
                  >
                    {REGION_NAME[group.shortName]}
                  </Text>
                  <View style={styles.districtGrid}>
                    {group.districts.map((district) => {
                      const selected = (isMultiple
                        ? draftDistricts
                        : selectedDistricts
                      ).includes(district);
                      return (
                        <Pressable
                          key={district}
                          accessibilityRole="button"
                          accessibilityLabel={district}
                          accessibilityState={{ selected }}
                          onPress={() => chooseDistrict(district)}
                          style={({ pressed }) => [
                            styles.districtRow,
                            glass && styles.glassDistrictRow,
                            {
                              backgroundColor: glass
                                ? selected
                                  ? colors.accent
                                  : colors.glassInput
                                : selected
                                  ? colors.secondary
                                  : colors.background,
                              borderColor: glass
                                ? selected
                                  ? colors.accent
                                  : colors.glassBorder
                                : selected
                                  ? colors.primary
                                  : colors.border,
                            },
                            pressed && glass && styles.pressed,
                          ]}
                          testID={`${props.testID}-district-${district.toLowerCase().replaceAll(' ', '-')}`}
                        >
                          <Text
                            style={[
                              styles.districtName,
                              {
                                color: glass
                                  ? selected
                                    ? colors.accentForeground
                                    : colors.onGradient
                                  : selected
                                    ? colors.secondaryForeground
                                    : colors.foreground,
                              },
                            ]}
                          >
                            {district}
                          </Text>
                          <Feather
                            name={selected ? 'check-circle' : 'circle'}
                            size={19}
                            color={
                              glass
                                ? selected
                                  ? colors.accentForeground
                                  : colors.onGradientMuted
                                : selected
                                  ? colors.primary
                                  : colors.border
                            }
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ))}
            </ScrollView>

            {isMultiple ? (
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  onPress={closePicker}
                  style={({ pressed }) => [
                    styles.actionButton,
                    glass && styles.glassActionButton,
                    {
                      borderColor: glass ? colors.glassBorder : colors.border,
                      backgroundColor: glass ? colors.glassInput : 'transparent',
                      opacity: pressed && glass ? 0.8 : 1,
                    },
                  ]}
                  testID={`${props.testID}-cancel`}
                >
                  <Text
                    style={[
                      styles.actionText,
                      { color: glass ? colors.onGradient : colors.foreground },
                    ]}
                  >
                    Cancel
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={applyDistricts}
                  style={[
                    styles.actionButton,
                    styles.applyButton,
                    {
                      backgroundColor: glass ? colors.accent : colors.primary,
                      borderColor: glass ? colors.accent : 'transparent',
                    },
                  ]}
                  testID={`${props.testID}-apply`}
                >
                  <Text
                    style={[
                      styles.actionText,
                      { color: glass ? colors.accentForeground : colors.primaryForeground },
                    ]}
                  >
                    Apply {draftDistricts.length ? `(${draftDistricts.length})` : ''}
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </Animated.View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  field: { gap: 6 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  glassField: { gap: 7 },
  glassLabel: { fontSize: 13 },
  trigger: {
    minHeight: 52,
    borderRadius: 15,
    borderWidth: 1,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  triggerText: { flex: 1, fontFamily: 'Inter_400Regular', fontSize: 15 },
  glassTrigger: {
    minHeight: 54,
    borderRadius: 20,
    justifyContent: 'flex-start',
    paddingHorizontal: 14,
  },
  glassTriggerText: { minHeight: 52, textAlignVertical: 'center' },
  leadingIcon: { marginRight: 10 },
  error: { fontSize: 12, lineHeight: 17, marginTop: 2 },
  modalRoot: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { backgroundColor: 'rgba(23, 14, 24, 0.48)' },
  sheet: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '88%',
    alignSelf: 'center',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
  glassSheet: { borderWidth: 1 },
  grabber: {
    width: 42,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 14,
  },
  sheetTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 21,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  regions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
    marginBottom: 8,
  },
  regionChip: {
    minHeight: 36,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 18,
    paddingHorizontal: 8,
  },
  glassChip: { borderWidth: 1, borderRadius: 20, minHeight: 38 },
  regionText: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  districtList: { flexShrink: 1, minHeight: 160 },
  districtContent: { paddingBottom: 4 },
  regionHeading: {
    fontFamily: 'Inter_700Bold',
    fontSize: 11,
    textTransform: 'uppercase',
    letterSpacing: 1,
    marginTop: 13,
    marginBottom: 7,
  },
  districtGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  districtRow: {
    width: '48%',
    minHeight: 46,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 11,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 5,
  },
  glassDistrictRow: { borderRadius: 18, minHeight: 48 },
  districtName: { flexShrink: 1, fontFamily: 'Inter_500Medium', fontSize: 13 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 12 },
  actionButton: {
    flex: 1,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderRadius: 14,
  },
  glassActionButton: { borderRadius: 20 },
  applyButton: { borderColor: 'transparent' },
  actionText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  pressed: { opacity: 0.78 },
});
