/**
 * InlineEdit — an in-place editable text field for the event "Edit in Preview"
 * surface. Unlike the composer's card-styled `TextField` (used by the P2/P3 focused
 * sheets), this keeps the section's OWN typography: the title stays serif, About stays
 * body copy. In place of a static underline, the field that is being edited shows the
 * V1 focus glow (EditFocusGlow) and drops the caret at the end of the text; an unfocused
 * field is just its text + a small pencil. Purely presentational; saving is the caller's
 * (debounced) job via `onChangeText`.
 */
import { forwardRef, useImperativeHandle, useRef, useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, Platform, type TextStyle, type StyleProp } from 'react-native';
import { Pencil } from 'lucide-react-native';
import EditFocusGlow from './EditFocusGlow';
import { useCaretToEnd } from './useCaretToEnd';

const ORANGE = '#FF6B35';

interface Props {
  value: string;
  onChangeText: (v: string) => void;
  /** The read-only text style this field replaces — inherited so edit looks like view. */
  textStyle?: StyleProp<TextStyle>;
  placeholder?: string;
  multiline?: boolean;
  /** Grow the field to its content EXACTLY (no reserved extra line) — for the title,
   *  which is usually one line but must wrap. On native a non-scrolling multiline input
   *  auto-sizes; on web (where that doesn't size down) a hidden Text measures the content
   *  and the input overlays it. About does NOT pass this, so its path is unchanged. */
  autoGrow?: boolean;
  /** White pencil for use over the dark hero photo. */
  onHero?: boolean;
  accessibilityLabel?: string;
  /** Fired on blur so the caller can flush a pending save immediately. */
  onCommit?: () => void;
  /** Hide the built-in pencil — the caller supplies its own affordance (e.g. a pencil at
   *  the end of the section title) and focuses the field via the exposed ref. */
  hidePencil?: boolean;
}

/** Imperative handle so a caller can focus the field (e.g. from a title-row pencil). */
export type InlineEditHandle = { focus: () => void };

const InlineEdit = forwardRef<InlineEditHandle, Props>(function InlineEdit({
  value, onChangeText, textStyle, placeholder, multiline, autoGrow, onHero, accessibilityLabel, onCommit, hidePencil,
}: Props, fwdRef) {
  const ref = useRef<TextInput>(null);
  useImperativeHandle(fwdRef, () => ({ focus: () => ref.current?.focus() }), []);
  const [focused, setFocused] = useState(false);
  const { selection, caretToEnd, onSelectionChange } = useCaretToEnd(value);
  // Multiline inputs don't auto-grow on web (RN clips to the initial height), so track
  // the content height and apply it — otherwise long About copy is cut to ~2 rows.
  const [height, setHeight] = useState(0);
  const penColor = onHero ? 'rgba(255,255,255,0.92)' : ORANGE;
  // On web a non-scrolling multiline input still reserves rows, so size it from a hidden Text.
  const webGrow = autoGrow && Platform.OS === 'web';

  const field = (
    <TextInput
      ref={ref}
      value={value}
      onChangeText={onChangeText}
      onFocus={() => { setFocused(true); caretToEnd(); }}
      onBlur={() => { setFocused(false); onCommit?.(); }}
      selection={selection}
      onSelectionChange={onSelectionChange}
      placeholder={placeholder}
      placeholderTextColor={onHero ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.3)'}
      multiline={multiline || autoGrow}
      // Native: a non-scrolling multiline input grows to its content exactly (no reserved line).
      scrollEnabled={autoGrow ? false : undefined}
      // Only the plain multiline path (About) tracks height; autoGrow sizes another way.
      onContentSizeChange={multiline && !autoGrow ? (e) => setHeight(e.nativeEvent.contentSize.height) : undefined}
      style={webGrow
        ? [textStyle, styles.input, StyleSheet.absoluteFill]
        : [textStyle, styles.input, multiline && !autoGrow && height ? { height } : null]}
      accessibilityLabel={accessibilityLabel}
    />
  );

  return (
    <View style={styles.wrap}>
      <EditFocusGlow visible={focused} />
      <View style={[styles.row, (multiline || autoGrow) && styles.rowMultiline]}>
        {webGrow ? (
          // The hidden Text wraps naturally and sizes the box to its content; the input
          // overlays it, so there is never a reserved empty line.
          <View style={styles.grow}>
            <Text style={[textStyle, styles.ghost]}>{value || placeholder || ' '}</Text>
            {field}
          </View>
        ) : field}
        {hidePencil ? null : (
          <Pressable
            onPress={() => ref.current?.focus()}
            hitSlop={8}
            style={styles.pen}
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ? `Edit ${accessibilityLabel}` : 'Edit'}
          >
            <Pencil size={11} color={penColor} strokeWidth={2} />
          </Pressable>
        )}
      </View>
    </View>
  );
});

export default InlineEdit;

const styles = StyleSheet.create({
  // Zero-size wrapper: edit mode must sit EXACTLY where the read-only text sits (no added
  // gaps) — the field should look identical to preview, just with the pencil + focus glow.
  wrap: { position: 'relative' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rowMultiline: { alignItems: 'flex-start' },
  grow: { flex: 1, position: 'relative' },
  ghost: { opacity: 0 },
  input: {
    flex: 1,
    padding: 0,
    // color/font inherited from textStyle; no underline — the glow marks the active field
  },
  pen: { paddingTop: 2, paddingHorizontal: 2, flexShrink: 0 },
});
