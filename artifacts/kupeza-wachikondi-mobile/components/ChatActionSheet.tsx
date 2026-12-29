import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { useEffect, useMemo, useRef } from 'react';
import {
  Animated,
  Modal,
  PanResponder,
  Pressable,
  Platform,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useColors } from '@/hooks/useColors';

export type ChatSheetAction = {
  label: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  onPress: () => void;
  description?: string;
  destructive?: boolean;
  disabled?: boolean;
};

export function ChatActionSheet({
  visible,
  title,
  description,
  actions,
  layout = 'list',
  onClose,
}: {
  visible: boolean;
  title: string;
  description?: string;
  actions: ChatSheetAction[];
  layout?: 'list' | 'grid';
  onClose: () => void;
}) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { height, width } = useWindowDimensions();
  const translateY = useRef(new Animated.Value(height)).current;

  useEffect(() => {
    if (!visible) {
      translateY.setValue(height);
      return;
    }
    translateY.setValue(height);
    Animated.spring(translateY, {
      toValue: 0,
      damping: 22,
      stiffness: 220,
      mass: 0.8,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [height, translateY, visible]);

  const panHandlers = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_event, gesture) =>
          gesture.dy > 6 && Math.abs(gesture.dy) > Math.abs(gesture.dx),
        onPanResponderMove: Animated.event([null, { dy: translateY }], {
          useNativeDriver: false,
        }),
        onPanResponderRelease: (_event, gesture) => {
          if (gesture.dy > 96) {
            Animated.timing(translateY, {
              toValue: height,
              duration: 180,
              useNativeDriver: Platform.OS !== 'web',
            }).start(({ finished }) => {
              if (finished) onClose();
            });
            return;
          }
          Animated.spring(translateY, {
            toValue: 0,
            damping: 22,
            stiffness: 220,
            useNativeDriver: Platform.OS !== 'web',
          }).start();
        },
      }),
    [height, onClose, translateY],
  );

  const closeWithAction = (action: ChatSheetAction) => {
    if (action.disabled) return;
    onClose();
    action.onPress();
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.root} accessibilityViewIsModal>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Dismiss options"
          onPress={onClose}
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
        />
        <Animated.View
          style={[
            styles.sheet,
            {
              width: Math.min(width - 24, 560),
              maxHeight: height * 0.82,
              paddingBottom: Math.max(insets.bottom, 16),
              backgroundColor: colors.surfaceContainerHigh,
              borderColor: colors.glassBorder,
              borderTopWidth: 1,
              borderLeftWidth: 1,
              borderRightWidth: 1,
              shadowColor: colors.shadow,
              transform: [{ translateY }],
            },
          ]}
        >
          <View {...panHandlers.panHandlers} style={styles.dragArea}>
            <View style={[styles.handle, { backgroundColor: colors.onSurfaceVariant }]} />
          </View>
          <Text style={[styles.title, { color: colors.onSurface }]}>{title}</Text>
          {description ? (
            <Text style={[styles.description, { color: colors.onSurfaceVariant }]}>
              {description}
            </Text>
          ) : null}
          {layout === 'grid' ? (
            <View style={styles.grid}>
              {actions.map((action) => {
                const iconColor = action.destructive
                  ? colors.destructive
                  : colors.onPrimaryContainer;
                return (
                  <Pressable
                    key={action.label}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                    accessibilityHint={action.description}
                    disabled={action.disabled}
                    onPress={() => closeWithAction(action)}
                    style={({ pressed }) => [
                      styles.gridAction,
                      { opacity: action.disabled ? 0.45 : pressed ? 0.72 : 1 },
                    ]}
                  >
                    <View
                      style={[
                        styles.gridIcon,
                        {
                          backgroundColor: action.destructive
                            ? colors.surfaceContainerHighest
                            : colors.primaryContainer,
                        },
                      ]}
                    >
                      <MaterialIcons name={action.icon} size={24} color={iconColor} />
                    </View>
                    <Text
                      numberOfLines={2}
                      style={[styles.gridLabel, { color: colors.onSurface }]}
                    >
                      {action.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : (
            <View style={styles.list}>
              {actions.map((action) => {
                const iconColor = action.destructive ? colors.destructive : colors.onSurfaceVariant;
                return (
                  <Pressable
                    key={action.label}
                    accessibilityRole="button"
                    accessibilityLabel={action.label}
                    accessibilityHint={action.description}
                    disabled={action.disabled}
                    onPress={() => closeWithAction(action)}
                    style={({ pressed }) => [
                      styles.listAction,
                      { opacity: action.disabled ? 0.45 : pressed ? 0.7 : 1 },
                    ]}
                  >
                    <View
                      style={[
                        styles.listIcon,
                        { backgroundColor: colors.surfaceContainerHighest },
                      ]}
                    >
                      <MaterialIcons name={action.icon} size={22} color={iconColor} />
                    </View>
                    <View style={styles.listCopy}>
                      <Text style={[styles.listLabel, { color: action.destructive ? colors.destructive : colors.onSurface }]}>
                        {action.label}
                      </Text>
                      {action.description ? (
                        <Text style={[styles.listDescription, { color: colors.onSurfaceVariant }]}>
                          {action.description}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 20,
    paddingTop: 8,
    elevation: 12,
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -5 },
  },
  dragArea: { minHeight: 28, alignItems: 'center', justifyContent: 'center' },
  handle: { width: 32, height: 4, borderRadius: 2, opacity: 0.45 },
  title: { fontSize: 20, lineHeight: 26, fontFamily: 'Inter_700Bold', marginTop: 4 },
  description: { fontSize: 14, lineHeight: 20, marginTop: 4, marginBottom: 12 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-start',
    paddingTop: 12,
    rowGap: 8,
  },
  gridAction: {
    width: '25%',
    minHeight: 96,
    alignItems: 'center',
    justifyContent: 'flex-start',
    paddingHorizontal: 4,
  },
  gridIcon: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gridLabel: {
    fontFamily: 'Inter_500Medium',
    fontSize: 12,
    lineHeight: 16,
    textAlign: 'center',
    marginTop: 8,
  },
  list: { paddingTop: 8, gap: 2 },
  listAction: {
    minHeight: 64,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 4,
    borderRadius: 16,
  },
  listIcon: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listCopy: { flex: 1, gap: 2 },
  listLabel: { fontSize: 15, lineHeight: 20, fontFamily: 'Inter_600SemiBold' },
  listDescription: { fontSize: 12, lineHeight: 16 },
});
