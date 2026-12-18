import React, { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { api } from '../../utils/api';
import { HC, SectionTitle } from './homeUi';

interface Counts {
  myList: number;
  interacted: number;
  expiring: number;
}

type Tile = {
  key: string;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  bg: string;
  path: string;
  count?: keyof Counts;
};

const TILES: Tile[] = [
  { key: 'mine', label: 'My List', icon: 'list', color: HC.primary, bg: '#EEF2FF', path: '/(protected)/workspace-list?type=mine', count: 'myList' },
  { key: 'interacted', label: 'Interacted', icon: 'call', color: HC.green, bg: '#ECFDF5', path: '/(protected)/workspace-list?type=interacted', count: 'interacted' },
  { key: 'expiring', label: "Today's Expiry", icon: 'alarm', color: HC.red, bg: '#FFF1F2', path: '/(protected)/workspace-list?type=expiring', count: 'expiring' },
  { key: 'calc', label: 'Calculator', icon: 'calculator', color: HC.purple, bg: '#F5F3FF', path: '/(protected)/rate-calculator' },
  { key: 'guide', label: 'Quotation Guide', icon: 'book', color: HC.amber, bg: '#FFFBEB', path: '/(protected)/quotation-guide' },
];

export default function WorkspaceSection({ refreshKey = 0 }: { refreshKey?: number }) {
  const router = useRouter();
  const [counts, setCounts] = useState<Counts | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<Counts>('/home/workspace');
      setCounts({
        myList: Number(res?.myList) || 0,
        interacted: Number(res?.interacted) || 0,
        expiring: Number(res?.expiring) || 0,
      });
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  return (
    <View style={styles.wrap}>
      <SectionTitle
        title="Workspace"
        right={
          failed ? (
            <Pressable onPress={load} accessibilityRole="button" accessibilityLabel="Retry loading workspace counts">
              <Text style={styles.retry}>Retry</Text>
            </Pressable>
          ) : null
        }
      />
      <View style={styles.grid}>
        {TILES.map((t, i) => {
          const n = t.count && counts ? counts[t.count] : null;
          return (
            <Pressable
              key={t.key}
              onPress={() => router.push(t.path as any)}
              style={({ pressed }) => [styles.tile, i >= 3 && styles.tileWide, pressed && { opacity: 0.7 }]}
              accessibilityRole="button"
              accessibilityLabel={n !== null ? `${t.label}, ${n}` : t.label}
            >
              <View style={[styles.iconWrap, { backgroundColor: t.bg }]}>
                <Ionicons name={t.icon} size={20} color={t.color} />
                {n !== null && n > 0 && (
                  <View style={[styles.badge, { backgroundColor: t.color }]}>
                    <Text style={styles.badgeText}>{n > 99 ? '99+' : n}</Text>
                  </View>
                )}
              </View>
              <Text style={styles.label} numberOfLines={2}>{t.label}</Text>
              {t.count && !counts && !failed ? <View style={styles.countSkel} /> : null}
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 20 },
  retry: { color: HC.primary, fontWeight: '700', fontSize: 12 },
  // 5 square boxes: 3 on the first row, 2 on the second
  grid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  tile: {
    width: '31.5%',
    aspectRatio: 1,
    backgroundColor: HC.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: HC.border,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 8,
    shadowColor: '#0F172A',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  },
  tileWide: { width: '48.5%', aspectRatio: 1.6 },
  iconWrap: { width: 52, height: 52, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  badge: {
    position: 'absolute',
    top: -6,
    right: -8,
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 5,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
    borderColor: HC.white,
  },
  badgeText: { color: HC.white, fontSize: 10, fontWeight: '800' },
  label: { marginTop: 8, fontSize: 13, fontWeight: '700', color: HC.ink, textAlign: 'center' },
  countSkel: { marginTop: 4, width: 18, height: 4, borderRadius: 2, backgroundColor: HC.border },
});
