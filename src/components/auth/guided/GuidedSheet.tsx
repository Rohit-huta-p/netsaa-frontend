// The bottom sheet that asks sign-up's questions one at a time, over the step screen.
// An overlay, not an RN <Modal>: a later step opens its own Modal (the calendar), and
// stacking two can fail on iOS. Always mounted on its step, so the inputs exist before
// the sheet opens and can be focused straight from a tap.
import React, { useEffect, useRef, useState } from 'react';
import {
    AccessibilityInfo, Keyboard, KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, View,
    useWindowDimensions, type KeyboardEvent as NativeKeyboardEvent, type TextProps,
} from 'react-native';
import Animated, {
    Easing, FadeIn, FadeOut, useAnimatedStyle, useReducedMotion, useSharedValue, withSequence, withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ChevronLeft, X } from 'lucide-react-native';
import { RK, RK_FONT, useAccent } from '@/components/auth/register-kit';
import { useWebKeyboardInset } from '@/hooks/useWebKeyboardInset';
import { Page } from './Page';
import type { useGuidedSheet } from './useGuidedSheet';

const EASE_SHEET = Easing.bezier(0.32, 0.72, 0, 1);
const WEB = Platform.OS === 'web';
const IOS = Platform.OS === 'ios';
// Android lifts the sheet this way; iPhone lifts it from the keyboard's own events (below).
const Avoider: React.ElementType = Platform.OS === 'android' ? KeyboardAvoidingView : View;
// Moving to a password box, iPhone drops the suggestion strip for a moment. A shrink this small
// is ignored so the sheet doesn't ride it down and back up.
const STRIP = 55;

// Phones move on with the keyboard's next key; with a mouse there is also a button.
const withMouse = () => WEB && typeof window !== 'undefined' && !window.matchMedia?.('(pointer: coarse)').matches;
// Pressing a sheet button must not blur the input, or the phone keyboard drops.
const keepFocus: object = WEB ? { onMouseDown: (e: { preventDefault: () => void }) => e.preventDefault() } : {};

// The words on the top line cross-fade. The question and its hint slide (see Page).
const EASE_SOFT = Easing.bezier(0.23, 1, 0.32, 1);
const FADE_IN = FadeIn.duration(360).delay(60).easing(EASE_SOFT);
const FADE_OUT = FadeOut.duration(200).easing(EASE_SOFT);
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

// Only text is remounted, each in a box of its own: never put an input inside one, as a remount
// above an input drops a phone's keyboard.
function Words({ id, live, ...text }: TextProps & { id: string; live?: boolean }) {
    return (
        <View collapsable={false} accessibilityLiveRegion={live ? 'polite' : undefined}>
            <Animated.Text key={id} entering={FADE_IN} exiting={FADE_OUT} {...text} />
        </View>
    );
}

interface Props {
    sheet: ReturnType<typeof useGuidedSheet>;
    /** The sign-up step number, shown on the sheet's top line. */
    step: number;
    children: React.ReactNode;
}

