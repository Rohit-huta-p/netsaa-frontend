/**
 * EditablePeopleList — the "Featuring" line-up as the host edits it in Edit-in-Preview.
 *
 * Preview keeps the avatar cards (PersonRow / PersonCard in the body); when the host taps
 * the section's title pencil, each performer becomes an in-place pair of fields — name +
 * role — with a remove (×), and an "Add a performer" row at the end. The avatar stays so
 * the row still reads as the same person; `userId` / `avatarUrl` / invite status are owned
 * by the controller and spread through untouched, so editing a linked or joined performer's
 * text never strips them. The row being edited shows the V1 focus glow and drops the caret
 * at the end. Purely presentational; the caller (useEventEdit) debounces saves.
 */
import { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import { X, UserPlus } from 'lucide-react-native';
import { initials } from '@/lib/eventDetailV3';
import type { PersonV4 } from '@/components/events/composer/v4/composerForm';
import EditFocusGlow from './EditFocusGlow';
import { useCaretToEnd } from './useCaretToEnd';

const ORANGE = '#FF6B35';
const T0 = '#F3EFE8';
const T2 = '#8C857B';
const HAIR = 'rgba(255,255,255,0.10)';
const AVT_COLORS = ['#8a4a2a', '#46307a', '#2c5a4a', '#6a2a44', '#2a4a6a'];

interface Props {
  people: PersonV4[];
  onChangeName: (index: number, value: string) => void;
  onChangeRole: (index: number, value: string) => void;
  onRemove: (index: number) => void;
  onAdd: () => void;
  onCommit?: () => void;
}

interface RowProps {
  person: PersonV4;
  index: number;
  onChangeName: (value: string) => void;
  onChangeRole: (value: string) => void;
  onRemove: () => void;
  onCommit?: () => void;
}

function PersonEditRow({ person, index, onChangeName, onChangeRole, onRemove, onCommit }: RowProps) {
  const [focused, setFocused] = useState(false);
  const name = useCaretToEnd(person.displayName);
  const role = useCaretToEnd(person.role);
  const linked = !!person.avatarUrl && !person.invited;

  return (
    <View style={styles.rowWrap}>
      <EditFocusGlow visible={focused} radius={10} />
      <View style={styles.row}>
        {linked ? (
          <ExpoImage source={{ uri: person.avatarUrl }} style={styles.avt} />
        ) : (
          <View style={[styles.avt, { backgroundColor: AVT_COLORS[index % 5] }, styles.avtInit]}>
            <Text style={styles.avtTxt}>{initials(person.displayName || '?')}</Text>
          </View>
        )}
        <View style={styles.fields}>
          <TextInput
            value={person.displayName}
            onChangeText={onChangeName}
            onFocus={() => { setFocused(true); name.caretToEnd(); }}
            onBlur={() => { setFocused(false); onCommit?.(); }}
            selection={name.selection}
            onSelectionChange={name.onSelectionChange}
            placeholder="Performer name"
            placeholderTextColor="rgba(255,255,255,0.3)"
            style={[styles.input, styles.name]}
            accessibilityLabel="Performer name"
          />
          <TextInput
            value={person.role}
            onChangeText={onChangeRole}
            onFocus={() => { setFocused(true); role.caretToEnd(); }}
            onBlur={() => { setFocused(false); onCommit?.(); }}
            selection={role.selection}
            onSelectionChange={role.onSelectionChange}
            placeholder="Their role — e.g. lead · Kathak"
            placeholderTextColor="rgba(255,255,255,0.3)"
            style={[styles.input, styles.role]}
            accessibilityLabel="Performer role"
          />
        </View>
        <Pressable
          onPress={onRemove}
          hitSlop={6}
          style={styles.del}
          accessibilityRole="button"
          accessibilityLabel="Remove performer"
        >
          <X size={13} color={T2} />
        </Pressable>
      </View>
    </View>
  );
}

export default function EditablePeopleList({ people, onChangeName, onChangeRole, onRemove, onAdd, onCommit }: Props) {
  return (
    <View>
      {people.map((p, i) => (
        <PersonEditRow
          key={`feat-${i}`}
          person={p}
          index={i}
          onChangeName={(v) => onChangeName(i, v)}
          onChangeRole={(v) => onChangeRole(i, v)}
          onRemove={() => onRemove(i)}
          onCommit={onCommit}
        />
      ))}
      <Pressable onPress={onAdd} style={styles.addrow} accessibilityRole="button" accessibilityLabel="Add a performer">
        <UserPlus size={14} color={ORANGE} />
        <Text style={styles.addTxt}>Add a performer</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  rowWrap: { position: 'relative' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderTopWidth: 1, borderTopColor: HAIR },
  avt: { width: 38, height: 38, borderRadius: 19, flexShrink: 0 },
  avtInit: { alignItems: 'center', justifyContent: 'center' },
  avtTxt: { fontFamily: 'Outfit-SemiBold', fontSize: 13, color: '#F3EFE8' },
  fields: { flex: 1, gap: 1 },
  input: { padding: 0 },
  name: { fontFamily: 'Outfit-SemiBold', fontSize: 15, color: T0 },
  role: { fontFamily: 'Outfit-Regular', fontSize: 13, color: T2 },
  del: { width: 24, height: 24, borderRadius: 7, borderWidth: 1, borderColor: HAIR, alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  addrow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 40, borderWidth: 1, borderStyle: 'dashed', borderColor: HAIR, borderRadius: 11, marginTop: 12 },
  addTxt: { fontFamily: 'Outfit-SemiBold', fontSize: 13, color: ORANGE },
});
