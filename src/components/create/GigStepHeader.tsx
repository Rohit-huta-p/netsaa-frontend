// netsa-mobile/src/components/create/GigStepHeader.tsx
//
// Gig create-flow header (v2 redesign — "progress + underline tabs").
// Replaces the old back-chip · title · mini-dot rail with the mockup's
// three-row header (DOCS/04-design/mockups/gigform-v2-finalized-mockup.html):
//
//   1. topRow   — a single "Dashboard" button (home icon), right-aligned.
//                 It does NOT navigate directly; it asks the parent to open
//                 the leave sheet (Save draft / Discard / Keep editing).
//   2. progRow  — "N% Complete" · a thin animated bar · "N left".
//   3. tabbar   — the six step titles as an underline tab bar (caps/mono,
//                 orange underline + status dot on the active tab). Behaviour
//                 stays a stepper: tapping a title jumps to that step. The
//                 active tab auto-centres in a horizontal scroller (the same
//                 measure-then-scroll idea as EditModalTabBar, but an underline
//                 indicator rather than a sliding pill).
//
// Colours come from the shared formTokens (the current near-black form scale);
// the A·Minimal #121216 surface re-skin is a separate change so this one stays
// a structural swap and can't ship a half-painted background.

import React, { useCallback, useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Home } from 'lucide-react-native';
import { SURFACE, BORDER, ACCENT, TEXT, FONT } from '@/constants/formTokens';

export interface GigStepHeaderProps {
  /** 1-based index of the current step. */
  page: number;
  /** Total number of steps. */
  totalPages: number;
  /** Visible tab labels, one per step (e.g. "The gig", "When & where"). */
  titles: string[];
  /** Short labels used only for accessibility ("Gig", "Where", …). */
  shortLabels: string[];
  /** 0→1 progress value, animated by the parent as the step changes. */
  progressAnim: Animated.Value;
  /** Jump to a step (1-based). */
  onJump: (page: number) => void;
  /** Leave the flow (parent opens the leave sheet). */
  onExit: () => void;
}

/** Idle status-dot ring — the one micro-colour with no exact token yet. */
const DOT_IDLE = '#4A4A55';

