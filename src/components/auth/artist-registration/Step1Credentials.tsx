import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Mail, Lock } from 'lucide-react-native';
import { StepHeader, RK, RK_FONT } from '@/components/auth/register-kit';
import { GuidedField, type Guided } from '@/components/auth/guided/GuidedField';

interface Props {
    email: string;
    setEmail: (v: string) => void;
    password: string;
    setPassword: (v: string) => void;
    onClear: () => void;
    /** Set in the guided sign-up: these are the sheet's inputs, or the screen behind it. */
    guided?: Guided;
}

export function Step1Credentials({ email, setEmail, password, setPassword, onClear, guided }: Props) {
    const inSheet = guided?.at === 'sheet';
    return (
        <View>
            {!inSheet && <StepHeader eyebrow="CREATE ACCOUNT" title="Let's start" sub="Use an email you check regularly." />}

            <GuidedField
                guided={guided}
                name="email"
                label="EMAIL"
                value={email}
                onChangeText={(v) => { setEmail(v); onClear(); }}
                placeholder="you@example.com"
                keyboardType="email-address"
                autoCapitalize="none"
                autoComplete="email"
                icon={<Mail size={16} color={RK.muted} />}
            />
            <GuidedField
                guided={guided}
                name="password"
                label="PASSWORD"
                value={password}
                onChangeText={(v) => { setPassword(v); onClear(); }}
                placeholder="At least 8 characters"
                secureTextEntry
                icon={<Lock size={16} color={RK.muted} />}
            />
            {!inSheet && (
                <Text style={styles.legal}>
                    By continuing, you agree to the NETSA Terms of Service and Privacy Policy.
                </Text>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    legal: { fontFamily: RK_FONT.body, fontSize: 11, color: RK.dim, lineHeight: 16, marginTop: 6 },
});
