// netsa-mobile/src/components/create/pages/PageCompensation.tsx
//
// Step 4 of the GigForm v2 flow ("Compensation"). Split out of Page 2 so
// pay stops crowding "When & where". Reads/writes the compensation fields
// on `Page2Value` (same state slice — no payload change).
//
// UX (gigform-v2 finalized mockup): a segmented mode switch (Fixed / Range /
// Decide later); the pay unit lives *inside* the amount well as an inline,
// divider-separated selector ("Per performer ▾") — NOT a bordered chip — and
// its dropdown is an ABSOLUTE overlay anchored to the selector (floats down
// over the Estimated-total card instead of pushing the layout). Range reuses
// the identical inline unit inside ONE shared well (₹Min – ₹Max │ unit).
// The Negotiable checkbox sits on the Amount label line; an Estimated-total
// helper multiplies by headcount (Fixed only).

import React, { useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, Pressable, StyleSheet } from 'react-native';
import { IndianRupee, ArrowLeftRight, Clock, Check, ChevronDown } from 'lucide-react-native';
import { InputGroup } from '@/components/ui/InputGroup';
import type { Page2Value, CompensationModel, CompensationStructure } from './Page2Commitment';

export interface PageCompensationProps {
  value: Page2Value;
  onChange: (next: Page2Value) => void;
  artistTypes: string[];
  headcount?: number;
}

const STRUCTURE_OPTIONS: { label: string; value: CompensationStructure; Icon: any }[] = [
  { label: 'Fixed', value: 'fixed', Icon: IndianRupee },
  { label: 'Range', value: 'range', Icon: ArrowLeftRight },
  { label: 'Decide later', value: 'tbd', Icon: Clock },
];

// Full unit enum, filtered by performer type so a dance hirer never sees
// "per track" (producer) or "per shoot" (model/photo). `fixed` reads as
// "Per performer" — the amount is what each performer is paid.
const ALL_UNITS: { label: string; value: CompensationModel; types?: string[] }[] = [
  { label: 'Per performer', value: 'fixed' },
  { label: 'Per day', value: 'per-day' },
  { label: 'Per hour', value: 'hourly' },
  { label: 'Per track', value: 'per-track', types: ['Music Producer', 'Musician', 'Singer'] },
  { label: 'Per shoot', value: 'per-shoot', types: ['Model', 'Photographer', 'Videographer'] },
];