export default function GigStepHeader({
  page,
  totalPages,
  titles,
  shortLabels,
  progressAnim,
  onJump,
  onExit,
}: GigStepHeaderProps) {
  const pct = Math.round((page / totalPages) * 100);
  const left = Math.max(0, totalPages - page);

  // ── Underline indicator + active-tab auto-centre ──
  // Measure the strip's viewport width and each tab's rect from onLayout (no
  // hardcoded centre offset), then slide a 2px underline to the active tab and
  // scroll it to the middle.
  const scrollRef = useRef<ScrollView>(null);
  const stripWidth = useRef(0);
  const tabLayouts = useRef<Record<number, { x: number; w: number }>>({});
  const underlineX = useRef(new Animated.Value(0)).current;
  const underlineW = useRef(new Animated.Value(0)).current;
  const seated = useRef(false); // true once the underline has really been placed

  // Returns true only when it actually placed the underline (the active tab's
  // geometry is known). On mount the tabs haven't laid out yet, so the effect's
  // first call no-ops and the onLayout handlers below do the real first seat.
  // The scrollTo is best-effort and re-runs from onStripLayout once the
  // viewport width is known.
  const placeUnderline = useCallback(
    (animated: boolean): boolean => {
      const l = tabLayouts.current[page];
      if (!l) return false;
      const duration = animated ? 240 : 0;
      Animated.timing(underlineX, {
        toValue: l.x,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
      Animated.timing(underlineW, {
        toValue: l.w,
        duration,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      }).start();
      if (stripWidth.current > 0) {
        const target = Math.max(0, l.x + l.w / 2 - stripWidth.current / 2);
        scrollRef.current?.scrollTo({ x: target, animated });
      }
      return true;
    },
    [page, underlineX, underlineW],
  );

  // Re-centre when the step changes. Mark "seated" only once a placement
  // succeeds, so a mount-time no-op doesn't lock out the onLayout seat.
  useEffect(() => {
    if (placeUnderline(seated.current)) seated.current = true;
  }, [page, placeUnderline]);

  const onStripLayout = (e: LayoutChangeEvent) => {
    stripWidth.current = e.nativeEvent.layout.width;
    // Viewport width is now known — place + scroll the active tab (re-scrolls
    // if it was placed before the width arrived).
    if (placeUnderline(seated.current)) seated.current = true;
  };

  const onTabLayout = (stepNo: number) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    tabLayouts.current[stepNo] = { x, w: width };
    // Seat the underline the moment the active tab's geometry first arrives.
    if (stepNo === page && placeUnderline(seated.current)) seated.current = true;
  };

  return (
    <View style={s.hdr}>
      {/* 1 · topRow — Dashboard (leave) */}
      <View style={s.topRow}>
        <Pressable
          onPress={onExit}
          style={s.dash}
          accessibilityRole="button"
          accessibilityLabel="Leave — go to dashboard"
          hitSlop={8}
        >
          <Home size={15} color={TEXT.icon} />
          <Text style={s.dashTxt}>Dashboard</Text>
        </Pressable>
      </View>

      {/* 2 · progRow — N% Complete · bar · N left */}
      <View style={s.progRow}>
        <Text style={s.progMeta} accessibilityLabel={`${pct} percent complete`}>
          <Text style={s.progPct}>{pct}%</Text> Complete
        </Text>
        <View style={s.progBar}>
          <Animated.View
            style={[
              s.progFill,
              {
                width: progressAnim.interpolate({
                  inputRange: [0, 1],
                  outputRange: ['0%', '100%'],
                }),
              },
            ]}
          />
        </View>
        <Text style={s.progLeft}>{left} left</Text>
      </View>

      {/* 3 · underline tab bar */}
      <View style={s.tabbarWrap}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          onLayout={onStripLayout}
          contentContainerStyle={s.tabrow}
          keyboardShouldPersistTaps="handled"
        >
          {/* animated underline — bottom of the active tab */}
          <Animated.View
            pointerEvents="none"
            style={[s.underline, { width: underlineW, transform: [{ translateX: underlineX }] }]}
          />
          {titles.map((label, i) => {
            const stepNo = i + 1;
            const isActive = stepNo === page;
            const isDone = stepNo < page;
            return (
              <Pressable
                key={label}
                onPress={() => onJump(stepNo)}
                onLayout={onTabLayout(stepNo)}
                style={s.tab}
                accessibilityRole="button"
                accessibilityState={{ selected: isActive }}
                accessibilityLabel={`Go to step ${stepNo}: ${shortLabels[i] ?? label}`}
                hitSlop={{ top: 6, bottom: 6 }}
              >
                <Text
                  style={[s.tabTxt, isDone && s.tabTxtDone, isActive && s.tabTxtActive]}
                  numberOfLines={1}
                >
                  {label}
                </Text>
                <View style={[s.tdot, (isDone || isActive) && s.tdotOn]} />
              </Pressable>
            );
          })}
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hdr: { backgroundColor: SURFACE.header },

  // topRow
  topRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2 },
  dash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: SURFACE.chip,
    borderWidth: 1,
    borderColor: BORDER.muted,
  },
  dashTxt: { fontFamily: FONT.semibold, fontSize: 13, color: TEXT.icon },

  // progRow
  progRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10 },
  progMeta: { fontFamily: FONT.mono, fontSize: 10, letterSpacing: 0.5, color: TEXT.meta, textTransform: 'uppercase' },
  progPct: { color: TEXT.label },
  progBar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: SURFACE.inset, overflow: 'hidden' },
  progFill: { height: '100%', backgroundColor: ACCENT.primary, borderRadius: 2 },
  progLeft: { fontFamily: FONT.mono, fontSize: 10, letterSpacing: 0.5, color: TEXT.meta, textTransform: 'uppercase' },

  // tab bar
  tabbarWrap: { borderBottomWidth: 1, borderBottomColor: BORDER.separator },
  tabrow: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingHorizontal: 16 },
  underline: { position: 'absolute', left: 0, bottom: 0, height: 2, borderRadius: 2, backgroundColor: ACCENT.primary },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 11, paddingBottom: 12 },
  tabTxt: { fontFamily: FONT.mono, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: TEXT.meta },
  tabTxtDone: { color: TEXT.secondary },
  tabTxtActive: { color: TEXT.label },
  tdot: { width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.5, borderColor: DOT_IDLE, backgroundColor: 'transparent' },
  tdotOn: { backgroundColor: ACCENT.primary, borderColor: ACCENT.primary },
});
