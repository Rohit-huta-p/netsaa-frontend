// The guided sign-up sheet's behaviour: one question at a time, next / back / close.
// The screen owns the answers; this only decides which question is showing.
import { useRef, useState } from 'react';
import { Keyboard, Platform, type TextInput, type TextInputProps } from 'react-native';
import * as Haptics from 'expo-haptics';
import type { Side } from './Page';

export interface GuidedQuestion {
    name: string;
    /** Short name for the sheet's top line, e.g. EMAIL. */
    label: string;
    title: string;
    hint: string;
    value: string;
    /** Why this answer can't be accepted, or null. Left out where any answer will do. */
    invalid?: () => string | null;
    /** Server-side check run on next; resolves to a problem or null. */
    check?: () => Promise<string | null>;
    /** Answered from a list: don't raise the keyboard for it unless it is already up. */
    pick?: boolean;
    /** A button under the answer, on phones too, where no keyboard key moves on. */
    button?: string;
}

// Android Chrome's "next" key moves focus by itself without sending Enter; "go" sends it.
const NEXT_KEY = Platform.OS === 'web' && typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent)
    ? 'go' as const
    : 'next' as const;

const dropKeyboard = () => {
    Keyboard.dismiss();
    if (Platform.OS === 'web') (document.activeElement as HTMLElement | null)?.blur();
};

/** `step` is the sign-up step the questions belong to: each step starts with its sheet closed. */
export function useGuidedSheet(questions: GuidedQuestion[], step: number) {
    const [state, setState] = useState({ step, open: false, at: 0 });
    const [problem, setProblem] = useState<{ name: string; value: string; text: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [failures, setFailures] = useState(0); // the same error twice must still be noticed
    // Each question's input, kept so focus can move straight from one to the next.
    const inputs = useRef<Record<string, TextInput | null>>({});
    const setters = useRef<Record<string, (node: TextInput | null) => void>>({});
    // A ref, not state: a second Enter, a close or an edit during a check must be seen at once.
    const live = useRef({ step, open: false, at: 0, busy: false, run: 0, seen: false, questions });
    if (live.current.step !== step) {
        Object.assign(live.current, { step, open: false, at: 0, busy: false, seen: false, run: live.current.run + 1 });
    }
    live.current.questions = questions;

    const open = state.step === step && state.open;
    const at = state.step === step ? Math.max(0, Math.min(state.at, questions.length - 1)) : 0;
    const question: GuidedQuestion | undefined = questions[at];
    // Editing the answer clears the error that was about it.
    const error = problem && problem.name === question?.name && problem.value === question.value ? problem.text : null;

    const fail = (text: string) => {
        const { questions: list, at: index } = live.current;
        setProblem({ name: list[index].name, value: list[index].value, text });
        setFailures((n) => n + 1);
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    };

    const show = (index: number, text: string | null = null) => {
        const now = live.current;
        const target = now.questions[index];
        if (!target) return;
        // The keyboard is up if the question being left still has the cursor.
        const typing = now.open && !!inputs.current[now.questions[now.at]?.name]?.isFocused?.();
        Object.assign(now, { open: true, at: index, busy: false, seen: true, run: now.run + 1 });
        setState({ step: now.step, open: true, at: index });
        setBusy(false);
        setProblem(text ? { name: target.name, value: target.value, text } : null);
        if (text) setFailures((n) => n + 1);
        const input = inputs.current[target.name];
        // Straight from the key or tap handler: iPhone Safari only keeps the keyboard that way.
        // preventScroll: on web the sheet may still be moving into place.
        if (input && (!target.pick || typing)) (input as any).focus({ preventScroll: true });
        else dropKeyboard();
    };

    const close = () => {
        Object.assign(live.current, { open: false, busy: false, run: live.current.run + 1 });
        setState((current) => ({ ...current, open: false }));
        setBusy(false);
        setProblem(null);
        dropKeyboard(); // also takes focus off the ✕ of a sheet that is now hidden
    };

    /** On to the next question without checking this one: for an answer just picked from a list. */
    const advance = () => {
        const now = live.current;
        if (!now.open) return;
        if (now.at + 1 < now.questions.length) show(now.at + 1);
        else close(); // only after the last question
    };

    /** The keyboard's next key (or the button): accept this answer and move on. */
    const next = async () => {
        const now = live.current;
        if (!now.open || now.busy) return;
        const asked = now.questions[now.at];
        const invalid = asked.invalid?.();
        if (invalid) return fail(invalid);
        if (asked.check) {
            const { run } = now;
            now.busy = true;
            setBusy(true);
            setProblem(null);
            const text = await asked.check();
            if (run !== now.run) return; // closed or moved while checking
            now.busy = false;
            setBusy(false);
            if (now.questions[now.at].value !== asked.value) return; // edited meanwhile
            if (text) return fail(text);
        }
        advance();
    };

    const back = () => (live.current.at > 0 ? show(live.current.at - 1) : close());

    /** What a question's input needs so the keyboard drives the sheet. */
    const inputProps = (name: string) => {
        const index = questions.findIndex((q) => q.name === name);
        setters.current[name] ??= (node) => { inputs.current[name] = node; };
        return {
            ref: setters.current[name],
            accessibilityLabel: questions[index]?.title,
            enterKeyHint: NEXT_KEY,
            submitBehavior: 'submit', // native: the keyboard stays up
            blurOnSubmit: false,      // react-native-web reads only this one
            onSubmitEditing: next,
            // Web only: on a phone, -1 would make the input unfocusable.
            ...(Platform.OS === 'web' && { tabIndex: open && index === at ? 0 : -1 }),
        } satisfies Partial<TextInputProps> & { ref: unknown };
    };

    return {
        open, at, error, busy, failures, question,
        count: questions.length,
        questions,
        /** Where a question rests beside the one showing (see Page). */
        side: (name: string) => Math.sign(questions.findIndex((q) => q.name === name) - at) as Side,
        openAt: (name: string, text?: string) => show(live.current.questions.findIndex((q) => q.name === name), text),
        close, back, next, advance, inputProps,
        /** Open on arriving at the step, unless the person got there first. */
        arrive: () => { if (!live.current.seen) show(0); },
        isOpen: () => live.current.open,
    };
}
