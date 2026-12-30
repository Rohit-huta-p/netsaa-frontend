// A piece of a step's form in its three places: today's screen, the screen behind the guided
// sheet (a button that opens the question), and inside the sheet (the live input).
import React from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { Field, type FieldProps } from '@/components/auth/register-kit/Field';
import type { useGuidedSheet } from './useGuidedSheet';

type Sheet = ReturnType<typeof useGuidedSheet>;

export type Guided =
    | { at: 'screen'; open: (name: string) => void }
    | { at: 'sheet'; current: string; inputProps: Sheet['inputProps']; next: Sheet['next']; advance: Sheet['advance'] };

// Web: nothing inside a tap target can be tabbed to.
const inert = (node: any) => { if (Platform.OS === 'web') node?.toggleAttribute?.('inert', true); };

// iPhone number pads have no return key, so the sheet could not move on.
const RETURN_KEYBOARD = Platform.OS === 'ios'
    ? 'numbers-and-punctuation' as const
    : Platform.OS === 'web' && typeof navigator !== 'undefined' && /iPhone|iPad|iPod/.test(navigator.userAgent)
        ? 'default' as const
        : null;
const NUMBER_PADS = ['phone-pad', 'number-pad', 'numeric', 'decimal-pad'];

export function GuidedSlot({ guided, name, label, value, children }: {
    guided?: Guided;
    name: string;
    /** Read out with the value on the screen behind the sheet. */
    label: string;
    value: string;
    children: React.ReactNode;
}) {
    if (!guided) return <>{children}</>;

    if (guided.at === 'screen') {
        // The button lies over the form, not around it: fields hold buttons of their own,
        // and web does not allow one inside another.
        return (
            <View>
                <View ref={inert} style={styles.untouchable} aria-hidden>{children}</View>
                <Pressable
                    testID={`guided-open-${name}`}
                    style={StyleSheet.absoluteFill}
                    onPress={() => guided.open(name)}
                    accessibilityRole="button"
                    accessibilityLabel={`${label}, ${value || 'not filled in'}`}
                />
            </View>
        );
    }

    // Every question stays mounted so focus can move input to input without the keyboard
    // dropping. The others sit on top, invisible but still able to take focus. Inputs never
    // move on screen: only the words around them slide (see Page).
    const current = guided.current === name;
    return (
        // collapsable: a phone drops the keyboard if the input changes parent (see GuidedSheet).
        <View style={current ? styles.current : styles.parked} aria-hidden={!current} testID={`guided-slot-${name}`} collapsable={false}>
            {children}
        </View>
    );
}

export function GuidedField({ guided, name, ...field }: FieldProps & { guided?: Guided; name: string }) {
    const inSheet = guided?.at === 'sheet' ? {
        ...guided.inputProps(name),
        ...(field.multiline && { blurOnSubmit: true }), // react-native-web submits a text area only with this
        ...(RETURN_KEYBOARD && NUMBER_PADS.includes(field.keyboardType ?? '') && { keyboardType: RETURN_KEYBOARD }),
        sheet: true, label: undefined, optional: false, helper: undefined, icon: undefined,
    } : null;
    return (
        <GuidedSlot
            guided={guided}
            name={name}
            label={field.label ?? name}
            // A password is never read out.
            value={field.secureTextEntry ? (field.value ? 'entered' : '') : field.value ?? ''}
        >
            <Field {...field} {...inSheet} {...(guided?.at === 'screen' && { editable: false, tabIndex: -1 as const })} />
        </GuidedSlot>
    );
}

const styles = StyleSheet.create({
    untouchable: { pointerEvents: 'none' },
    current: { flexShrink: 1 },
    parked: { position: 'absolute', left: 0, right: 0, top: 0, opacity: 0, pointerEvents: 'none' },
});