export function GuidedSheet({ sheet, step, children }: Props) {
    const { open, at, count, error, failures, busy, back: onBack, close: onClose, next: onNext } = sheet;
    const question = sheet.question!; // only rendered for a step that has questions
    const { title } = question;
    const accent = useAccent();
    const reduced = useReducedMotion();
    const insets = useSafeAreaInsets();
    const webKeyboard = useWebKeyboardInset(open);
    const [nativeKeyboard, setNativeKeyboard] = useState(0);
    const { height: windowHeight } = useWindowDimensions();
    const [height, setHeight] = useState(320);

    const shown = useSharedValue(0);
    useEffect(() => {
        const duration = reduced ? 150 : open ? 320 : 220;
        shown.set(withTiming(open ? 1 : 0, { duration, easing: EASE_SHEET }));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open]);

    // On web the sheet only rises a little: an input far off-screen would drag the page to it.
    const travel = reduced ? 0 : WEB ? 56 : height;
    const sheetStyle = useAnimatedStyle(() => {
        const v = shown.get();
        return {
            opacity: WEB || reduced ? v : v === 0 ? 0 : 1,
            transform: [{ translateY: (1 - v) * travel }],
        };
    });
    const scrimStyle = useAnimatedStyle(() => ({ opacity: shown.get() }));

    // Moving to another question, the sheet, its top line and the input stay put. An error shakes
    // the question.
    const shift = useSharedValue(0);
    const bodyStyle = useAnimatedStyle(() => ({ transform: [{ translateX: shift.get() }] }));
    useEffect(() => {
        if (!failures || !error) return;
        if (Platform.OS === 'ios') AccessibilityInfo.announceForAccessibility(error);
        if (reduced) return;
        shift.set(withSequence(
            withTiming(-7, { duration: 60 }), withTiming(6, { duration: 70 }),
            withTiming(-3, { duration: 60 }), withTiming(0, { duration: 60 }),
        ));
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [failures]);

    const held = useRef(0);
    useEffect(() => {
        if (WEB) return;
        const move = (height: number, event?: NativeKeyboardEvent) => {
            if (height === held.current || (height && height < held.current && held.current - height <= STRIP)) return;
            held.current = height;
            if (IOS && event) Keyboard.scheduleLayoutAnimation(event); // rise with the keyboard
            setNativeKeyboard(height);
        };
        const show = Keyboard.addListener(IOS ? 'keyboardWillShow' : 'keyboardDidShow', (e) => move(e.endCoordinates.height, e));
        const hide = Keyboard.addListener(IOS ? 'keyboardWillHide' : 'keyboardDidHide', (e) => move(0, e));
        return () => { show.remove(); hide.remove(); };
    }, []);

    // Escape is Android's back on a desktop. Captured, because a text input stops it bubbling.
    useEffect(() => {
        if (!WEB || !open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onBack(); };
        window.addEventListener('keydown', onKey, true);
        return () => window.removeEventListener('keydown', onKey, true);
    }, [open, onBack]);

    const buttonTab = open ? 0 : -1;
    const button = question.button ?? (withMouse() ? 'Next' : null);
    // A list with the keyboard up and little room left: fold the question away so rows still show.
    const keyboard = nativeKeyboard || webKeyboard;
    // On web the window height is already the part above the keyboard.
    const cramped = !!question.pick && keyboard > 0 && (WEB ? windowHeight : windowHeight - keyboard) < 420;

    // What each question last said under its box, so one sliding away does not change on the way.
    const said = useRef<Record<string, string>>({});
    said.current[question.name] = busy ? 'Checking…' : error ?? (cramped ? '' : question.hint);

    return (
        <View testID="guided-sheet" style={[StyleSheet.absoluteFill, styles.root, open ? styles.passThrough : styles.off]} aria-hidden={!open}>
            <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, scrimStyle]}>
                {/* The ✕ is the labelled way out; this is the tap-outside shortcut. */}
                <Pressable testID="guided-scrim" style={StyleSheet.absoluteFill} onPress={onClose} tabIndex={-1} aria-hidden />
            </Animated.View>
            {/* collapsable={false} on every wrapper whose look changes while the sheet is up: React
                Native otherwise removes and re-adds the views between them and the input as
                they change, and a phone drops the keyboard. */}
            <Avoider {...(Platform.OS === 'android' && { behavior: 'padding' })} style={[styles.avoider, open ? styles.passThrough : styles.off]} collapsable={false}>
                <Animated.View
                    collapsable={false}
                    style={[styles.sheet, { paddingBottom: nativeKeyboard || webKeyboard ? 0 : insets.bottom, marginBottom: IOS ? nativeKeyboard : webKeyboard, marginTop: Math.max(21, insets.top + 8) }, sheetStyle]}
                    testID="guided-panel"
                    onLayout={(e) => setHeight(e.nativeEvent.layout.height)}
                    role="dialog"
                    aria-modal={open}
                    aria-label={title}
                    accessibilityViewIsModal={open}
                >
                    <View style={styles.top} collapsable={false}>
                        {at > 0 && (
                            <AnimatedPressable entering={FADE_IN} testID="guided-back" onPress={onBack} style={styles.back}
                                hitSlop={8} tabIndex={buttonTab}
                                accessibilityRole="button" accessibilityLabel="Previous question" {...keepFocus}>
                                <ChevronLeft size={16} color={RK.cream} strokeWidth={2.2} />
                            </AnimatedPressable>
                        )}
                        <Words id={question.name} style={styles.eyebrow}>STEP {step} · {question.label}</Words>
                        <View style={{ flex: 1 }} />
                        {count > 1 && <Words id={question.name} style={styles.eyebrow}>{at + 1} of {count}</Words>}
                        <Pressable testID="guided-close" onPress={onClose} style={styles.close} hitSlop={8} tabIndex={buttonTab}
                            accessibilityRole="button" accessibilityLabel="Close">
                            <X size={14} color={RK.muted} strokeWidth={2.2} />
                        </Pressable>
                    </View>

                    <Animated.View style={[styles.body, bodyStyle]} collapsable={false}>
                        {!cramped && (
                            <View collapsable={false}>
                                {sheet.questions.map((q) => (
                                    <Page key={q.name} side={sheet.side(q.name)} testID={`guided-title-${q.name}`}>
                                        <Text style={styles.title} accessibilityRole={q.name === question.name ? 'header' : undefined}>{q.title}</Text>
                                    </Page>
                                ))}
                            </View>
                        )}
                        <View style={styles.answer}>{children}</View>
                        <View collapsable={false} accessibilityLiveRegion="polite">
                            {sheet.questions.map((q) => {
                                const now = q.name === question.name;
                                return (
                                    <Page key={q.name} side={sheet.side(q.name)}>
                                        <Text testID={now ? 'guided-message' : undefined} style={[styles.message, now && !!error && !busy && styles.messageError]}>
                                            {said.current[q.name] ?? q.hint}
                                        </Text>
                                    </Page>
                                );
                            })}
                        </View>
                    </Animated.View>

                    {button ? (
                        <View style={styles.foot}>
                            <Pressable testID="guided-next" onPress={onNext} disabled={busy} tabIndex={buttonTab}
                                accessibilityRole="button" style={[styles.next, { backgroundColor: accent.base }, busy && { opacity: 0.6 }]} {...keepFocus}>
                                <Text style={[styles.nextLabel, { color: accent.on }]}>{button}</Text>
                            </Pressable>
                        </View>
                    ) : (
                        <View style={{ height: 21 }} />
                    )}
                    {/* Fills the gap under the sheet while the keyboard is briefly shorter. */}
                    {IOS && <View style={styles.skirt} />}
                </Animated.View>
            </Avoider>
        </View>
    );
}

