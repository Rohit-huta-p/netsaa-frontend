/**
 * InlineEdit — an in-place editable text field for the event "Edit in Preview"
 * surface. Unlike the composer's card-styled `TextField` (used by the P2/P3 focused
 * sheets), this keeps the section's OWN typography: the title stays serif, About stays
 * body copy. In place of a static underline, the field that is being edited shows the
 * V1 focus glow (EditFocusGlow) and drops the caret at the end of the text; an unfocused
 * field is just its text + a small pencil. Purely presentational; saving is the caller's
 * (debounced) job via `onChangeText`.
 */
import { useRef, useState } from 'react';
import { View, TextInput, Pressable, StyleSheet, Platform, type TextStyle, type StyleProp } from 'react-native';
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
  /** Grow the input to its content EXACTLY (no reserved extra line) — for the title,
   *  which is usually one line but must wrap. Uses scrollEnabled=false on native; on web
   *  the height is still tracked. About does NOT pass this, so its path is unchanged. */
  autoGrow?: boolean;
  /** White pencil for use over the dark hero photo. */
  onHero?: boolean;
  accessibilityLabel?: string;
  /** Fired on blur so the caller can flush a pending save immediately. */
  onCommit?: () => void;
}

export default function InlineEdit({
  value, onChangeText, textStyle, placeholder, multiline, autoGrow, onHero, accessibilityLabel, onCommit,
}: Props) {
  const ref = useRef<TextInput>(null);
  const [focused, setFocused] = useState(false);
  const { selection, caretToEnd, onSelectionChange } = useCaretToEnd(value);
  // Multiline inputs don't auto-grow on web (RN clips to the initial height), so track
  // the content height and apply it — otherwise long About copy is cut to ~2 rows.
  const [height, setHeight] = useState(0);
  const penColor = onHero ? 'rgba(255,255,255,0.92)' : ORANGE;

  return (
    <View style={styles.wrap}>
      <EditFocusGlow visible={focused} />
      <View style={[styles.row, multiline && styles.rowMultiline]}>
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
          multiline={multiline}
          scrollEnabled={autoGrow ? false : undefined}
          onContentSizeChange={multiline ? (e) => setHeight(e.nativeEvent.contentSize.height) : undefined}
          style={[textStyle, styles.input, multiline && height && (!autoGrow || Platform.OS === 'web') ? { height } : null]}
          accessibilityLabel={accessibilityLabel}
        />
        <Pressable
          onPress={() => ref.current?.focus()}
          hitSlop={8}
          style={styles.pen}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel ? `Edit ${accessibilityLabel}` : 'Edit'}
        >
          <Pencil size={11} color={penColor} strokeWidth={2} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Zero-size wrapper: edit mode must sit EXACTLY where the read-only text sits (no added
  // gaps) — the field should look identical to preview, just with the pencil + focus glow.
  // reach=1 keeps the glow hugging the text, so no padding is needed.
  wrap: { position: 'relative' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  rowMultiline: { alignItems: 'flex-start' },
  input: {
    flex: 1,
    padding: 0,
    // color/font inherited from textStyle; no underline — the glow marks the active field
  },
  pen: { paddingTop: 2, paddingHorizontal: 2, flexShrink: 0 },
});
