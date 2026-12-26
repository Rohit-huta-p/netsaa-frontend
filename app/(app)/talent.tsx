import { useState } from 'react';
import { View, Text, Pressable, TextInput } from 'react-native';
import Animated from 'react-native-reanimated';
import { useBottomNavScroll, NAV_SCROLL_EVENT_THROTTLE } from '@/components/nav/navVisibility';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Search, Filter, X, Users } from 'lucide-react-native';
import {
    directoryService,
    DirectoryPerson,
    TalentFilters,
    EMPTY_FILTERS,
    activeFilterCount,
} from '@/services/directoryService';
import connectionService from '@/services/connectionService';
import { useMobileTabBarHeight } from '@/components/MobileTabBar';
import { useAuthStore } from '@/stores/authStore';
import { InviteSheet } from '@/components/talent/InviteSheet';
import { PersonCard, ConnState } from '@/components/talent/PersonCard';
import { TalentFilterSheet } from '@/components/talent/TalentFilterSheet';
import { TalentSkeleton } from '@/components/talent/TalentSkeleton';
import { useDebouncedValue } from '@/hooks/useDebouncedValue';

// A·Minimal palette (locked tokens — same family as /network, gigs, CL home).
// Filters are greyscale; orange is reserved for the primary Connect action.
const C = {
    bg: '#121216',
    tile: '#1C1C23',
    well: '#212129',
    avatarbg: '#2A2A33',
    hair: 'rgba(255,255,255,0.06)',
    hair2: 'rgba(255,255,255,0.10)',
    t0: '#FFFFFF',
    t1: '#D4D4D8',
    t2: '#A1A1AA',
    t3: '#8B8B99',
    t4: '#6B6B78',
    orange: '#FF6B35',
    orangeSoft: 'rgba(255,107,53,0.12)',
    orangeLine: 'rgba(255,107,53,0.30)',
    ink: '#190B05',
    offwhite: '#E8E8EC',
    offwhiteText: '#1C1C23',
};

