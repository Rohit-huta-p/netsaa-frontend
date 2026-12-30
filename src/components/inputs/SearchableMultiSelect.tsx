// src/components/inputs/SearchableMultiSelect.tsx
//
// Generic A·Minimal searchable multi-select: a field that shows the current picks
// as removable orange chips + a caret; tapping opens a panel with a search box and
// a wrap of toggleable option pills (orange + tick when selected). Data-driven —
// options are passed in; selection is controlled by the parent.
//
// Extracted from the gig board's performer-type filter
// (DOCS/04-design/mockups/gig-filters-aminimal.html) so any surface — event-type,
// performer-type, city, etc. — reuses the exact look and behaviour. Self-contained
// (A·Minimal tokens inlined), so it carries no cross-feature dependency.
//
// Two dismiss modes:
//   • default (inline) — the panel renders inline below the field and pushes
//                        content down; closed by tapping the field/caret again.
//   • overlay          — the options open as a BOTTOM SHEET in a Modal with a
//                        dimmed backdrop that closes on an outside tap. The sheet
//                        is keyboard-safe via KeyboardAvoidingView (iOS) / window
//                        resize (Android) / visualViewport (web), so the search +
//                        pills always sit above the keyboard. Opt in per use.
//
// Usage:
//   <SearchableMultiSelect
//     selected={values}                     // string[] of selected option values
//     options={[{value,label}, …]}          // data-driven option list
//     onToggle={(v) => setX(draft, v)}      // toggle one value on/off
//     placeholder="Select event types"
//     searchPlaceholder="Search event types…"
//     overlay                               // ← tap-outside-to-close, keyboard-safe sheet
//   />
//
// `single` turns it into a pick-one dropdown (with `allowCustom`: pick or type one).

import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, Pressable, TextInput, ScrollView, StyleSheet,
  Modal, KeyboardAvoidingView, Platform, useWindowDimensions, type TextInputProps,
} from 'react-native';
import { ChevronDown, Search, Check, X, Plus } from 'lucide-react-native';
import { useWebKeyboardInset } from '@/hooks/useWebKeyboardInset';

export type MultiSelectOption = { value: string; label: string };

// A·Minimal tokens (inlined so this input is portable across surfaces).
const C = {
  well: '#212129',
  panel: '#1C1C23',
  hair: 'rgba(255,255,255,0.08)',
  orange: '#FF6B35',
  orangeSoft: 'rgba(255,107,53,0.14)',
  orangeBorder: 'rgba(255,107,53,0.28)',
  orangeOpen: 'rgba(255,107,53,0.4)',
  ink: '#190B05', // text/icon on an orange fill
  cream: '#FFFFFF',
  t2: '#A1A1AA',
  t3: '#8B8B99',
};
const F = { body: 'Outfit-Regular', semi: 'Outfit-SemiBold', bold: 'Outfit-Bold' };

