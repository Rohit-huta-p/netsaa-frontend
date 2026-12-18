// Event composer header — "progress + underline tabs".
//
// A self-contained clone of the gig create-flow's GigStepHeader (src/components/
// create/GigStepHeader.tsx, PR #234), painted with the composer's own C/F tokens
// (the A·Minimal #121216 scale) so the event composer stays decoupled from the
// gig form's formTokens. Three rows:
//
//   1. topRow  — a single right-aligned "Dashboard" button (home icon) that asks
//                the parent to leave (→ opens the LeaveComposerSheet), NOT a
//                direct navigation. There is no back chip; Back lives in the footer.
//   2. progRow — "N% Complete" · a thin animated bar · "N left".
//   3. tabbar  — the step titles as an underline tab bar (caps/mono, orange
//                underline + status dot on the active tab). Behaviour stays a
//                stepper: tapping a title jumps to that step. The active tab
//                auto-centres in a horizontal scroller (measure-then-scroll).
//
// Fully prop-driven and holds no form state.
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
import { C, F } from './theme';

export interface ComposerTabHeaderProps {
  /** 1-based index of the current step. */
  page: number;
  /** Total number of steps. */
  totalPages: number;
  /** Visible tab labels, one per step (e.g. "Event", "Where"). */
  titles: string[];
  /** Short labels used only for accessibility. */
  shortLabels: string[];
  /** 0→1 progress value, animated by the parent as the step changes. */
  progressAnim: Animated.Value;
  /** Jump to a step (1-based). */
  onJump: (page: number) => void;
  /** Leave the flow (parent opens the leave sheet). */
  onExit: () => void;
}

/** Idle status-dot ring — the one micro-colour with no exact token. */
const DOT_IDLE = '#4A4A55';

export default function ComposerTabHeader({
  page,
  totalPages,
  titles,
  shortLabels,
  progressAnim,
  onJump,
  onExit,
}: ComposerTabHeaderProps) {
  const pct = Math.round((page / totalPages) * 100);
  const left = Math.max(0, totalPages - page);

  // ── Underline indicator + active-tab auto-centre ──
  // Measure the strip's viewport width and each tab's rect from onLayout, then
  // slide a 2px underline to the active tab and scroll it to the middle.
  const scrollRef = useRef<ScrollView>(null);
  const stripWidth = useRef(0);
  const tabLayouts = useRef<Record<number, { x: number; w: number }>>({});
  const underlineX = useRef(new Animated.Value(0)).current;
  const underlineW = useRef(new Animated.Value(0)).current;
  const seated = useRef(false); // true once the underline has really been placed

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
    if (placeUnderline(seated.current)) seated.current = true;
  };

  const onTabLayout = (stepNo: number) => (e: LayoutChangeEvent) => {
    const { x, width } = e.nativeEvent.layout;
    tabLayouts.current[stepNo] = { x, w: width };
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
          <Home size={15} color={C.t4} />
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
  hdr: { backgroundColor: C.header },

  // topRow
  topRow: { flexDirection: 'row', justifyContent: 'flex-end', paddingHorizontal: 16, paddingTop: 10, paddingBottom: 2 },
  dash: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    height: 34,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: C.card2,
    borderWidth: 1,
    borderColor: C.border2,
  },
  dashTxt: { fontFamily: F.semibold, fontSize: 13, color: C.t4 },

  // progRow
  progRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 10 },
  progMeta: { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.5, color: C.dim2, textTransform: 'uppercase' },
  progPct: { color: C.t2 },
  progBar: { flex: 1, height: 3, borderRadius: 2, backgroundColor: C.card, overflow: 'hidden' },
  progFill: { height: '100%', backgroundColor: C.orange, borderRadius: 2 },
  progLeft: { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.5, color: C.dim2, textTransform: 'uppercase' },

  // tab bar
  tabbarWrap: { borderBottomWidth: 1, borderBottomColor: C.border },
  tabrow: { flexDirection: 'row', alignItems: 'center', gap: 22, paddingHorizontal: 16 },
  underline: { position: 'absolute', left: 0, bottom: 0, height: 2, borderRadius: 2, backgroundColor: C.orange },
  tab: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingTop: 11, paddingBottom: 12 },
  tabTxt: { fontFamily: F.mono, fontSize: 11, letterSpacing: 0.8, textTransform: 'uppercase', color: C.dim2 },
  tabTxtDone: { color: C.dim },
  tabTxtActive: { color: C.t2 },
  tdot: { width: 7, height: 7, borderRadius: 3.5, borderWidth: 1.5, borderColor: DOT_IDLE, backgroundColor: 'transparent' },
  tdotOn: { backgroundColor: C.orange, borderColor: C.orange },
});