const CATEGORIES = [
    'Dancer',
    'Choreographer',
    'Singer',
    'Musician',
    'Instrumentalist',
    'Band',
    'DJ',
    'Music Director',
    'Actor',
    'Theatre Artist',
    'Anchor',
    'Comedian',
    'Magician',
    'Mimicry Artist',
    'Poet',
    'Voice Artist',
    'Storyteller',
    'Folk Artist',
    'Puppeteer',
];
const CITIES = [
    'Pune',
    'Mumbai',
    'Delhi',
    'Bengaluru',
    'Hyderabad',
    'Chennai',
    'Kolkata',
    'Ahmedabad',
    'Jaipur',
    'Chandigarh',
];
export default function Talent() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const navClearance = (useMobileTabBarHeight() || 64) + 56;
    const onNavScroll = useBottomNavScroll();
    const authRole = useAuthStore((s) => s.role);
    const isClient = authRole === 'client';
    // A creative_lead hires artists DOWN the chain; agencies are client-layer
    // suppliers, so they're hidden from CL viewers (segment chip + results).
    const isCreativeLead = authRole === 'creative_lead';
    const currentUserId = useAuthStore((s) => s.user?._id);

    // ── Connection state — accepted + pending-sent, derived into per-person status.
    const { data: connections = [] } = useQuery({
        queryKey: ['connections', 'accepted'],
        queryFn: () => connectionService.getConnections(),
    });
    const { data: sentRequests = [] } = useQuery({
        queryKey: ['connections', 'sentPending'],
        queryFn: () => connectionService.getSentConnectionRequests(),
    });

    const connectedSet = new Set<string>();
    (connections as any[]).forEach((c) => {
        const a = c?.requesterId?._id ? String(c.requesterId._id) : String(c?.requesterId ?? '');
        const b = c?.recipientId?._id ? String(c.recipientId._id) : String(c?.recipientId ?? '');
        const other = a === String(currentUserId) ? b : a;
        if (other) connectedSet.add(other);
    });
    const pendingSet = new Set<string>();
    (sentRequests as any[]).forEach((r) => {
        const id = r?.recipientId?._id ? String(r.recipientId._id) : String(r?.recipientId ?? '');
        if (id) pendingSet.add(id);
    });

    const connStateFor = (id: string): ConnState =>
        connectedSet.has(id) ? 'connected' : pendingSet.has(id) ? 'pending' : 'none';

    // Connect-only — pure connection request, called from the sheet's "Connect
    // only" button. Optimistic → Pending; rethrows so the sheet shows the error.
    const connectOnly = async (id: string) => {
        if (connectedSet.has(id) || pendingSet.has(id)) return;
        queryClient.setQueryData<any[]>(['connections', 'sentPending'], (prev = []) => [
            ...prev,
            { _id: `opt-${id}`, recipientId: { _id: id }, status: 'pending' },
        ]);
        try {
            await connectionService.sendConnectionRequest(id);
            void queryClient.invalidateQueries({ queryKey: ['connections'] });
        } catch (err) {
            // Roll back the optimistic pending entry, then surface to the sheet.
            queryClient.setQueryData<any[]>(['connections', 'sentPending'], (prev = []) =>
                prev.filter((r) => (r?.recipientId?._id ?? r?.recipientId) !== id),
            );
            throw err;
        }
    };

    const [q, setQ] = useState('');
    // Debounce the value that drives the directory QUERY so we don't fire a
    // request (and, server-side, an Atlas $search aggregate) on every keystroke.
    // The TextInput stays bound to `q`, so the field itself remains responsive.
    const debouncedQ = useDebouncedValue(q, 300);
    // Seed the craft filter from Home's "Browse by craft" (it pushes ?craft=).
    const { craft } = useLocalSearchParams<{ craft?: string }>();
    const initialCraft = Array.isArray(craft) ? craft[0] : craft;
    const [filters, setFilters] = useState<TalentFilters>(
        initialCraft ? { ...EMPTY_FILTERS, artTypes: [initialCraft] } : EMPTY_FILTERS,
    );
    const [role, setRole] = useState<string | null>(null);

    // Invite sheet state — which person's sheet is open (null = closed)
    const [invitePerson, setInvitePerson] = useState<DirectoryPerson | null>(null);

    // Filter panel bottom-sheet open/closed
    const [filterOpen, setFilterOpen] = useState(false);

    const { data, isLoading } = useQuery({
        queryKey: ['directory', debouncedQ, role, filters],
        queryFn: () => directoryService.list({ q: debouncedQ, role, filters }),
    });
    // Defense in depth: even under "All", a CL never sees agencies. The directory
    // API also enforces this server-side (viewer-scoped pipeline); this guards
    // against stale or over-broad responses.
    const people = (data?.people ?? []).filter((p) => !(isCreativeLead && p.kind === 'agency'));

    // Active-filter chips — one removable chip per active facet (sort excluded).
    const chips: { key: string; label: string; clear: () => void }[] = [
        ...filters.artTypes.map((a) => ({
            key: `art:${a}`,
            label: a,
            clear: () =>
                setFilters((f) => ({ ...f, artTypes: f.artTypes.filter((x) => x !== a) })),
        })),
        ...filters.city.map((c) => ({
            key: `city:${c}`,
            label: c,
            clear: () => setFilters((f) => ({ ...f, city: f.city.filter((x) => x !== c) })),
        })),
        ...(filters.trust !== 'any'
            ? [
                  {
                      key: 'trust',
                      label: filters.trust === 'verified' ? 'Verified' : 'Trusted+',
                      clear: () => setFilters((f) => ({ ...f, trust: 'any' })),
                  },
              ]
            : []),
        ...(filters.hasMedia
            ? [
                  {
                      key: 'media',
                      label: 'Has portfolio',
                      clear: () => setFilters((f) => ({ ...f, hasMedia: false })),
                  },
              ]
            : []),
        ...filters.experience.map((e) => ({
            key: `exp:${e}`,
            label: e[0].toUpperCase() + e.slice(1),
            clear: () =>
                setFilters((f) => ({ ...f, experience: f.experience.filter((x) => x !== e) })),
        })),
        ...(filters.gender
            ? [
                  {
                      key: 'gender',
                      label: filters.gender,
                      clear: () => setFilters((f) => ({ ...f, gender: null })),
                  },
              ]
            : []),
    ];

    const hasFilters = activeFilterCount(filters) > 0;

    return (
        <>
            <Stack.Screen options={{ headerShown: false }} />
            <View style={{ flex: 1, backgroundColor: C.bg, paddingTop: 12, paddingHorizontal: 20 }}>
                <View
                    style={{
                        flexDirection: 'row',
                        alignItems: 'flex-end',
                        justifyContent: 'space-between',
                        marginBottom: 14,
                    }}
                >
                    <Text
                        style={{
                            fontFamily: 'DMSerifDisplay_400Regular',
                            color: C.t0,
                            fontSize: 24,
                        }}
                    >
                        Find talent
                    </Text>
                    {!isLoading && (
                        <Text
                            style={{
                                fontFamily: 'SpaceMono',
                                color: C.t3,
                                fontSize: 10,
                                letterSpacing: 0.4,
                                paddingBottom: 4,
                            }}
                        >
                            {people.length} {people.length === 1 ? 'person' : 'people'}
                        </Text>
                    )}
                </View>

                {/* Search + filter funnel */}
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                    <View
                        style={{
                            flex: 1,
                            flexDirection: 'row',
                            alignItems: 'center',
                            gap: 8,
                            backgroundColor: C.well,
                            borderWidth: 1,
                            borderColor: C.hair,
                            borderRadius: 12,
                            paddingHorizontal: 12,
                            paddingVertical: 9,
                        }}
                    >
                        <Search size={16} color={C.t3} />
                        <TextInput
                            value={q}
                            onChangeText={setQ}
                            placeholder="Search dancers, choreographers…"
                            placeholderTextColor={C.t3}
                            style={{
                                flex: 1,
                                fontFamily: 'Outfit-Regular',
                                color: C.t0,
                                fontSize: 13,
                            }}
                        />
                    </View>

                    {/* Funnel → opens the filter panel. Greyscale: fills grey (not orange)
                        when filters are active, with an off-white count badge. */}
                    <Pressable
                        onPress={() => setFilterOpen(true)}
                        accessibilityLabel="open-filters"
                        style={{
                            width: 44,
                            height: 44,
                            borderRadius: 12,
                            borderWidth: 1,
                            borderColor: hasFilters ? C.hair2 : C.hair,
                            backgroundColor: hasFilters ? C.avatarbg : C.well,
                            alignItems: 'center',
                            justifyContent: 'center',
                        }}
                    >
                        <Filter size={18} color={hasFilters ? C.t0 : C.t2} />
                        {hasFilters && (
                            <View
                                style={{
                                    position: 'absolute',
                                    top: -4,
                                    right: -4,
                                    minWidth: 16,
                                    height: 16,
                                    borderRadius: 8,
                                    backgroundColor: C.offwhite,
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    paddingHorizontal: 3,
                                }}
                            >
                                <Text
                                    style={{
                                        fontFamily: 'Outfit-SemiBold',
                                        color: C.offwhiteText,
                                        fontSize: 10,
                                    }}
                                >
                                    {activeFilterCount(filters)}
                                </Text>
                            </View>
                        )}
                    </Pressable>
                </View>

                {/* Role segment chips */}
                <View style={{ flexDirection: 'row', marginBottom: 12 }}>
                    {[
                        { k: null, l: 'All' },
                        { k: 'artist', l: 'Artists' },
                        { k: 'creative_lead', l: 'Creative Leads' },
                        // Agencies are hidden from creative_lead viewers.
                        ...(isCreativeLead ? [] : [{ k: 'agency', l: 'Agencies' }]),
                    ].map((r) => {
                        const active = role === r.k;
                        return (
                            <Pressable
                                key={r.l}
                                onPress={() => setRole(r.k)}
                                style={{
                                    borderWidth: 1,
                                    borderColor: C.hair2,
                                    backgroundColor: active ? C.avatarbg : 'transparent',
                                    borderRadius: 99,
                                    paddingHorizontal: 11,
                                    paddingVertical: 5,
                                    marginRight: 6,
                                }}
                            >
                                <Text
                                    style={{
                                        fontFamily: active ? 'Outfit-SemiBold' : 'Outfit-Regular',
                                        color: active ? C.t0 : C.t2,
                                        fontSize: 12,
                                    }}
                                >
                                    {r.l}
                                </Text>
                            </Pressable>
                        );
                    })}
                </View>

                {/* Active filters — removable off-white chips (the funnel opens the panel) */}
                {chips.length > 0 && (
                    <View
                        style={{
                            flexDirection: 'row',
                            flexWrap: 'wrap',
                            gap: 8,
                            marginBottom: 12,
                        }}
                    >
                        {chips.map((chip) => (
                            <Pressable
                                key={chip.key}
                                onPress={chip.clear}
                                accessibilityLabel={`clear-filter-${chip.key}`}
                                style={{
                                    flexDirection: 'row',
                                    alignItems: 'center',
                                    gap: 6,
                                    borderWidth: 1,
                                    borderColor: C.offwhite,
                                    backgroundColor: C.offwhite,
                                    borderRadius: 99,
                                    paddingLeft: 12,
                                    paddingRight: 8,
                                    paddingVertical: 5,
                                }}
                            >
                                <Text
                                    style={{
                                        fontFamily: 'Outfit-SemiBold',
                                        color: C.offwhiteText,
                                        fontSize: 12,
                                    }}
                                >
                                    {chip.label}
                                </Text>
                                <X size={13} color={C.t4} />
                            </Pressable>
                        ))}
                    </View>
                )}

                {/* Results */}
                {isLoading ? (
                    <TalentSkeleton />
                ) : (
                    <Animated.FlatList
                        data={people}
                        keyExtractor={(p: DirectoryPerson) => p._id}
                        onScroll={onNavScroll}
                        scrollEventThrottle={NAV_SCROLL_EVENT_THROTTLE}
                        contentContainerStyle={{ paddingBottom: navClearance }}
                        ListEmptyComponent={
                            <View style={{ marginTop: 60, alignItems: 'center', paddingHorizontal: 24 }}>
                                <View
                                    style={{
                                        width: 64,
                                        height: 64,
                                        borderRadius: 32,
                                        backgroundColor: C.orangeSoft,
                                        borderWidth: 1,
                                        borderColor: C.orangeLine,
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        marginBottom: 16,
                                    }}
                                >
                                    <Users size={26} color={C.orange} strokeWidth={2} />
                                </View>
                                <Text
                                    style={{
                                        fontFamily: 'DMSerifDisplay_400Regular',
                                        color: C.t0,
                                        fontSize: 20,
                                        marginBottom: 8,
                                        textAlign: 'center',
                                    }}
                                >
                                    No one matches yet
                                </Text>
                                <Text
                                    style={{
                                        fontFamily: 'Outfit-Regular',
                                        color: C.t3,
                                        fontSize: 12.5,
                                        lineHeight: 19,
                                        textAlign: 'center',
                                        maxWidth: 230,
                                    }}
                                >
                                    Try a different search or clear a filter to see more of the community.
                                </Text>
                            </View>
                        }
                        renderItem={({ item }) => {
                            const isSelf = !!currentUserId && item._id === String(currentUserId);
                            return (
                            <View>
                                <PersonCard
                                    person={item}
                                    onPress={() => router.push(`/(app)/profile/${item._id}` as any)}
                                    connState={isSelf ? undefined : connStateFor(item._id)}
                                    // The single Connect pill opens the Connect sheet.
                                    onConnect={isSelf ? undefined : () => setInvitePerson(
                                        invitePerson?._id === item._id ? null : item,
                                    )}
                                />
                                {invitePerson?._id === item._id && (
                                    <InviteSheet
                                        visible
                                        person={{
                                            _id: item._id,
                                            displayName: item.displayName,
                                            // kind drives toRole: artist | creative_lead | agency
                                            role: item.kind,
                                        }}
                                        onClose={() => setInvitePerson(null)}
                                        connState={connStateFor(item._id)}
                                        onConnectOnly={() => connectOnly(item._id)}
                                        isClient={isClient}
                                    />
                                )}
                            </View>
                            );
                        }}
                    />
                )}

                <TalentFilterSheet
                    visible={filterOpen}
                    applied={filters}
                    crafts={CATEGORIES}
                    cities={CITIES}
                    role={role}
                    q={debouncedQ}
                    onApply={setFilters}
                    onClose={() => setFilterOpen(false)}
                />
            </View>
        </>
    );
}
