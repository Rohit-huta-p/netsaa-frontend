// CL Step 1 (register step 4) — required. Company name + org type + city.
import React, { useState } from 'react';
import {
  View, Text, Pressable, ScrollView, Modal,
  KeyboardAvoidingView, Platform, StyleSheet,
} from 'react-native';
import { ChevronDown, Check } from 'lucide-react-native';
import { CL_ORG_TYPES } from '@/constants/orgTypes';
import type { CLOFormData } from '@/types/clOnboarding';
import {
  AccentProvider, ROLE_ACCENT, StepHeader, PrimaryButton, RK, RK_FONT,
} from '@/components/auth/register-kit';
import { GuidedField, GuidedSlot, type Guided } from '@/components/auth/guided/GuidedField';

const CL = ROLE_ACCENT.creative_lead;

interface Props {
  data: CLOFormData;
  update: (patch: Partial<CLOFormData>) => void;
  onNext: () => void;
  guided?: Guided;
}

export default function Step1Identity({ data, update, onNext, guided }: Props) {
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const selectedType = CL_ORG_TYPES.find(t => t.value === data.organizerTypeCategory);

  const ready =
    data.organizationName.trim().length > 0 &&
    data.organizerTypeCategory.length > 0 &&
    data.city.trim().length > 0;

  const nameField = (
    <GuidedField
      guided={guided}
      name="organizationName"
      label="COMPANY NAME"
      value={data.organizationName}
      onChangeText={v => update({ organizationName: v })}
      placeholder="e.g. Rhythm & Soul Productions"
      autoCapitalize="words"
      returnKeyType="done"
    />
  );
  const cityField = (
    <GuidedField
      guided={guided}
      name="city"
      label="CITY"
      value={data.city}
      onChangeText={v => update({ city: v })}
      placeholder="e.g. Pune"
      autoCapitalize="words"
      returnKeyType="done"
    />
  );
  const typeRows = (picked: () => void) => CL_ORG_TYPES.map(({ value, label, examples }) => {
    const active = data.organizerTypeCategory === value;
    return (
      <Pressable
        key={value}
        testID={`org-type-${value}`}
        style={[s.optionRow, active && { backgroundColor: CL.soft }]}
        onPress={() => {
          update({ organizerTypeCategory: value });
          picked();
        }}
      >
        <View style={s.optionText}>
          <Text style={[s.optionLabel, active && s.optionLabelActive]}>{label}</Text>
          <Text style={s.optionExamples}>{examples}</Text>
        </View>
        {active && <Check size={15} color={CL.border} strokeWidth={2.5} />}
      </Pressable>
    );
  });

  // In the guided sheet: just the three answers, with the types listed in place.
  if (guided?.at === 'sheet') {
    return (
      <View style={s.shrink}>
        {nameField}
        <View style={s.shrink}>
          <GuidedSlot guided={guided} name="organizerType" label="What kind?" value="">
            {guided.current === 'organizerType' && <ScrollView style={s.sheetRows}>{typeRows(guided.advance)}</ScrollView>}
          </GuidedSlot>
        </View>
        {cityField}
      </View>
    );
  }

  return (
    <AccentProvider role="creative_lead">
      <KeyboardAvoidingView
        style={s.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={60}
      >
        <ScrollView
          style={s.scroll}
          contentContainerStyle={s.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <StepHeader
            title={'Set up your\ncompany'}
            sub="These three things make your profile usable from day one."
          />

          {nameField}

          {/* Type dropdown */}
          <GuidedSlot guided={guided} name="organizerType" label="What kind?" value={selectedType?.label ?? ''}>
            <View style={s.fieldWrap}>
              <Text style={s.label}>WHAT KIND?</Text>
              <Pressable
                style={[s.dropdown, dropdownOpen && { borderColor: CL.base }]}
                onPress={() => setDropdownOpen(true)}
              >
                <Text style={selectedType ? s.dropdownValue : s.dropdownPlaceholder}>
                  {selectedType ? selectedType.label : 'Select a type'}
                </Text>
                <ChevronDown
                  size={16}
                  color={RK.muted}
                  style={{ transform: [{ rotate: dropdownOpen ? '180deg' : '0deg' }] }}
                />
              </Pressable>
            </View>
          </GuidedSlot>

          {cityField}

          <View style={{ height: 80 }} />
        </ScrollView>

        {/* CTA */}
        <View style={s.footer}>
          <PrimaryButton label="Continue" onPress={onNext} disabled={!ready} />
        </View>

        {/* Dropdown modal */}
        <Modal
          visible={dropdownOpen}
          transparent
          animationType="fade"
          onRequestClose={() => setDropdownOpen(false)}
        >
          <Pressable style={s.modalOverlay} onPress={() => setDropdownOpen(false)}>
            <Pressable style={s.optionSheet} onPress={e => e.stopPropagation()}>
              <Text style={s.sheetTitle}>WHAT KIND OF COMPANY?</Text>
              <ScrollView style={{ maxHeight: 360 }} showsVerticalScrollIndicator={false}>
                {typeRows(() => setDropdownOpen(false))}
              </ScrollView>
            </Pressable>
          </Pressable>
        </Modal>
      </KeyboardAvoidingView>
    </AccentProvider>
  );
}

const s = StyleSheet.create({
  shrink:    { flexShrink: 1 },
  sheetRows: { flexGrow: 0, marginHorizontal: -21 },
  root:    { flex: 1 },
  scroll:  { flex: 1 },
  content: { paddingHorizontal: 24, paddingTop: 12 },
  fieldWrap: { marginBottom: 16 },
  label:   { fontFamily: RK_FONT.mono, fontSize: 9, letterSpacing: 1.6, color: RK.muted, marginBottom: 7 },
  dropdown: {
    minHeight: 48, borderRadius: 12, backgroundColor: RK.surface, borderWidth: 1, borderColor: RK.hair,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 13,
  },
  dropdownValue:       { fontFamily: RK_FONT.body, fontSize: 14.5, color: RK.cream },
  dropdownPlaceholder: { fontFamily: RK_FONT.body, fontSize: 14.5, color: RK.dim },
  // Modal
  modalOverlay: { flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', justifyContent: 'flex-end' },
  optionSheet:  { backgroundColor: RK.surface, borderTopLeftRadius: 18, borderTopRightRadius: 18, paddingTop: 16, paddingBottom: 32 },
  sheetTitle:   { fontFamily: RK_FONT.mono, fontSize: 9, letterSpacing: 1.6, color: RK.muted, marginBottom: 8, paddingHorizontal: 20 },
  optionRow:    { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12, paddingHorizontal: 20, borderBottomWidth: 1, borderBottomColor: RK.hair },
  optionText:   { flex: 1 },
  optionLabel:       { fontFamily: RK_FONT.body, fontSize: 14.5, color: RK.cream2 },
  optionLabelActive: { color: RK.cream, fontFamily: RK_FONT.semi },
  // Brighter than RK.muted on purpose: it has to be readable at this size.
  optionExamples:    { fontFamily: RK_FONT.body, fontSize: 12, color: RK.cream2, opacity: 0.65, marginTop: 3 },
  // CTA
  footer: { paddingHorizontal: 24, paddingBottom: 28, paddingTop: 12, backgroundColor: RK.bg },
});
