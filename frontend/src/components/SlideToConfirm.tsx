import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, LayoutChangeEvent, PanResponder, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';

interface Props {
  label: string;
  color: string;
  icon: keyof typeof Ionicons.glyphMap;
  onConfirm: () => Promise<void> | void;
  disabled?: boolean;
  loading?: boolean;
}

const KNOB = 56;
const PAD = 4;
const THRESHOLD = 0.85;

/** "Slide to punch" control — drag the knob to the end to confirm. Prevents accidental taps. */
export default function SlideToConfirm({ label, color, icon, onConfirm, disabled, loading }: Props) {
  const [width, setWidth] = useState(0);
  const x = useRef(new Animated.Value(0)).current;
  const maxX = Math.max(0, width - KNOB - PAD * 2);
  const maxRef = useRef(maxX);
  maxRef.current = maxX;
  const lockedRef = useRef(false);
  lockedRef.current = !!disabled || !!loading;

  const reset = () =>
    Animated.spring(x, { toValue: 0, useNativeDriver: false, bounciness: 8 }).start();

  useEffect(() => {
    if (!loading) reset();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, label]);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => !lockedRef.current,
      onMoveShouldSetPanResponder: (_, g) => !lockedRef.current && Math.abs(g.dx) > 4,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        Haptics.selectionAsync().catch(() => {});
      },
      onPanResponderMove: (_, g) => {
        x.setValue(Math.min(Math.max(0, g.dx), maxRef.current));
      },
      onPanResponderRelease: (_, g) => {
        const max = maxRef.current;
        if (max > 0 && g.dx >= max * THRESHOLD) {
          Animated.timing(x, { toValue: max, duration: 120, useNativeDriver: false }).start();
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          Promise.resolve(onConfirmRef.current()).finally(() => reset());
        } else {
          reset();
        }
      },
      onPanResponderTerminate: () => reset(),
    })
  ).current;

  const onConfirmRef = useRef(onConfirm);
  onConfirmRef.current = onConfirm;

  const fill = x.interpolate({ inputRange: [0, Math.max(1, maxX)], outputRange: [KNOB + PAD * 2, width || 1], extrapolate: 'clamp' });
  const textOpacity = x.interpolate({ inputRange: [0, Math.max(1, maxX * 0.6)], outputRange: [1, 0], extrapolate: 'clamp' });

  return (
    <View
      onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}
      style={[styles.track, { backgroundColor: color + '1A', borderColor: color + '40' }, disabled && styles.disabled]}
      accessibilityRole="adjustable"
      accessibilityLabel={label}
      accessibilityHint="Slide right to confirm"
    >
      <Animated.View style={[styles.fill, { width: fill, backgroundColor: color + '33' }]} />
      <Animated.Text style={[styles.label, { color, opacity: textOpacity }]} numberOfLines={1}>
        {label}  ›››
      </Animated.Text>
      <Animated.View
        {...pan.panHandlers}
        style={[styles.knob, { backgroundColor: color, transform: [{ translateX: x }] }]}
      >
        {loading ? <ActivityIndicator color="#FFF" /> : <Ionicons name={icon} size={24} color="#FFF" />}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  track: {
    height: KNOB + PAD * 2,
    borderRadius: (KNOB + PAD * 2) / 2,
    borderWidth: 1,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: (KNOB + PAD * 2) / 2 },
  label: { textAlign: 'center', fontSize: 15, fontWeight: '800', letterSpacing: 0.3, paddingLeft: KNOB },
  knob: {
    position: 'absolute',
    left: PAD,
    width: KNOB,
    height: KNOB,
    borderRadius: KNOB / 2,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 3 },
    elevation: 4,
  },
  disabled: { opacity: 0.5 },
});