export function SearchableMultiSelect({
  selected,
  options,
  onToggle,
  placeholder = 'Select…',
  searchPlaceholder = 'Search…',
  emptyText = 'No matches.',
  allowCustom = false,
  overlay = false,
  rows = false,
  accent,
  single = false,
  maxLength,
  accessibilityLabel,
  embedded,
}: {
  /** Currently-selected option values. */
  selected: string[];
  /** Full option list (data-driven). */
  options: MultiSelectOption[];
  /** Toggle one value on/off. */
  onToggle: (value: string) => void;
  /** Field text when nothing is selected. */
  placeholder?: string;
  /** Search box placeholder. */
  searchPlaceholder?: string;
  /** Shown when the search filters out every option. */
  emptyText?: string;
  /** Allow typing a custom value not in the list. */
  allowCustom?: boolean;
  /**
   * Open the options as a bottom SHEET (in a Modal) that closes on an outside tap
   * and stays above the keyboard, instead of the default inline panel. Opt in
   * where an inline panel can't catch outside taps (e.g. the Creative Lead
   * "Specialties" editor).
   */
  overlay?: boolean;
  /** List the options as full-width rows (a dropdown list) instead of wrapped pills. */
  rows?: boolean;
  /** Recolours the picked and active states. Without it the picker stays orange. */
  accent?: { base: string; border: string; on: string; soft: string };
  /** Pick one: a pick closes the panel and the field shows it as plain text. */
  single?: boolean;
  /** Longest value that can be typed. */
  maxLength?: number;
  /** Screen-reader name of a `single` field. */
  accessibilityLabel?: string;
  /**
   * No field and no pop-up: the picks, the search box and the list sit where they are placed
   * (the guided sign-up sheet). The list is drawn only while `active`.
   */
  embedded?: {
    active: boolean;
    inputProps: Partial<TextInputProps> & { ref?: React.Ref<TextInput> };
    /** Enter on an empty search box. */
    onEnterEmpty?: () => void;
  };
}) {
  const { height: winH } = useWindowDimensions();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const labelOf = (v: string) => options.find((o) => o.value === v)?.label ?? v;
  // A list left behind starts fresh when it comes back.
  const active = embedded?.active;
  useEffect(() => { if (active === false) setQ(''); }, [active]);

  // Web only: how much the browser's soft keyboard covers, to lift the sheet by.
  const kb = useWebKeyboardInset(overlay);

  // Custom-added values (selected but NOT in the curated options) surface as pills
  // at the TOP of the list, newest first — so adding one gives immediate in-sheet
  // feedback even when the field (where the chip lands) is hidden behind the keyboard.
  const allOptions = useMemo(() => {
    const known = new Set(options.map((o) => o.value));
    const customs = selected.filter((v) => !known.has(v));
    if (customs.length === 0) return options;
    const customOpts = customs.slice().reverse().map((v) => ({ value: v, label: v }));
    return [...customOpts, ...options];
  }, [selected, options]);

  const filtered = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return allOptions;
    return allOptions.filter(
      (o) => o.label.toLowerCase().includes(t) || o.value.toLowerCase().includes(t)
    );
  }, [q, allOptions]);

  const customValue = q.trim();
  const exactMatch = options.some(
    (o) => o.value.toLowerCase() === customValue.toLowerCase() ||
           o.label.toLowerCase() === customValue.toLowerCase()
  );
  const showAddRow = allowCustom && customValue.length > 0 && !exactMatch && !selected.includes(customValue);

  const close = () => setOpen(false);
  const pick = (v: string) => {
    onToggle(v);
    if (single) { setQ(''); close(); }
  };
  // Return takes what was typed (pick-one, or anywhere typing is allowed): the option of
  // that name, else a custom value. On a multi-select it never unpicks.
  const submit = () => {
    const t = customValue.toLowerCase();
    if (!t) { embedded?.onEnterEmpty?.(); return; }
    if (!(single || allowCustom)) return;
    const hit = allOptions.find((o) => o.value.toLowerCase() === t || o.label.toLowerCase() === t);
    if (!hit && !allowCustom) return;
    const v = hit ? hit.value : customValue;
    if (single || !selected.includes(v)) pick(v);
    setQ('');
  };

  // Pills scroller: taller in the sheet, compact inline.
  const pillsMaxH = overlay ? Math.round(Math.min(340, winH * 0.42)) : 168;

  // The interior (search + option pills) — shared by inline panel and sheet.
  const panelBody = (
    <>
      <View style={s.search}>
        <Search size={15} color={C.t3} />
        <TextInput
          {...embedded?.inputProps}
          testID="msms-search"
          value={q}
          onChangeText={setQ}
          placeholder={searchPlaceholder}
          placeholderTextColor={C.t3}
          style={s.searchInput}
          maxLength={maxLength}
          onSubmitEditing={submit}
        />
      </View>
      {(!embedded || embedded.active) && <ScrollView
        style={embedded ? s.embeddedList : { maxHeight: pillsMaxH }}
        contentContainerStyle={rows ? null : s.opts}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {showAddRow && (
          <Pressable
            testID="msms-addrow"
            style={[s.addRow, accent && { borderColor: accent.border, backgroundColor: accent.soft }]}
            onPress={() => { pick(customValue); setQ(''); }}
          >
            <Plus size={13} color={accent?.border ?? C.orange} strokeWidth={2.5} />
            <Text style={[s.addRowTxt, accent && { color: C.cream }]}>Add "{customValue}"</Text>
          </Pressable>
        )}
        {filtered.length === 0 && !showAddRow ? (
          <Text style={s.empty}>{emptyText}</Text>
        ) : (
          filtered.map((o) => {
            const on = selected.includes(o.value);
            return (
              <Pressable
                key={o.value}
                testID={`msms-opt-${o.value}`}
                style={rows
                  ? [s.row, on && { backgroundColor: accent?.soft ?? C.orangeSoft }]
                  : [s.pill, on && s.pillOn, on && accent && { backgroundColor: accent.base, borderColor: accent.base }]}
                onPress={() => pick(o.value)}
                accessibilityRole={single ? 'radio' : 'checkbox'}
                accessibilityState={{ checked: on }}
              >
                {rows ? (
                  <>
                    <Text style={[s.rowTxt, on && s.rowTxtOn]}>{o.label}</Text>
                    {on ? <Check size={15} color={accent?.border ?? C.orange} strokeWidth={2.5} /> : null}
                  </>
                ) : (
                  <>
                    {on ? <Check size={11} color={accent?.on ?? C.ink} /> : null}
                    <Text style={[s.pillTxt, on && s.pillTxtOn, on && accent && { color: accent.on }]}>{o.label}</Text>
                  </>
                )}
              </Pressable>
            );
          })
        )}
      </ScrollView>}
    </>
  );

  // Tapping a chip (or its ×) removes just that value; it does not open the panel.
  const chip = (v: string) => (
    <Pressable
      key={v}
      style={[s.chip, accent && { backgroundColor: accent.base, borderColor: accent.base }]}
      onPress={() => onToggle(v)}
      hitSlop={4}
    >
      <Text style={[s.chipTxt, accent && { color: accent.on }]}>{labelOf(v)}</Text>
      <X size={12} color={accent?.on ?? C.orange} />
    </Pressable>
  );

  if (embedded) {
    return (
      <View style={s.embedded}>
        {/* A fixed height, so ticking never moves the list under the finger. */}
        {!single && (
          <ScrollView style={s.picks} contentContainerStyle={s.opts} keyboardShouldPersistTaps="handled">
            {selected.length === 0 ? <Text style={s.empty}>Nothing picked yet.</Text> : embedded.active && selected.map(chip)}
          </ScrollView>
        )}
        {panelBody}
      </View>
    );
  }

  return (
    <View>
      {/* Field — removable chips + caret; tap toggles (inline) or opens the sheet (overlay). */}
      <Pressable
        testID="msms-field"
        style={[s.field, open && s.fieldOpen, open && accent && { borderColor: accent.border }]}
        onPress={() => (overlay ? setOpen(true) : setOpen((v) => !v))}
        accessibilityRole={single ? 'button' : undefined} // multi holds chip buttons
        accessibilityLabel={accessibilityLabel}
      >
        {selected.length === 0 ? (
          <Text style={s.ph}>{placeholder}</Text>
        ) : single ? (
          <Text style={s.value} numberOfLines={1}>{labelOf(selected[0])}</Text>
        ) : (
          selected.map(chip)
        )}
        <View style={[s.caret, open && { transform: [{ rotate: '180deg' }] }]}>
          <ChevronDown size={18} color={open ? accent?.border ?? C.orange : C.t3} />
        </View>
      </Pressable>

      {/* Inline panel (default) — pushes content down; close by tapping the field again. */}
      {!overlay && open ? <View style={s.panel}>{panelBody}</View> : null}

      {/* Overlay bottom sheet — dimmed backdrop closes on an outside tap; the sheet
          rides above the keyboard (KeyboardAvoidingView on iOS; window resize on
          Android; visualViewport margin on web). */}
      {overlay && open ? (
        <Modal visible transparent animationType="slide" onRequestClose={close}>
          <KeyboardAvoidingView
            style={s.sheetWrap}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          >
            <Pressable style={s.backdrop} onPress={close} testID="msms-backdrop" />
            <View style={[s.sheet, Platform.OS === 'web' && kb > 0 ? { marginBottom: kb } : null]}>
              <View style={s.grab} />
              {panelBody}
            </View>
          </KeyboardAvoidingView>
        </Modal>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  field: {
    minHeight: 48,
    backgroundColor: C.well,
    borderWidth: 1,
    borderColor: C.hair,
    borderRadius: 13,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    alignContent: 'center', // or a wrapping row's one line sits at the top
    gap: 7,
    paddingLeft: 12,
    paddingRight: 44,
    paddingVertical: 8,
    position: 'relative',
  },
  fieldOpen: { borderColor: C.orangeOpen },
  embedded: { flexShrink: 1 },
  picks: { flexGrow: 0, flexShrink: 0, height: 60, marginBottom: 8 },
  embeddedList: { flexGrow: 0, flexShrink: 1, maxHeight: 264 },
  ph: { fontFamily: F.body, fontSize: 13, color: C.t3 },
  value: { flexShrink: 1, fontFamily: F.body, fontSize: 14, color: C.cream },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: C.orangeSoft,
    borderWidth: 1,
    borderColor: C.orangeBorder,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  chipTxt: { fontFamily: F.semi, fontSize: 12, color: C.orange },
  caret: { position: 'absolute', right: 14, top: 0, bottom: 0, justifyContent: 'center' },
  // Inline panel
  panel: {
    marginTop: 9,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.hair,
    borderRadius: 13,
    padding: 11,
  },
  // Bottom sheet
  sheetWrap: { flex: 1, justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  sheet: {
    backgroundColor: C.panel,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: C.hair,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 26,
  },
  grab: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.hair,
    marginBottom: 14,
  },
  search: {
    height: 40,
    backgroundColor: C.well,
    borderWidth: 1,
    borderColor: C.hair,
    borderRadius: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingHorizontal: 12,
    marginBottom: 12,
  },
  searchInput: { flex: 1, color: C.cream, fontFamily: F.body, fontSize: 13, padding: 0 },
  opts: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  row: {
    minHeight: 44,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 10,
    borderBottomWidth: 1,
    borderBottomColor: C.hair,
  },
  rowTxt: { flex: 1, fontFamily: F.body, fontSize: 14, color: C.t2 },
  rowTxtOn: { fontFamily: F.semi, color: C.cream },
  pill: {
    minHeight: 34,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.hair,
  },
  pillOn: { backgroundColor: C.orange, borderColor: C.orange },
  pillTxt: { fontFamily: F.semi, fontSize: 12.5, color: C.t2 },
  pillTxtOn: { color: C.ink, fontFamily: F.bold },
  empty: { fontFamily: F.body, fontSize: 12, color: C.t3, paddingVertical: 4 },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: C.orangeBorder,
    backgroundColor: C.orangeSoft,
    marginBottom: 4,
    alignSelf: 'flex-start',
  },
  addRowTxt: { fontFamily: F.semi, fontSize: 12.5, color: C.orange },
});
