import React, { useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, KeyboardAvoidingView, Platform, Animated, Easing } from 'react-native';
import { useComposerStoreV4, type V4Step } from './useComposerStoreV4';
import { useComposerVideoPoll } from './useComposerVideoPoll';
import { FooterBar } from './ui';
import ComposerTabHeader from './ComposerTabHeader';
import { C, F } from './theme';
import Step1Event from './steps/Step1Event';
import Step2WhereWhen from './steps/Step2WhereWhen';
import Step3Spots from './steps/Step3Spots';
import Step4Register from './steps/Step4Register';
import Step5Describe from './steps/Step5Describe';
import StepFeaturing from './steps/StepFeaturing';
import Step6Publish from './steps/Step6Publish';

const STEP_LABELS = ['Event', 'Where', 'Tickets', 'Register', 'Describe', 'Featuring', 'Review'];
const STEP_SHORT = ['Event', 'Where', 'Tickets', 'Register', 'Describe', 'Featuring', 'Review'];
const TOTAL = STEP_LABELS.length;

// The per-step editorial serif headline. It used to live in the header strip;
// when the underline tab bar took over navigation (matching the gig form), the
// title moved here so the composer keeps its voice as a lead at the top of each
// step's body.
const STEP_TITLE: Record<number, string> = {
  1: 'What are you putting on?',
  2: 'When and where?',
  3: 'Who can come, and the price?',
  4: 'How do people get in?',
  5: 'Tell people about it.',
  6: 'Who’s featured?',
  7: 'A last look.',
};

export default function ComposerShellV4({ onPublish, onClose, publishing }: {
  onPublish: () => void; onClose: () => void; publishing?: boolean;
}) {
  const step = useComposerStoreV4((s) => s.step);
  const editMode = useComposerStoreV4((s) => s.editMode);
  const next = useComposerStoreV4((s) => s.next);
  const back = useComposerStoreV4((s) => s.back);
  const setStep = useComposerStoreV4((s) => s.setStep);
  const scrollRef = useRef<ScrollView>(null);
  const progress = useRef(new Animated.Value(step / TOTAL)).current;

  // Keep Mux reel polling alive across step changes (steps mount/unmount).
  useComposerVideoPoll();

  // Glide the progress bar and reset the scroll to the top on every step change
  // (Next, Back, or a tab jump), so a new step never lands mid-scroll.
  useEffect(() => {
    Animated.timing(progress, {
      toValue: step / TOTAL, duration: 320, easing: Easing.out(Easing.cubic), useNativeDriver: false,
    }).start();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [step, progress]);

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1, backgroundColor: C.bg }}>
      {/* Progress + underline-tab header (gig create-flow pattern). Free jump to
          any step; no per-step validation; Back lives in the footer. The
          Dashboard button asks the parent to leave (opens the leave sheet). */}
      <ComposerTabHeader
        page={step}
        totalPages={TOTAL}
        titles={STEP_LABELS}
        shortLabels={STEP_SHORT}
        progressAnim={progress}
        onJump={(n) => setStep(n as V4Step)}
        onExit={onClose}
      />

      <ScrollView ref={scrollRef} style={{ flex: 1 }} contentContainerStyle={st.scroll} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
        <Text style={st.lead}>{STEP_TITLE[step]}</Text>
        {step === 1 ? <Step1Event /> : null}
        {step === 2 ? <Step2WhereWhen /> : null}
        {step === 3 ? <Step3Spots /> : null}
        {step === 4 ? <Step4Register /> : null}
        {step === 5 ? <Step5Describe /> : null}
        {step === 6 ? <StepFeaturing /> : null}
        {step === 7 ? <Step6Publish /> : null}
      </ScrollView>

      <FooterBar
        left={step > 1 ? { label: 'Back', onPress: back, icon: 'back' } : undefined}
        right={step < 7
          ? { label: 'Next', onPress: next, icon: 'next' }
          : {
              label: publishing
                ? (editMode ? 'Saving…' : 'Publishing…')
                : (editMode ? 'Save changes' : 'Publish'),
              onPress: onPublish, icon: 'check', disabled: publishing,
            }}
      />
    </KeyboardAvoidingView>
  );
}

const st = StyleSheet.create({
  scroll: { paddingHorizontal: 20, paddingTop: 18, paddingBottom: 120 },
  lead: { fontFamily: F.serif, fontSize: 23, color: C.t1, letterSpacing: -0.3, lineHeight: 28, marginBottom: 14 },
});
