import React from 'react';
import { View } from 'react-native';
import { User as UserIcon, Star, Phone, Info } from 'lucide-react-native';
import { StepHeader, Note, useAccent, RK } from '@/components/auth/register-kit';
import { GuidedField, type Guided } from '@/components/auth/guided/GuidedField';

interface Props {
    fullName: string;
    setFullName: (v: string) => void;
    stageName: string;
    setStageName: (v: string) => void;
    phoneNumber: string;
    setPhoneNumber: (v: string) => void;
    onClear: () => void;
    totalSteps?: number;
    guided?: Guided;
}

export function Step2Identity({
    fullName, setFullName, stageName, setStageName, phoneNumber, setPhoneNumber, onClear, totalSteps = 5, guided,
}: Props) {
    const accent = useAccent();
    const inSheet = guided?.at === 'sheet';
    return (
        <View>
            {!inSheet && (
                <StepHeader
                    eyebrow={`STEP 2 OF ${totalSteps}`}
                    title={'How do people\nrecognize you?'}
                    sub="Your name on the platform."
                />
            )}

            <GuidedField
                guided={guided}
                name="fullName"
                label="FULL NAME"
                value={fullName}
                onChangeText={(v) => { setFullName(v); onClear(); }}
                placeholder="e.g. Priya Sharma"
                autoCapitalize="words"
                autoComplete="name"
                icon={<UserIcon size={16} color={RK.muted} />}
                helper="Legal name — not shown publicly"
            />
            <GuidedField
                guided={guided}
                name="stageName"
                label="STAGE NAME"
                optional
                value={stageName}
                onChangeText={(v) => { setStageName(v); onClear(); }}
                placeholder="Name shown publicly on your profile"
                autoCapitalize="words"
                icon={<Star size={16} color={RK.muted} />}
            />
            {!inSheet && (
                <>
                    <Note variant="accent" icon={<Info size={14} color={accent.border} strokeWidth={1.75} />}>
                        You can change your stage name from Settings at any time.
                    </Note>
                    <View style={{ height: 18 }} />
                </>
            )}

            <GuidedField
                guided={guided}
                name="phone"
                label="PHONE NUMBER"
                value={phoneNumber}
                onChangeText={(v) => { setPhoneNumber(v); onClear(); }}
                placeholder="+91 98765 43210"
                keyboardType="phone-pad"
                autoComplete="tel"
                icon={<Phone size={16} color={RK.muted} />}
                helper="Used for booking confirmations — not shown publicly"
            />
        </View>
    );
}
