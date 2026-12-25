// src/components/talent/PersonCard.tsx
//
// Shared directory talent card (A·Minimal). Filled #1C1C23 tile, neutral avatar,
// a single neutral role pill (the purple/amber/teal badges are gone), and a
// state-aware Connect pill: solid off-white (connect) · solid grey (connected) ·
// ghost grey (pending).
// No favourite/save heart.
import { View, Text, Pressable, Image } from 'react-native';
import { Link2, Clock, Check, Building2 } from 'lucide-react-native';
import { DirectoryPerson } from '@/services/directoryService';

// A·Minimal palette (locked tokens — same family as /network, gigs, CL home)
const C = {
    tile: '#1C1C23',
    well: '#212129',
    avatarbg: '#2A2A33',
    hair: 'rgba(255,255,255,0.06)',
    hair2: 'rgba(255,255,255,0.10)',
    t0: '#FFFFFF',
    t1: '#D4D4D8',
    t2: '#A1A1AA',
    t3: '#8B8B99',
    orange: '#FF6B35',
    ink: '#190B05',
    offwhite: '#E8E8EC',
    offwhiteText: '#1C1C23',
};

const ROLE_LABEL: Record<string, string> = {
    artist: 'Artist',
    creative_lead: 'Lead',
    agency: 'Agency',
};

export type ConnState = 'none' | 'pending' | 'connected';

export function PersonCard({
    person,
    onPress,
    connState,
    onConnect,
}: {
    person: DirectoryPerson;
    onPress: () => void;
    /** Connection status relative to the viewer. Omit to hide the Connect pill (e.g. self). */
    connState?: ConnState;
    /** Opens the Connect sheet. */
    onConnect?: () => void;
}) {
    const kindKey = person.kind || person.role;
    const isAgency = kindKey === 'agency';
    const roleLabel = ROLE_LABEL[kindKey] ?? kindKey;
    const initials = (person.displayName || '?')
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0].toUpperCase())
        .join('');

    // Non-agency meta (line 2, the subtitle). For a creative lead the org name is
    // the TITLE line (above: organizationName || displayName), so it must NOT be
    // repeated here — meta is just craft/city. artType is undefined for CLs, so
    // this leaves them with city (→ headline → "NETSA member" as fallbacks).
    const meta = isAgency
        ? (person.services && person.services.length
            ? person.services.slice(0, 2).join(' · ')
            : person.city) || 'Agency'
        : [person.artType, person.city].filter(Boolean).join(' · ') ||
        person.headline ||
        'NETSA member';

    return (
        <Pressable
            onPress={onPress}
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 11,
                backgroundColor: C.tile,
                borderWidth: 1,
                borderColor: C.hair,
                borderRadius: 14,
                padding: 11,
                marginBottom: 10,
            }}
        >
            {person.profileImageUrl ? (
                <Image
                    source={{ uri: person.profileImageUrl }}
                    style={{ width: 44, height: 44, borderRadius: isAgency ? 11 : 22, backgroundColor: C.avatarbg }}
                />
            ) : (
                <View
                    style={{
                        width: 44,
                        height: 44,
                        borderRadius: isAgency ? 11 : 22,
                        backgroundColor: C.avatarbg,
                        alignItems: 'center',
                        justifyContent: 'center',
                    }}
                >
                    {isAgency ? (
                        <Building2 size={20} color={C.t2} />
                    ) : (
                        <Text style={{ fontFamily: 'Outfit-Bold', color: C.t1, fontSize: 15 }}>
                            {initials}
                        </Text>
                    )}
                </View>
            )}

            {/* Name (line 1) + neutral role pill & meta (line 2, under the name) */}
            <View style={{ flex: 1, minWidth: 0 }}>
                <Text
                    numberOfLines={1}
                    style={{ fontFamily: 'Outfit-SemiBold', color: C.t0, fontSize: 14 }}
                >
                    {person.organizationName || person.displayName}
                </Text>
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'center',
                        gap: 7,
                        marginTop: 4,
                    }}
                >
                    <View
                        style={{
                            backgroundColor: C.well,
                            borderWidth: 1,
                            borderColor: C.hair,
                            borderRadius: 99,
                            paddingHorizontal: 8,
                            paddingVertical: 1,
                            flexShrink: 0,
                        }}
                    >
                        <Text
                            style={{
                                fontFamily: 'Outfit-SemiBold',
                                color: C.t2,
                                fontSize: 9.5,
                                letterSpacing: 0.3,
                                textTransform: 'uppercase',
                            }}
                        >
                            {roleLabel}
                        </Text>
                    </View>
                    <Text
                        numberOfLines={1}
                        style={{
                            fontFamily: 'Outfit-Regular',
                            color: C.t3,
                            fontSize: 11.5,
                            flexShrink: 1,
                        }}
                    >
                        {meta}
                    </Text>
                </View>
            </View>

            {/* Connect pill — single action; opens the Connect sheet. State-aware. */}
            {connState && onConnect && <ConnectButton state={connState} onConnect={onConnect} />}
        </Pressable>
    );
}

// ─── Connect pill ───────────────────────────────────────────────────────────
// none → "Connect" (solid off-white) · connected → "Connected" (solid grey) ·
// pending → "Pending" (ghost grey). Always opens the sheet.
function ConnectButton({ state, onConnect }: { state: ConnState; onConnect: () => void }) {
    const cfg =
        state === 'connected'
            ? { bg: C.avatarbg, border: C.avatarbg, fg: C.t1, Icon: Check, label: 'Connected' }
            : state === 'pending'
                ? { bg: 'transparent', border: C.hair2, fg: C.t3, Icon: Clock, label: 'Pending' }
                : { bg: C.offwhite, border: C.offwhite, fg: C.offwhiteText, Icon: Link2, label: 'Connect' };
    const Icon = cfg.Icon;

    return (
        <Pressable
            onPress={(e) => {
                e.stopPropagation?.();
                onConnect();
            }}
            hitSlop={8}
            accessibilityLabel={
                state === 'connected'
                    ? 'open-connect-connected'
                    : state === 'pending'
                        ? 'open-connect-pending'
                        : 'open-connect'
            }
            style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 4,
                borderWidth: 1,
                borderColor: cfg.border,
                backgroundColor: cfg.bg,
                borderRadius: 9,
                paddingHorizontal: 11,
                paddingVertical: 6,
                flexShrink: 0,
            }}
        >
            <Icon size={13} color={cfg.fg} />
            <Text style={{ fontFamily: 'Outfit-SemiBold', color: cfg.fg, fontSize: 11 }}>{cfg.label}</Text>
        </Pressable>
    );
}

export default PersonCard;
