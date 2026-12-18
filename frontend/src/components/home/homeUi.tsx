import React, { useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, ViewStyle, StyleProp } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';

export const HC = {
  ink: '#0F172A',
  muted: '#64748B',
  light: '#94A3B8',
  border: '#E2E8F0',
  surface: '#F8FAFC',
  primary: '#002FA7',
  green: '#059669',
  purple: '#7C3AED',
  amber: '#D97706',
  red: '#E11D48',
  white: '#FFFFFF',
};

export const formatINR = (n: number | null | undefined) =>
  `₹${Math.round(Number(n) || 0).toLocaleString('en-IN')}`;

export const formatCount = (n: number | null | undefined) => {
  const v = Number(n) || 0;
  return Number.isInteger(v) ? String(v) : v.toFixed(1);
};

export const timeAgo = (dt?: string | null) => {
  if (!dt) return '';
  const t = new Date(dt).getTime();
  if (isNaN(t)) return '';
  const m = Math.floor((Date.now() - t) / 60000);
  if (m < 1) return 'just now';
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  if (d < 30) return `${d}d ago`;
  return new Date(dt).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
};

export const formatDate = (dt?: string | null) => {
  if (!dt) return '';
  const d = new Date(dt);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** Opens an app path with the router, or an https link in the browser. */
export const openLink = (router: { push: (p: any) => void }, link?: string | null) => {
  if (!link) return;
  if (link.startsWith('/')) router.push(link as any);
  else if (/^https:\/\//i.test(link)) Linking.openURL(link).catch(() => {});
};

export function Skeleton({ style }: { style?: StyleProp<ViewStyle> }) {
  const opacity = useRef(new Animated.Value(0.5)).current;
  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(opacity, { toValue: 1, duration: 700, useNativeDriver: true }),
        Animated.timing(opacity, { toValue: 0.5, duration: 700, useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [opacity]);
  return <Animated.View style={[styles.skeleton, style, { opacity }]} />;
}

export function ErrorRetry({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <View style={styles.errorBox}>
      <Ionicons name="cloud-offline-outline" size={22} color={HC.muted} />
      <Text style={styles.errorText} numberOfLines={2}>{message}</Text>
      <Pressable
        onPress={onRetry}
        style={styles.retryBtn}
        accessibilityRole="button"
        accessibilityLabel="Retry"
      >
        <Text style={styles.retryText}>Retry</Text>
      </Pressable>
    </View>
  );
}

export function SectionTitle({ title, right }: { title: string; right?: React.ReactNode }) {
  return (
    <View style={styles.sectionRow}>
      <Text style={styles.sectionTitle} accessibilityRole="header">{title}</Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  skeleton: { backgroundColor: '#E2E8F0', borderRadius: 16 },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: HC.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: HC.border,
    padding: 14,
  },
  errorText: { flex: 1, color: HC.muted, fontSize: 13 },
  retryBtn: { backgroundColor: HC.primary, paddingHorizontal: 14, paddingVertical: 8, borderRadius: 999 },
  retryText: { color: HC.white, fontWeight: '700', fontSize: 12 },
  sectionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: HC.ink },
});