// Spacing and type follow the mockup: 3 · 5 · 8 · 13 · 21 · 34 · 55, and 10 / 13 / 16 / 21.
const styles = StyleSheet.create({
    // `clip` (web) cannot be scrolled, so focusing the rising input never moves the page.
    root: { overflow: (WEB ? 'clip' : 'hidden') as 'hidden' },
    // From the StyleSheet, not inline: react-native-web only translates `box-none` here.
    passThrough: { pointerEvents: 'box-none' },
    off: { pointerEvents: 'none' },
    scrim: { backgroundColor: 'rgba(5,5,8,0.62)' },
    avoider: { flex: 1, justifyContent: 'flex-end' },
    sheet: {
        // Shrinks into what the keyboard and status bar leave, so ✕ and the question stay on screen.
        width: '100%', maxWidth: 480, alignSelf: 'center', maxHeight: '88%', flexShrink: 1,
        backgroundColor: RK.surface, borderTopLeftRadius: 21, borderTopRightRadius: 21,
        borderWidth: 1, borderBottomWidth: 0, borderColor: RK.hair2,
    },
    skirt: { position: 'absolute', left: -1, right: -1, top: '100%', height: STRIP, backgroundColor: RK.surface },
    top: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 21, paddingHorizontal: 21 },
    back: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', marginVertical: -13, marginLeft: -13, marginRight: -5 },
    close: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: RK.hair2, marginVertical: -12, marginRight: -8 },
    eyebrow: { fontFamily: RK_FONT.mono, fontSize: 10, letterSpacing: 1.6, color: RK.muted, textTransform: 'uppercase' },
    // Clips the questions waiting to either side; `clip` on web cannot be scrolled to them.
    body: { flexShrink: 1, marginTop: 5, paddingHorizontal: 21, overflow: (WEB ? 'clip' : 'hidden') as 'hidden' },
    title: { fontFamily: RK_FONT.serif, fontSize: 21, lineHeight: 26, color: RK.cream, marginTop: 8, marginBottom: 13 },
    answer: { flexShrink: 1, paddingVertical: 3 },
    message: { fontFamily: RK_FONT.body, fontSize: 13, lineHeight: 18, color: RK.muted, minHeight: 36, marginTop: 8 },
    messageError: { color: RK.danger },
    foot: { paddingTop: 13, paddingHorizontal: 21, paddingBottom: 21 },
    next: { height: 55, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
    nextLabel: { fontFamily: RK_FONT.semi, fontSize: 16 },
});
