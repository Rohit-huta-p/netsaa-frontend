/**
 * EventPosterHero — the A·Minimal "living poster" hero for the Manage-Event host hub
 * (DOCS/04-design/mockups/manage-event-aminimal.html · frame 01 `.phero`, frames
 * 09/10 for the empty + draft variants).
 *
 * Unlike the retired warm #060509 PosterHero, this matches the final mockup: a
 * bounded ~208px cover BAND at the top with glass nav overlaid, and the title /
 * tagline / date·venue / price sitting UNDER the band on the #121216 canvas (not
 * over the image). Top to bottom:
 *   - cover band  — paginated media carousel (expo-image; video shows its poster)
 *                   or the brand-gradient fallback, with a bottom scrim that fades
 *                   into the canvas
 *   - glass nav   — back · status pill (LIVE/TODAY/DRAFT…) · Preview · share · gear
 *   - foot        — centered carousel dots · DM-Serif title · orange-tint tagline ·
 *                   date·venue + serif price · orange capacity fill bar
 *
 * Purely presentational: all behaviour arrives via callbacks, all copy via props.
 * Tokens are the hub's `hubTokens` (C/F) so it reads as one surface with the sheet;
 * on-cover text stays pure white, as the mockup draws it.
 */
import { useState } from 'react';
import {
  View, Text, Pressable, FlatList, StyleSheet,
  type LayoutChangeEvent, type NativeSyntheticEvent, type NativeScrollEvent,
} from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, Eye, Share2, Settings } from 'lucide-react-native';
import type { EventDoc, EventMedia } from '@/services/eventService';
import { C, F } from './hubTokens';

const COVER_H = 208;
const FALLBACK = 'netsa-fallback'; // media sentinel the composer writes when no real cover is set

interface EventPosterHeroProps {
  event: EventDoc;
  statusPill: { label: string; color: string };
  status: EventDoc['status'];
  dayOf: boolean;
  daysLeft: number;
  isPaid: boolean;
  priceMain: string;        // "₹4,500" | "Free" | "Apply"
  priceUnit?: string;       // "tkt" when paid, else ""
  heroMeta: string;         // "Mar 14 — 20 · Sawai Kala Mandir"
  pct: number;              // 0–100 capacity fill
  draft: boolean;
  showBack: boolean;        // hidden on wide (≥768) web, matching the old header
  onBack(): void;
  onPreview(): void;
  onShare(): void;
  onActions(): void;        // gear → EventActionsSheet (mockup frame 12)
}

/** The real, displayable cover media (photos + video posters), sentinel filtered. */
function coverMedia(event: EventDoc): { uri: string }[] {
  return [...(event.media ?? [])]
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((m: EventMedia) => (m.kind === 'video' ? m.thumbnailUrl ?? m.url : m.url))
    .filter((uri): uri is string => !!uri && uri !== FALLBACK)
    .map((uri) => ({ uri }));
}