export default function PageCompensation({
  value,
  onChange,
  artistTypes,
  headcount,
}: PageCompensationProps) {
  const update = (patch: Partial<Page2Value>) => onChange({ ...value, ...patch });
  const [unitOpen, setUnitOpen] = useState(false);

  const handleStructure = (picked: CompensationStructure) => {
    setUnitOpen(false);
    update({
      compensationStructure: picked,
      ...(picked === 'fixed' ? { minAmount: '', maxAmount: '' } : {}),
      ...(picked === 'range' ? { amount: '' } : {}),
    });
  };

  const unitOptions = ALL_UNITS.filter(
    (u) => !u.types || u.types.some((t) => artistTypes.includes(t))
  );
  const currentUnit = unitOptions.find((u) => u.value === value.compensationModel) ?? unitOptions[0];

  const structure = value.compensationStructure;
  const amt = parseInt(value.amount ?? '', 10);
  const n = headcount ?? 0;
  const showTotal = structure === 'fixed' && Number.isFinite(amt) && amt > 0 && n > 0;
  const total = showTotal ? amt * n : 0;

  // Inline, divider-separated unit selector + its absolute-overlay dropdown.
  // Rendered INSIDE the amount well (both Fixed and Range) so the unit docks
  // flush to the right edge, a hairline dividing it from the amount.
  const renderUnit = () => (
    <View style={styles.selWrap}>
      <TouchableOpacity
        style={styles.unit}
        onPress={() => setUnitOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityLabel={`Payment unit: ${currentUnit?.label ?? 'Per performer'}`}
      >
        <Text style={styles.unitText} numberOfLines={1}>
          {currentUnit?.label ?? 'Per performer'}
        </Text>
        <ChevronDown size={15} color="#A1A1AA" />
      </TouchableOpacity>

      {unitOpen && (
        <>
          {/* Tap-outside scrim closes the overlay (mirrors DateOfEventField). */}
          <Pressable
            style={styles.unitScrim}
            onPress={() => setUnitOpen(false)}
            accessibilityLabel="Close unit menu"
          />
          <View style={styles.unitMenu}>
            {unitOptions.map((u) => {
              const active = currentUnit?.value === u.value;
              return (
                <TouchableOpacity
                  key={u.value}
                  style={styles.unitMenuItem}
                  onPress={() => {
                    update({ compensationModel: u.value });
                    setUnitOpen(false);
                  }}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text style={[styles.unitMenuText, active && styles.unitMenuTextOn]}>{u.label}</Text>
                  {active && <Check size={14} color="#FF6B35" />}
                </TouchableOpacity>
              );
            })}
          </View>
        </>
      )}
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Structure — segmented mode switch */}
      <InputGroup label="How's it paid?" required>
        <View style={styles.seg}>
          {STRUCTURE_OPTIONS.map(({ label, value: v, Icon }) => {
            const active = structure === v;
            return (
              <TouchableOpacity
                key={v}
                onPress={() => handleStructure(v)}
                style={[styles.segOpt, active && styles.segOptOn]}
                accessibilityRole="button"
                accessibilityLabel={`Payment structure: ${label}`}
                accessibilityState={{ selected: active }}
              >
                <Icon size={16} color={active ? '#fff' : '#6A6A76'} />
                <Text style={[styles.segTxt, active && styles.segTxtOn]}>{label}</Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </InputGroup>

      {/* Amount — label row carries the Negotiable checkbox on the right.
          zIndex keeps the unit overlay above the Estimated-total card below. */}
      <View style={styles.amountGroup}>
        <View style={styles.amountHeader}>
          <Text style={styles.amountLabel}>
            Amount {structure !== 'tbd' && <Text style={styles.req}>*</Text>}
          </Text>
          <TouchableOpacity
            style={styles.negBtn}
            onPress={() => update({ negotiable: !value.negotiable })}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: !!value.negotiable }}
            accessibilityLabel="Open to negotiate"
          >
            <View style={[styles.negBox, value.negotiable && styles.negBoxOn]}>
              {value.negotiable && <Check size={12} color="#fff" />}
            </View>
            <Text style={styles.negText}>Negotiable</Text>
          </TouchableOpacity>
        </View>

        {structure === 'fixed' && (
          <View style={styles.amountRow}>
            <Text style={styles.currency}>₹</Text>
            <TextInput
              style={styles.amountInput}
              keyboardType="numeric"
              value={value.amount ?? ''}
              onChangeText={(v) => update({ amount: v })}
              placeholder="0"
              placeholderTextColor="rgba(255,255,255,0.3)"
              accessibilityLabel="Amount"
            />
            {renderUnit()}
          </View>
        )}

        {structure === 'range' && (
          <>
            {/* Single shared well: ₹Min – ₹Max │ unit (V3 "max consistency"). */}
            <View style={styles.amountRow}>
              <Text style={styles.currency}>₹</Text>
              <TextInput
                style={styles.amountInput}
                keyboardType="numeric"
                value={value.minAmount ?? ''}
                onChangeText={(v) => update({ minAmount: v })}
                placeholder="Min"
                placeholderTextColor="rgba(255,255,255,0.3)"
                accessibilityLabel="Minimum amount"
              />
              <Text style={styles.rngDash}>–</Text>
              <Text style={styles.currency}>₹</Text>
              <TextInput
                style={styles.amountInput}
                keyboardType="numeric"
                value={value.maxAmount ?? ''}
                onChangeText={(v) => update({ maxAmount: v })}
                placeholder="Max"
                placeholderTextColor="rgba(255,255,255,0.3)"
                accessibilityLabel="Maximum amount"
              />
              {renderUnit()}
            </View>
            <Text style={styles.rangeHelp}>
              {`One rate basis for the whole range — both Min and Max are “${
                currentUnit?.label ?? 'Per performer'
              }”.`}
            </Text>
          </>
        )}

        {structure === 'tbd' && (
          <Text style={styles.tbdNote}>You'll agree the amount with the artist after they apply.</Text>
        )}
      </View>

      {/* Estimated total — headcount × amount (Fixed only) */}
      {showTotal && (
        <View style={styles.totalCard}>
          <Text style={styles.totalLabel}>Estimated total</Text>
          <Text style={styles.totalValue}>
            {n} × ₹{amt.toLocaleString('en-IN')} = ₹{total.toLocaleString('en-IN')}
          </Text>
          <Text style={styles.totalSub}>
            On payout, Cashfree splits instantly — 88% artist, 12% platform fee. NETSA never holds the money.
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 16 },
  // The amount block owns a stacking context so the unit overlay paints above
  // the Estimated-total card that follows it in the column.
  amountGroup: { gap: 10, zIndex: 10 },
  // segmented control
  seg: {
    flexDirection: 'row',
    gap: 4,
    padding: 4,
    borderRadius: 12,
    backgroundColor: '#1C1C23', // mockup .seg = var(--card)
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  segOpt: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: 9,
  },
  segOptOn: { backgroundColor: '#FF6B35' },
  segTxt: { fontFamily: 'Outfit-SemiBold', fontSize: 12, color: '#AEAEBA' },
  segTxtOn: { color: '#FFFFFF' },
  // amount header (label + negotiate)
  amountHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  amountLabel: { fontFamily: 'Outfit-SemiBold', fontSize: 15, color: '#F0F0F2', letterSpacing: -0.2 },
  req: { color: '#FF6B35' },
  negBtn: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  negBox: {
    width: 18,
    height: 18,
    borderRadius: 5,
    borderWidth: 1,
    borderColor: '#52525B',
    alignItems: 'center',
    justifyContent: 'center',
  },
  negBoxOn: { backgroundColor: '#FF6B35', borderColor: '#FF6B35' },
  negText: { fontFamily: 'Outfit-Medium', fontSize: 12.5, color: '#A1A1AA' },
  // amount well (A·Minimal #212129) — unit docks flush to the right edge, so
  // paddingRight is 0; the inline unit provides its own padding + divider.
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#212129',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    paddingLeft: 14,
    paddingRight: 0,
    height: 52,
  },
  currency: { fontFamily: 'Outfit-Medium', fontSize: 17, color: '#71717A' },
  // minWidth:0 lets the inputs shrink below their content so the inline unit
  // (flexShrink:0 below) always keeps its place in the shared Range well.
  amountInput: { flex: 1, minWidth: 0, color: '#FFFFFF', fontFamily: 'Outfit-Regular', fontSize: 14, paddingVertical: 0 },
  rngDash: { color: '#52525B', fontSize: 15, paddingHorizontal: 1 },
  // inline, divider-separated unit selector (fills the well height)
  selWrap: { alignSelf: 'stretch', justifyContent: 'center', position: 'relative', flexShrink: 0 },
  unit: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'stretch',
    gap: 6,
    paddingHorizontal: 12,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(255,255,255,0.08)',
  },
  unitText: { fontFamily: 'Outfit-SemiBold', fontSize: 12.5, color: '#E4E4EA' },
  // absolute overlay dropdown — anchored under the selector, right-aligned,
  // floating over the Estimated-total card (does not push the layout).
  unitScrim: { position: 'absolute', top: -1000, bottom: -1000, left: -1000, right: -1000, zIndex: 40 },
  unitMenu: {
    // Right-aligned to the selector with a min-width floor: pill-width (the
    // mockup's exact .uMenuAbs) is too narrow for the longest option and wraps
    // "Per performer" onto two lines. 176px keeps every row on one line; a
    // deliberate, minimal deviation from the mockup's width.
    position: 'absolute',
    top: '100%',
    right: 0,
    minWidth: 176,
    marginTop: 6,
    backgroundColor: '#1C1C23',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    overflow: 'hidden',
    zIndex: 50,
    elevation: 24,
    shadowColor: '#000',
    shadowOpacity: 0.6,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 12 },
  },
  unitMenuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(255,255,255,0.04)',
  },
  unitMenuText: { fontFamily: 'Outfit-Medium', fontSize: 13.5, color: '#D0D0D9' },
  unitMenuTextOn: { color: '#FF6B35', fontFamily: 'Outfit-SemiBold' },
  rangeHelp: { fontFamily: 'Outfit-Regular', fontSize: 11.5, color: '#7A7A86', lineHeight: 16 },
  tbdNote: { fontFamily: 'Outfit-Regular', fontSize: 13, color: '#A1A1AA', lineHeight: 19 },
  // estimated total
  totalCard: {
    backgroundColor: 'rgba(255,107,53,0.07)',
    borderWidth: 1,
    borderColor: 'rgba(255,107,53,0.3)',
    borderLeftWidth: 3,
    borderLeftColor: '#FF6B35',
    borderRadius: 12,
    padding: 14,
    gap: 5,
  },
  totalLabel: {
    fontFamily: 'Outfit-Black',
    fontSize: 10,
    color: '#FF6B35',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  totalValue: { fontFamily: 'Outfit-Bold', fontSize: 16, color: '#FFFFFF' },
  totalSub: { fontFamily: 'Outfit-Regular', fontSize: 11, color: '#A1A1AA', lineHeight: 16 },
});
