import React from 'react';
import { Pressable, PressableProps, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * Container for popups that touch the bottom of the screen. Keeps their last
 * button above the phone's navigation bar (3 buttons or gesture bar).
 * Keeps the style's own bottom padding when that is already bigger.
 */
function useBottomPadding(style: StyleProp<ViewStyle>, gap: number) {
  const insets = useSafeAreaInsets();
  const s = StyleSheet.flatten(style) || {};
  const own = s.paddingBottom ?? s.paddingVertical ?? s.padding;
  return Math.max(typeof own === 'number' ? own : 0, insets.bottom + gap);
}

export function SheetView({
  style,
  gap = 16,
  children,
}: {
  style?: StyleProp<ViewStyle>;
  /** Space between the last item and the navigation bar */
  gap?: number;
  children?: React.ReactNode;
}) {
  const paddingBottom = useBottomPadding(style, gap);
  return <View style={[style, { paddingBottom }]}>{children}</View>;
}

/** Same as SheetView, for sheets that must swallow taps on their backdrop. */
export function SheetPressable({ style, ...props }: Omit<PressableProps, 'style'> & { style?: StyleProp<ViewStyle> }) {
  const paddingBottom = useBottomPadding(style, 16);
  return <Pressable {...props} style={[style, { paddingBottom }]} />;
}
