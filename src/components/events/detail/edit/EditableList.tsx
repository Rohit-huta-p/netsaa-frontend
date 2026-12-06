/**
 * EditableList — a string list the host edits inline on the "Edit in Preview" surface:
 * each row is an in-place TextInput with a remove (×), and an "Add …" row at the end.
 * Reused for What's-included (the strings themselves) and Day-by-day / Line-up (the
 * item titles, mapped by the caller). The row being edited shows the V1 focus glow and
 * drops the caret at the end; only one row glows at a time (it follows TextInput focus).
 * Purely presentational; the caller debounces saves.
 */
import { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, type TextStyle, type StyleProp } from 'react-native';
import { X, Plus } from 'lucide-react-native';
import EditFocusGlow from './EditFocusGlow';
import { useCaretToEnd } from './useCaretToEnd';

const ORANGE = '#FF6B35';
const T2 = '#8C857B';
const HAIR = 'rgba(255,255,255,0.10)';

interface Props {
  items: string[];
  onChangeAt: (index: number, value: string) => void;
  onRemoveAt: (index: number) => void;
  onAdd: () => void;
  addLabel: string;
  placeholder?: string;
  itemTextStyle?: StyleProp<TextStyle>;
  /** Prefix per row: a "DAY n" label (Day-by-day), a padded index chip (Line-up),
   *  or a dot (What's-included). */
  prefix?: 'dot' | 'index' | 'day';
  onCommit?: () => void;
  /** When false, rows render read-only (plain text); the section's title pencil flips this
   *  on so the rows go into edit mode and the add-row + removes appear. */
  editing?: boolean;
}

interface RowProps {
  item: string;
  index: number;
  prefix: 'dot' | 'index' | 'day';
  placeholder?: string;
  itemTextStyle?: StyleProp<TextStyle>;
  onChangeText: (value: string) => void;
  onRemove: () => void;
  onCommit?: () => void;
}

function EditableListRow({ item, index, prefix, placeholder, itemTextStyle, onChangeText, onRemove, onCommit }: RowProps) {
  const [focused, setFocused] = useState(false);
  const { selection, caretToEnd, onSelectionChange } = useCaretToEnd(item);

  return (
    <View style={styles.rowWrap}>
      <EditFocusGlow visible={focused} radius={8} />
      <View style={styles.row}>
        {prefix === 'index' ? (
          <Text style={styles.idx}>{String(index + 1).padStart(2, '0')}</Text>
        ) : prefix === 'day' ? (
          <Text style={styles.day}>DAY {index + 1}</Text>
        ) : (
          <View style={styles.dot} />
        )}
        <TextInput
          value={item}
          onChangeText={onChangeText}
          onFocus={() => { setFocused(true); caretToEnd(); }}
          onBlur={() => { setFocused(false); onCommit?.(); }}
          selection={selection}
          onSelectionChange={onSelectionChange}
          placeholder={placeholder}
          placeholderTextColor="rgba(255,255,255,0.3)"
          style={[styles.input, itemTextStyle]}
          multiline
        />
        <Pressable
          onPress={onRemove}
          hitSlop={6}
          style={styles.del}
          accessibilityRole="button"
          accessibilityLabel="Remove item"
        >
          <X size={13} color={T2} />
        </Pressable>
      </View>
    </View>
  );
}

export default function EditableList({
  items, onChangeAt, onRemoveAt, onAdd, addLabel, placeholder, itemTextStyle, prefix = 'dot', onCommit, editing,
}: Props) {
  if (!editing) {
    // Read-only until the section's title pencil turns editing on.
    return (
      <View>
        {items.map((item, i) => (
          <View key={`li-${i}`} style={styles.row}>
            {prefix === 'index' ? (
              <Text style={styles.idx}>{String(i + 1).padStart(2, '0')}</Text>
            ) : prefix === 'day' ? (
              <Text style={styles.day}>DAY {i + 1}</Text>
            ) : (
              <View style={styles.dot} />
            )}
            <Text style={[styles.input, itemTextStyle]}>{item}</Text>
          </View>
        ))}
      </View>
    );
  }
  return (
    <View>
      {items.map((item, i) => (
        <EditableListRow
          key={`li-${i}`}
          item={item}
          index={i}
          prefix={prefix}
          placeholder={placeholder}
          itemTextStyle={itemTextStyle}
          onChangeText={(v) => onChangeAt(i, v)}
          onRemove={() => onRemoveAt(i)}
          onCommit={onCommit}
        />
      ))}
      <Pressable onPress={onAdd} style={styles.addrow} accessibilityRole="button" accessibilityLabel={addLabel}>
        <Plus size={14} color={ORANGE} />
        <Text style={styles.addTxt}>{addLabel}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  rowWrap: { position: 'relative' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8, borderTopWidth: 1, borderTopColor: HAIR },
  idx: { fontFamily: 'SpaceMono-Bold', fontSize: 11, color: ORANGE, letterSpacing: 0.6, width: 26, paddingTop: 2 },
  day: { fontFamily: 'SpaceMono-Bold', fontSize: 10, color: ORANGE, letterSpacing: 0.8, width: 42, paddingTop: 3 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: ORANGE, flexShrink: 0 },
  input: { flex: 1, padding: 0, fontFamily: 'Outfit-Regular', fontSize: 13.5, lineHeight: 20, color: '#F3EFE8' },
  del: { width: 24, height: 24, borderRadius: 7, borderWidth: 1, borderColor: HAIR, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  addrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 40, borderWidth: 1, borderStyle: 'dashed', borderColor: HAIR, borderRadius: 11, marginTop: 12 },
  addTxt: { fontFamily: 'Outfit-SemiBold', fontSize: 13, color: ORANGE },
});
