import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as Linking from 'expo-linking';
import * as FileSystem from 'expo-file-system/legacy';
import * as Sharing from 'expo-sharing';
import { api } from '../../utils/api';
import BannerEditorSheet from './BannerEditorSheet';
import { ErrorRetry, HC, openLink, Skeleton, timeAgo } from './homeUi';

export type BannerKind = 'announcement' | 'rates' | 'social' | 'birthday' | 'custom';

export interface HomeBanner {
  slot: number;
  kind: BannerKind;
  title: string;
  subtitle: string;
  body: string;
  imageUrl: string;
  ctaLabel: string;
  ctaLink: string;
  shareText: string;
  bgColor: string;
  isActive: boolean;
  updatedAt: string;
  autoBody?: string;
  birthdays?: { id: string; name: string; role: string }[];
  rates?: { updatedAt: string; changes: { company: string; category: string; percentage: number }[] };
}

interface BannersResponse {
  canEdit: boolean;
  items: HomeBanner[];
}

const CARD_HEIGHT = 210;

export default function HomeBanners({ refreshKey = 0 }: { refreshKey?: number }) {
  const router = useRouter();
  const [data, setData] = useState<BannersResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [cardWidth, setCardWidth] = useState(0);
  const [editorSlot, setEditorSlot] = useState<number | null>(null);
  const [sharingSlot, setSharingSlot] = useState<number | null>(null);
  const scrollRef = useRef<ScrollView>(null);
  const dragging = useRef(false);

  const load = useCallback(async () => {
    try {
      const res = await api.get<BannersResponse>('/home/banners');
      setData({ canEdit: !!res?.canEdit, items: Array.isArray(res?.items) ? res.items : [] });
      setError(null);
    } catch (e: any) {
      setError(e?.message || 'Could not load banners');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const items = data?.items || [];
  const count = items.length;

  // Keep index in range when the list changes
  useEffect(() => {
    if (index >= count && count > 0) setIndex(0);
  }, [count, index]);

  // Auto-advance every 5s
  useEffect(() => {
    if (count < 2 || !cardWidth) return;
    const t = setTimeout(() => {
      if (dragging.current) return;
      const next = (index + 1) % count;
      scrollRef.current?.scrollTo({ x: next * cardWidth, animated: true });
      setIndex(next);
    }, 5000);
    return () => clearTimeout(t);
  }, [index, count, cardWidth]);

  const onLayout = (e: LayoutChangeEvent) => setCardWidth(Math.round(e.nativeEvent.layout.width));

  const onMomentumEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    dragging.current = false;
    if (!cardWidth) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / cardWidth);
    if (i >= 0 && i < count && i !== index) setIndex(i);
  };

  const shareImage = async (b: HomeBanner) => {
    const message = b.shareText || b.title || 'Torque';
    if (!b.imageUrl || Platform.OS === 'web') {
      try {
        await Share.share({ message: b.imageUrl ? `${message}\n${b.imageUrl}` : message });
      } catch {}
      return;
    }
    setSharingSlot(b.slot);
    try {
      const ext = (b.imageUrl.split('?')[0].match(/\.(png|jpe?g|webp)$/i)?.[1] || 'jpg').toLowerCase();
      const target = `${FileSystem.cacheDirectory}torque_banner_${b.slot}_${Date.now()}.${ext}`;
      const res = await FileSystem.downloadAsync(b.imageUrl, target);
      if (res.status < 200 || res.status >= 300) throw new Error('Could not download the image');
      if (await Sharing.isAvailableAsync()) {
        await Sharing.shareAsync(res.uri, {
          mimeType: ext === 'png' ? 'image/png' : ext === 'webp' ? 'image/webp' : 'image/jpeg',
          dialogTitle: b.title || 'Share',
        });
      } else {
        await Share.share({ message: `${message}\n${b.imageUrl}` });
      }
    } catch (e: any) {
      Alert.alert('Share failed', e?.message || 'Please try again.');
    } finally {
      setSharingSlot(null);
    }
  };

  const shareWhatsApp = async (b: HomeBanner) => {
    const text = b.shareText || b.title || '';
    const url = `whatsapp://send?text=${encodeURIComponent(text)}`;
    try {
      await Linking.openURL(url);
    } catch {
      Linking.openURL(`https://wa.me/?text=${encodeURIComponent(text)}`).catch(() =>
        Alert.alert('WhatsApp not available', 'Please install WhatsApp to share.')
      );
    }
  };

  const editButton = (b: HomeBanner, light = true) =>
    data?.canEdit ? (
      <Pressable
        onPress={() => setEditorSlot(b.slot)}
        style={[styles.editBtn, !light && styles.editBtnDark]}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel={`Edit banner ${b.slot}`}
      >
        <Ionicons name="pencil" size={14} color={light ? HC.white : HC.ink} />
      </Pressable>
    ) : null;

  const renderCta = (b: HomeBanner, fallbackLink?: string) => {
    const link = b.ctaLink || fallbackLink;
    if (!b.ctaLabel && !link) return null;
    return (
      <Pressable
        onPress={() => openLink(router, link)}
        style={styles.ctaBtn}
        accessibilityRole="button"
        accessibilityLabel={b.ctaLabel || 'Open'}
      >
        <Text style={styles.ctaText}>{b.ctaLabel || 'Open'}</Text>
        <Ionicons name="arrow-forward" size={14} color={HC.ink} />
      </Pressable>
    );
  };

  const renderSlide = (b: HomeBanner) => {
    const bg = b.bgColor || HC.primary;
    const w = { width: cardWidth || 1 };

    if (b.kind === 'social') {
      return (
        <View key={b.slot} style={[styles.slide, w, { backgroundColor: bg }]}>
          {b.imageUrl ? (
            <Image source={{ uri: b.imageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" accessibilityIgnoresInvertColors />
          ) : null}
          <View style={[styles.socialOverlay, !b.imageUrl && { backgroundColor: 'transparent' }]}>
            <View style={styles.slideTop}>
              <View style={styles.tag}>
                <Ionicons name="share-social" size={11} color={HC.white} />
                <Text style={styles.tagText}>SHARE</Text>
              </View>
              {editButton(b)}
            </View>
            <View style={{ flex: 1 }} />
            {!!b.title && <Text style={styles.title} numberOfLines={2}>{b.title}</Text>}
            {!!b.subtitle && <Text style={styles.subtitle} numberOfLines={1}>{b.subtitle}</Text>}
            <View style={styles.shareRow}>
              <Pressable
                onPress={() => shareImage(b)}
                style={styles.ctaBtn}
                disabled={sharingSlot === b.slot}
                accessibilityRole="button"
                accessibilityLabel="Share this post"
              >
                {sharingSlot === b.slot ? (
                  <ActivityIndicator size="small" color={HC.ink} />
                ) : (
                  <Ionicons name="share-outline" size={15} color={HC.ink} />
                )}
                <Text style={styles.ctaText}>Share</Text>
              </Pressable>
              <Pressable
                onPress={() => shareWhatsApp(b)}
                style={[styles.ctaBtn, { backgroundColor: '#25D366' }]}
                accessibilityRole="button"
                accessibilityLabel="Share on WhatsApp"
              >
                <Ionicons name="logo-whatsapp" size={15} color={HC.white} />
                <Text style={[styles.ctaText, { color: HC.white }]}>WhatsApp</Text>
              </Pressable>
            </View>
          </View>
        </View>
      );
    }

    if (b.kind === 'rates') {
      const changes = b.rates?.changes?.slice(0, 4) || [];
      const updated = b.rates?.updatedAt || b.updatedAt;
      return (
        <View key={b.slot} style={[styles.slide, w, { backgroundColor: bg }]}>
          <View style={styles.decor} />
          <View style={styles.slideInner}>
            <View style={styles.slideTop}>
              <View style={styles.tag}>
                <Ionicons name="calculator" size={11} color={HC.white} />
                <Text style={styles.tagText}>
                  {updated ? `UPDATED ${timeAgo(updated).toUpperCase()}` : 'RATE UPDATE'}
                </Text>
              </View>
              {editButton(b)}
            </View>
            <Text style={styles.title} numberOfLines={1}>{b.title || 'Rate calculator updated'}</Text>
            {b.body ? (
              <Text style={styles.body} numberOfLines={5}>{b.body}</Text>
            ) : changes.length > 0 ? (
              <View style={styles.rateList}>
                {changes.map((c, i) => (
                  <View key={i} style={styles.rateRow}>
                    <Text style={styles.rateName} numberOfLines={1}>
                      {c.company} · {c.category}
                    </Text>
                    {c.percentage !== undefined && c.percentage !== null ? <Text style={styles.ratePct}>{c.percentage}%</Text> : <Text style={styles.ratePct}>Updated</Text>}
                  </View>
                ))}
              </View>
            ) : (
              <Text style={styles.body} numberOfLines={4}>{b.autoBody || b.subtitle}</Text>
            )}
            <View style={{ flex: 1 }} />
            {renderCta({ ...b, ctaLabel: b.ctaLabel || 'Open calculator' }, '/(protected)/rate-calculator')}
          </View>
        </View>
      );
    }

    if (b.kind === 'birthday') {
      const people = b.birthdays || [];
      const wish = b.body || (people.length ? `Happy birthday ${people.map((p) => p.name).join(', ')}! 🎉` : b.autoBody || 'No birthdays today');
      return (
        <View key={b.slot} style={[styles.slide, w, { backgroundColor: bg }]}>
          {b.imageUrl ? (
            <Image source={{ uri: b.imageUrl }} style={[StyleSheet.absoluteFill, { opacity: 0.35 }]} resizeMode="cover" accessibilityIgnoresInvertColors />
          ) : null}
          <View style={styles.decor} />
          <View style={styles.slideInner}>
            <View style={styles.slideTop}>
              <View style={styles.tag}>
                <Ionicons name="gift" size={11} color={HC.white} />
                <Text style={styles.tagText}>{people.length ? `${people.length} BIRTHDAY${people.length > 1 ? 'S' : ''} TODAY` : 'BIRTHDAYS'}</Text>
              </View>
              {editButton(b)}
            </View>
            <Text style={styles.title} numberOfLines={1}>{b.title || 'Happy Birthday!'} 🎂</Text>
            <Text style={styles.body} numberOfLines={3}>{wish}</Text>
            <View style={{ flex: 1 }} />
            {people.length > 0 && (
              <Pressable
                onPress={() => shareWhatsApp({ ...b, shareText: b.shareText || wish })}
                style={[styles.ctaBtn, { backgroundColor: '#25D366', alignSelf: 'flex-start' }]}
                accessibilityRole="button"
                accessibilityLabel="Send birthday wishes on WhatsApp"
              >
                <Ionicons name="logo-whatsapp" size={15} color={HC.white} />
                <Text style={[styles.ctaText, { color: HC.white }]}>Send wishes</Text>
              </Pressable>
            )}
          </View>
        </View>
      );
    }

    // announcement + custom
    return (
      <View key={b.slot} style={[styles.slide, w, { backgroundColor: bg }]}>
        <View style={styles.decor} />
        <View style={[styles.slideInner, { flexDirection: 'row', gap: 12 }]}>
          <View style={{ flex: 1 }}>
            <View style={styles.slideTop}>
              <View style={styles.tag}>
                <Ionicons name={b.kind === 'announcement' ? 'megaphone' : 'sparkles'} size={11} color={HC.white} />
                <Text style={styles.tagText}>{b.kind === 'announcement' ? 'ANNOUNCEMENT' : 'HIGHLIGHT'}</Text>
              </View>
              {!b.imageUrl && editButton(b)}
            </View>
            {!!b.title && <Text style={styles.title} numberOfLines={2}>{b.title}</Text>}
            {!!b.subtitle && <Text style={styles.subtitle} numberOfLines={1}>{b.subtitle}</Text>}
            {!!b.body && <Text style={styles.body} numberOfLines={3}>{b.body}</Text>}
            <View style={{ flex: 1 }} />
            {renderCta(b)}
          </View>
          {!!b.imageUrl && (
            <View style={{ width: '34%' }}>
              <View style={{ alignItems: 'flex-end', marginBottom: 6 }}>{editButton(b)}</View>
              <Image source={{ uri: b.imageUrl }} style={styles.sideImage} resizeMode="cover" accessibilityIgnoresInvertColors />
            </View>
          )}
        </View>
      </View>
    );
  };

  if (!data && error) {
    return (
      <View style={styles.wrap}>
        <ErrorRetry message={error} onRetry={load} />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={styles.wrap}>
        <Skeleton style={{ height: CARD_HEIGHT, borderRadius: 20 }} />
      </View>
    );
  }

  return (
    <View style={styles.wrap}>
      {count === 0 ? (
        data.canEdit ? (
          <Pressable style={styles.emptyCard} onPress={() => setEditorSlot(1)} accessibilityRole="button">
            <Ionicons name="images-outline" size={22} color={HC.primary} />
            <Text style={styles.emptyText}>No active banners. Tap to add one.</Text>
          </Pressable>
        ) : null
      ) : (
        <View style={styles.carousel} onLayout={onLayout}>
          <ScrollView
            ref={scrollRef}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onScrollBeginDrag={() => (dragging.current = true)}
            onMomentumScrollEnd={onMomentumEnd}
            scrollEventThrottle={16}
          >
            {items.map(renderSlide)}
          </ScrollView>
        </View>
      )}

      {count > 1 && (
        <View style={styles.dots}>
          {items.map((b, i) => (
            <View key={b.slot} style={[styles.dot, i === index && styles.dotActive]} />
          ))}
        </View>
      )}

      {data.canEdit && (
        <Pressable
          onPress={() => setEditorSlot(items.some((b) => b.slot === 4) ? items[index]?.slot || 1 : 4)}
          style={styles.editAll}
          accessibilityRole="button"
          accessibilityLabel="Edit banners"
        >
          <Ionicons name="create-outline" size={14} color={HC.primary} />
          <Text style={styles.editAllText}>Edit banners</Text>
        </Pressable>
      )}

      {editorSlot !== null && (
        <BannerEditorSheet
          visible
          initialSlot={editorSlot}
          onClose={() => setEditorSlot(null)}
          onSaved={() => {
            load();
          }}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { paddingHorizontal: 16, paddingTop: 12 },
  carousel: { borderRadius: 20, overflow: 'hidden' },
  slide: { height: CARD_HEIGHT, overflow: 'hidden' },
  slideInner: { flex: 1, padding: 18 },
  decor: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    backgroundColor: 'rgba(255,255,255,0.08)',
    right: -50,
    top: -60,
  },
  socialOverlay: { flex: 1, padding: 16, backgroundColor: 'rgba(15,23,42,0.35)' },
  slideTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
  },
  tagText: { color: HC.white, fontSize: 10, fontWeight: '800', letterSpacing: 0.6 },
  editBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255,255,255,0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editBtnDark: { backgroundColor: HC.white },
  title: { color: HC.white, fontSize: 19, fontWeight: '800', lineHeight: 24 },
  subtitle: { color: 'rgba(255,255,255,0.85)', fontSize: 13, marginTop: 3, fontWeight: '600' },
  body: { color: 'rgba(255,255,255,0.9)', fontSize: 12.5, marginTop: 6, lineHeight: 17 },
  sideImage: { width: '100%', flex: 1, borderRadius: 14, backgroundColor: 'rgba(255,255,255,0.15)' },
  ctaBtn: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: HC.white,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 999,
  },
  ctaText: { color: HC.ink, fontWeight: '800', fontSize: 12.5 },
  shareRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  rateList: { marginTop: 8, gap: 5 },
  rateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: 'rgba(255,255,255,0.12)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  rateName: { flex: 1, color: HC.white, fontSize: 12, fontWeight: '600', marginRight: 8 },
  ratePct: { color: HC.white, fontSize: 13, fontWeight: '800' },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 6, marginTop: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#CBD5E1' },
  dotActive: { width: 18, backgroundColor: HC.primary },
  editAll: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-end', marginTop: 4, padding: 4 },
  editAllText: { color: HC.primary, fontSize: 12, fontWeight: '700' },
  emptyCard: {
    height: 90,
    borderRadius: 20,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: '#BFDBFE',
    backgroundColor: '#EFF6FF',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  emptyText: { color: HC.primary, fontWeight: '700', fontSize: 13 },
});
