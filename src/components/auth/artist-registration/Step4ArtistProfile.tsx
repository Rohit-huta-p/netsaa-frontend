import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import {
    ARTIST_TYPES, ARTIST_SKILLS, ARTIST_SKILL_DEFAULTS, ARTIST_SKILL_HINTS,
} from '@/constants/registration';
import { StepHeader, RK, RK_FONT, useAccent } from '@/components/auth/register-kit';
import { GuidedField, GuidedSlot, type Guided } from '@/components/auth/guided/GuidedField';
import { SearchableMultiSelect } from '@/components/inputs/SearchableMultiSelect';

interface Props {
    artistType: string;
    onTypeChange: (type: string, defaultSkills: string[]) => void;
    skills: string[];
    setSkills: (s: string[]) => void;
    bio: string;
    setBio: (v: string) => void;
    totalSteps?: number;
    guided?: Guided;
}

// 'other' is left out: typing your own craft in the dropdown replaces it.
const TYPE_OPTIONS = ARTIST_TYPES.filter(t => t.id !== 'other').map(t => ({ value: t.id, label: t.label }));

export function Step4ArtistProfile({
    artistType, onTypeChange, skills, setSkills, bio, setBio, totalSteps = 5, guided,
}: Props) {
    const accent = useAccent();

    // A typed craft is not a preset: it gets no default or suggested skills.
    const preset = TYPE_OPTIONS.find(t => t.value === artistType);
    const predefinedForType = preset ? ARTIST_SKILLS[preset.value] ?? [] : [];

    function handleTypeSelect(id: string) {
        // Picking the current type again (typed in any case) must not reset the chosen skills.
        if (id.toLowerCase() === artistType.toLowerCase()) return;
        const known = TYPE_OPTIONS.some(t => t.value === id);
        // One typed craft replacing another is usually a spelling fix, so the typed skills stay.
        onTypeChange(id, known ? ARTIST_SKILL_DEFAULTS[id] ?? [] : preset ? [] : skills);
    }
    function toggleSkill(skill: string) {
        setSkills(skills.includes(skill) ? skills.filter(s => s !== skill) : [...skills, skill]);
    }

    const skillHint = (preset && ARTIST_SKILL_HINTS[preset.value]) || 'Skills';

    const inSheet = guided?.at === 'sheet';
    // In the sheet each list is drawn in place, and picking a craft moves straight on.
    const list = (name: string) => guided?.at === 'sheet'
        ? { active: guided.current === name, inputProps: guided.inputProps(name) }
        : undefined;
    const craftName = preset?.label ?? artistType;

    return (
        <View style={inSheet && s.shrink}>
            {!inSheet && (
                <StepHeader
                    eyebrow={`STEP 4 OF ${totalSteps}`}
                    title="Your craft"
                    sub="Hirers filter by type and skill."
                />
            )}

            {/* Artist type — pick one or type your own */}
            <GuidedSlot guided={guided} name="artistType" label="Artist type" value={craftName}>
                {!inSheet && <Text style={s.label}>ARTIST TYPE</Text>}
                <SearchableMultiSelect
                    single
                    selected={artistType ? [artistType] : []}
                    options={TYPE_OPTIONS}
                    onToggle={(id) => {
                        handleTypeSelect(id);
                        if (guided?.at === 'sheet') guided.advance();
                    }}
                    placeholder="Select your craft"
                    searchPlaceholder="Search or add your own…"
                    maxLength={40}
                    accessibilityLabel={`Artist type: ${craftName || 'not chosen'}`}
                    allowCustom
                    overlay
                    rows
                    accent={accent}
                    embedded={guided?.at === 'sheet' ? { ...list('artistType')!, onEnterEmpty: guided.next } : undefined}
                />
            </GuidedSlot>

            {/* Skills — only once a type is chosen (the sheet keeps it mounted to move to) */}
            {(!!artistType || inSheet) && (
                <View style={inSheet ? s.shrink : { marginTop: 22 }}>
                    <GuidedSlot guided={guided} name="skills" label="Skills" value={skills.join(', ')}>
                        {!inSheet && <Text style={s.label}>{skillHint.toUpperCase()}</Text>}
                        <SearchableMultiSelect
                            key={inSheet ? 'sheet' : artistType} // a new type starts with an empty search
                            selected={skills}
                            options={predefinedForType.map(skill => ({ value: skill, label: skill }))}
                            onToggle={toggleSkill}
                            placeholder={preset ? 'Select skills' : 'Add your skills'}
                            searchPlaceholder="Search or add your own…"
                            emptyText={preset ? 'No skills match.' : 'Type a skill to add it.'}
                            allowCustom
                            overlay
                            rows
                            accent={accent}
                            embedded={list('skills')}
                        />
                    </GuidedSlot>
                </View>
            )}

            {/* Bio */}
            <View style={!inSheet && { marginTop: 24 }}>
                <GuidedField
                    guided={guided}
                    name="bio"
                    label="BIO"
                    optional
                    multiline
                    value={bio}
                    onChangeText={setBio}
                    placeholder="Describe your practice, style, or what makes you unique…"
                    helper="Appears on your public profile. Keep it concise — 2 sentences work well."
                />
            </View>
        </View>
    );
}

const s = StyleSheet.create({
    shrink: { flexShrink: 1 },
    label: { fontFamily: RK_FONT.mono, fontSize: 9, letterSpacing: 1.6, color: RK.muted, marginBottom: 9 },
});