export default function EventPosterHero({
  event, statusPill, status, dayOf, daysLeft, isPaid, priceMain, priceUnit,
  heroMeta, pct, draft, showBack, onBack, onPreview, onShare, onActions,
}: EventPosterHeroProps) {
  const insets = useSafeAreaInsets();
  const [index, setIndex] = useState(0);
  const [bandW, setBandW] = useState(0);

  const media = coverMedia(event);

  const onBandLayout = (e: LayoutChangeEvent) => setBandW(e.nativeEvent.layout.width);
  const onMomentum = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (bandW <= 0) return;
    const i = Math.round(e.nativeEvent.contentOffset.x / bandW);
    setIndex(Math.max(0, Math.min(media.length - 1, i)));
  };

  // ---- status pill: TODAY (orange) · LIVE (green) · DRAFT (grey) · else status color
  const pill = (() => {
    if (dayOf) {
      return { bg: 'rgba(255,107,53,0.22)', border: C.orangeLine, dot: C.orange, fg: C.orangeTint, text: 'TODAY · DOORS OPEN' };
    }
    if (status === 'live') {
      return { bg: 'rgba(0,0,0,0.42)', border: 'rgba(34,197,94,0.42)', dot: '#22C55E', fg: '#22C55E', text: daysLeft > 0 ? `LIVE · ${daysLeft}d` : 'LIVE' };
    }
    if (status === 'draft') {
      return { bg: 'rgba(0,0,0,0.42)', border: C.hairline, dot: C.t3, fg: C.t2, text: 'DRAFT' };
    }
    const label = statusPill.label.toUpperCase();
    const suffix = status === 'pending_review' && daysLeft > 0 ? ` · ${daysLeft}d` : '';
    return { bg: 'rgba(0,0,0,0.42)', border: `${statusPill.color}66`, dot: statusPill.color, fg: statusPill.color, text: `${label}${suffix}` };
  })();

  return (
    <View style={styles.phero} onLayout={onBandLayout}>
      {/* cover band */}
      <View style={styles.band}>
        {media.length > 0 && bandW > 0 ? (
          <FlatList
            data={media}
            keyExtractor={(_, i) => `cover-${i}`}
            horizontal
            pagingEnabled
            showsHorizontalScrollIndicator={false}
            onMomentumScrollEnd={onMomentum}
            renderItem={({ item }) => (
              <ExpoImage
                source={{ uri: item.uri }}
                style={{ width: bandW, height: COVER_H }}
                contentFit="cover"
                transition={200}
              />
            )}
          />
        ) : (
          <View style={StyleSheet.absoluteFill}>
            <LinearGradient colors={draft ? ['#201d26', '#101016'] : ['#1b1420', '#0c0910']} style={StyleSheet.absoluteFill} />
            {!draft ? (
              <>
                <LinearGradient
                  colors={['rgba(255,107,53,0.55)', 'rgba(255,107,53,0)']}
                  start={{ x: 0.7, y: 0.08 }} end={{ x: 0.25, y: 0.85 }}
                  style={StyleSheet.absoluteFill}
                />
                <LinearGradient
                  colors={['rgba(139,92,246,0.38)', 'rgba(139,92,246,0)']}
                  start={{ x: 0.2, y: 0.9 }} end={{ x: 0.8, y: 0.2 }}
                  style={StyleSheet.absoluteFill}
                />
              </>
            ) : null}
          </View>
        )}

        {/* scrim — fades the band into the canvas at its bottom edge */}
        <LinearGradient
          colors={['transparent', 'rgba(10,10,12,0.42)', C.bg]}
          locations={[0.42, 0.72, 1]}
          pointerEvents="none"
          style={StyleSheet.absoluteFill}
        />

        {/* glass nav */}
        <View style={[styles.nav, { top: insets.top + 4 }]} pointerEvents="box-none">
          {showBack ? (
            <Pressable onPress={onBack} hitSlop={8} style={styles.pnav} accessibilityRole="button" accessibilityLabel="Back">
              <ChevronLeft size={18} color="#fff" />
            </Pressable>
          ) : null}
          <View style={[styles.plive, { backgroundColor: pill.bg, borderColor: pill.border }]}>
            <View style={[styles.pdot, { backgroundColor: pill.dot }]} />
            <Text style={[styles.pliveText, { color: pill.fg }]} numberOfLines={1}>{pill.text}</Text>
          </View>
          <View style={{ flex: 1 }} />
          <Pressable onPress={onPreview} hitSlop={6} style={styles.ppreview} accessibilityRole="button" accessibilityLabel="Preview how viewers see it">
            <Eye size={13} color="#fff" />
            <Text style={styles.ppreviewText}>Preview</Text>
          </Pressable>
          <Pressable onPress={onShare} hitSlop={6} style={styles.pnav} accessibilityRole="button" accessibilityLabel="Share event">
            <Share2 size={15} color="#fff" />
          </Pressable>
          <Pressable onPress={onActions} hitSlop={6} style={styles.pnav} accessibilityRole="button" accessibilityLabel="Event actions">
            <Settings size={15} color="#fff" />
          </Pressable>
        </View>
      </View>

      {/* foot — on the canvas, under the band */}
      <View style={styles.foot}>
        {media.length > 1 ? (
          <View style={styles.dots}>
            {media.map((_, i) => (
              <View key={`dot-${i}`} style={[styles.dot, i === index && styles.dotOn]} />
            ))}
          </View>
        ) : null}
        <Text style={styles.title}>{event.title}</Text>
        {event.tagline ? (
          <Text style={[styles.tagline, draft && { color: C.t3 }]} numberOfLines={1}>{event.tagline}</Text>
        ) : null}
        <View style={styles.metaRow}>
          {heroMeta ? <Text style={styles.meta} numberOfLines={1}>{heroMeta}</Text> : <View style={{ flex: 1 }} />}
          <Text style={styles.price}>
            {priceMain}
            {isPaid && priceUnit ? <Text style={styles.priceUnit}> {priceUnit}</Text> : null}
          </Text>
        </View>
        {!draft ? (
          <View style={styles.fillTrack}>
            <LinearGradient colors={['#FF8A5B', C.orange]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 0 }} style={[styles.fillBar, { width: `${Math.max(0, Math.min(100, pct))}%` }]} />
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  phero: { backgroundColor: C.bg },
  band: { height: COVER_H, overflow: 'hidden', backgroundColor: '#0c0910' },
  nav: {
    position: 'absolute', left: 0, right: 0, zIndex: 2,
    flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 14,
  },
  pnav: {
    width: 36, height: 36, borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.4)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center', justifyContent: 'center', flexShrink: 0,
  },
  plive: {
    flexDirection: 'row', alignItems: 'center', gap: 6, maxWidth: 170, flexShrink: 1,
    borderWidth: 1, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5,
  },
  pdot: { width: 6, height: 6, borderRadius: 3, flexShrink: 0 },
  pliveText: { fontFamily: F.monoBold, fontSize: 9.5, letterSpacing: 0.4 },
  ppreview: {
    flexDirection: 'row', alignItems: 'center', gap: 5,
    backgroundColor: 'rgba(0,0,0,0.4)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.14)',
    borderRadius: 999, paddingHorizontal: 11, paddingVertical: 6,
  },
  ppreviewText: { fontFamily: F.semibold, fontSize: 11, color: '#fff' },
  foot: { paddingHorizontal: 18, paddingTop: 14, paddingBottom: 20 },
  dots: { flexDirection: 'row', justifyContent: 'center', gap: 5, marginBottom: 12 },
  dot: { width: 6, height: 6, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.35)' },
  dotOn: { width: 16, backgroundColor: '#fff' },
  title: {
    fontFamily: F.serif, color: '#fff', fontSize: 34, lineHeight: 34, letterSpacing: -0.7,
    textShadowColor: 'rgba(0,0,0,0.55)', textShadowOffset: { width: 0, height: 2 }, textShadowRadius: 20,
  },
  tagline: { fontFamily: F.serif, color: C.orangeTint, fontSize: 14, marginTop: 7 },
  metaRow: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 12, marginTop: 6 },
  meta: { flex: 1, fontFamily: F.body, color: 'rgba(255,255,255,0.74)', fontSize: 11.5 },
  price: { fontFamily: F.serif, color: '#fff', fontSize: 16, flexShrink: 0 },
  priceUnit: { fontFamily: F.mono, fontSize: 8, color: 'rgba(255,255,255,0.6)', letterSpacing: 0.64, textTransform: 'uppercase' },
  fillTrack: { height: 5, borderRadius: 99, backgroundColor: 'rgba(255,255,255,0.16)', marginTop: 13, overflow: 'hidden' },
  fillBar: { position: 'absolute', left: 0, top: 0, bottom: 0, borderRadius: 99 },
});
