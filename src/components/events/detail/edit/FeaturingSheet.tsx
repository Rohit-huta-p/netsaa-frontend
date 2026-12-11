/**
 * FeaturingSheet — the host edits the "Featuring" line-up here, in Edit-in-Preview.
 *
 * Opened from a performer card's pencil, or the "Add a performer" button, in the body.
 * Mirrors the composer's people step: a list of who's added (NETSA person → remove;
 * guest → invite ✈, then "Invited"), plus PeopleSearchFieldV4 to add someone — pick a
 * real NETSA profile (→ userId, no invite) or type a name and invite them. Writes through
 * the useEventEdit controller (add / invite / remove), which debounce-saves like every
 * other edit. Reuses FieldSheet (sheet chrome) + PeopleSearchFieldV4 + InviteSheetV4.
 */
import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, Pressable, Image } from 'react-native';
import { X, Send, Check } from 'lucide-react-native';
import type { PersonV4 } from '@/components/events/composer/v4/composerForm';
import PeopleSearchFieldV4, { type PickedPerson } from '@/components/events/composer/v4/PeopleSearchFieldV4';
import InviteSheetV4 from '@/components/events/composer/v4/InviteSheetV4';
import { C, F } from '@/components/events/composer/v4/theme';
import { initials } from '@/lib/eventDetailV3';
import FieldSheet from './FieldSheet';

export default function FeaturingSheet({
  visible, people, roleLabel, onAddPicked, onAddPlain, onMarkInvited, onRemove, onClose,
}: {
  visible: boolean;
  people: PersonV4[];
  roleLabel: string;
  onAddPicked: (p: PickedPerson) => void;
  onAddPlain: (name: string) => void;
  onMarkInvited: (index: number) => void;
  onRemove: (index: number) => void;
  onClose: () => void;
}) {
  const [invitingIndex, setInvitingIndex] = useState<number | null>(null);
  const existingUserIds = new Set(people.filter((p) => p.userId).map((p) => p.userId!));
  // If the whole sheet is dismissed mid-invite, drop the invite sub-state too.
  useEffect(() => { if (!visible) setInvitingIndex(null); }, [visible]);

  return (
    <FieldSheet visible={visible} title="Featuring" sub="Teachers, performers, special guests — optional." onClose={onClose}>
        <Text style={st.lead}>Add anyone attendees should know about. Search NETSA, or add a name and invite them.</Text>

        {people.length ? (
          <View style={st.list}>
            {people.map((p, i) => {
              const onNetsa = !!p.userId;
              return (
                <View key={i} style={st.person}>
                  {p.avatarUrl && onNetsa ? (
                    <Image source={{ uri: p.avatarUrl }} style={st.pavt} />
                  ) : (
                    <View style={[st.pavt, st.pavtInit]}><Text style={st.pavtTxt}>{initials(p.displayName || '?')}</Text></View>
                  )}
                  <View style={st.pmeta}>
                    <Text style={st.pname} numberOfLines={1}>{p.displayName}</Text>
                    <Text style={st.prole} numberOfLines={1}>{p.role}{onNetsa ? ' · on NETSA' : ''}</Text>
                  </View>
                  {onNetsa ? null : p.invited ? (
                    <View style={st.invited}><Check size={10} color={C.green} strokeWidth={2.8} /><Text style={st.invitedTxt}>Invited</Text></View>
                  ) : (
                    <Pressable onPress={() => setInvitingIndex(i)} hitSlop={6} style={st.inviteBtn} accessibilityRole="button" accessibilityLabel={`Invite ${p.displayName}`}>
                      <Send size={14} color={C.orange} />
                    </Pressable>
                  )}
                  <Pressable onPress={() => onRemove(i)} hitSlop={6} style={st.del} accessibilityRole="button" accessibilityLabel={`Remove ${p.displayName}`}>
                    <X size={13} color={C.dim} />
                  </Pressable>
                </View>
              );
            })}
          </View>
        ) : (
          <Text style={st.empty}>No one added yet — search below to add someone.</Text>
        )}

        <PeopleSearchFieldV4
          roleLabel={roleLabel}
          existingUserIds={existingUserIds}
          onPick={onAddPicked}
          onAddPlain={onAddPlain}
        />

        {/* Nested INSIDE the sheet (not a sibling) so iOS presents this Modal over the
            sheet — a second Modal rendered as a sibling of an already-open one may not
            show on iOS. It portals out of the ScrollView, so it adds no in-flow layout. */}
        <InviteSheetV4
          person={invitingIndex != null ? people[invitingIndex] ?? null : null}
          onClose={() => setInvitingIndex(null)}
          onShared={() => { if (invitingIndex != null) onMarkInvited(invitingIndex); }}
        />
      </FieldSheet>
  );
}

const st = StyleSheet.create({
  lead: { fontFamily: F.body, fontSize: 13, color: C.dim, lineHeight: 18, marginBottom: 16 },
  list: { gap: 8, marginBottom: 14 },
  person: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 11, paddingVertical: 9, borderRadius: 12, backgroundColor: C.well, borderWidth: 1, borderColor: C.border },
  pavt: { width: 30, height: 30, borderRadius: 15, backgroundColor: C.card },
  pavtInit: { alignItems: 'center', justifyContent: 'center' },
  pavtTxt: { fontFamily: F.semibold, fontSize: 11, color: C.t3 },
  pmeta: { flex: 1, minWidth: 0 },
  pname: { fontFamily: F.semibold, fontSize: 13, color: C.t2 },
  prole: { fontFamily: F.body, fontSize: 11, color: C.dim, marginTop: 1 },
  inviteBtn: { width: 28, height: 28, borderRadius: 14, backgroundColor: C.orangeSoft, alignItems: 'center', justifyContent: 'center' },
  invited: { flexDirection: 'row', alignItems: 'center', gap: 3, backgroundColor: C.greenSoft, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  invitedTxt: { fontFamily: F.mono, fontSize: 9.5, color: C.green, textTransform: 'uppercase', letterSpacing: 0.4 },
  del: { width: 26, height: 26, borderRadius: 7, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  empty: { fontFamily: F.body, fontSize: 12.5, color: C.dim, paddingVertical: 8 },
});
