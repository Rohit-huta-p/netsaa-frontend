import { useState, useRef, useEffect } from 'react';
import { View, Text, Pressable, TextInput, ActivityIndicator, ScrollView, StyleSheet } from 'react-native';
import Animated from 'react-native-reanimated';
import { useBottomNavScroll, NAV_SCROLL_EVENT_THROTTLE } from '@/components/nav/navVisibility';
import { Stack, useRouter, useLocalSearchParams } from 'expo-router';
import { useQuery, useQueryClient, keepPreviousData } from '@tanstack/react-query';
import { Search, Filter, X, Users, SlidersHorizontal } from 'lucide-react-native';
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
    // Active-tab + filter-badge accent. Greyscale to match the directory's current
    // palette; flip both to '#FF6B35' / '#190B05' for the events board's orange.
    accent: '#E8E8EC',
    accentInk: '#1C1C23',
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
    'Visual Artist',
    'Model',
    'Photographer',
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

// Header chrome styles (mirrors the events board's masthead → toolbar → tabs →
// count rhythm; src/components/events/board + app/(app)/events/index.tsx).
const hs = StyleSheet.create({
    // Masthead
    masthead: { marginBottom: 14 },
    eyebrow: { fontFamily: 'SpaceMono-Regular', fontSize: 10, letterSpacing: 2, color: C.t3 },
    title: { fontFamily: 'DMSerifDisplay_400Regular', fontSize: 26, letterSpacing: -0.4, color: C.t0, marginTop: 7 },
    sub: { fontFamily: 'Outfit-Regular', fontSize: 12.5, color: C.t2, marginTop: 6, lineHeight: 19 },

    // Toolbar: search · funnel
    toolbar: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 14 },
    search: {
        flex: 1,
        height: 46,
        backgroundColor: C.well,
        borderWidth: 1,
        borderColor: C.hair,
        borderRadius: 14,
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 14,
        gap: 10,
    },
    searchInput: { flex: 1, fontFamily: 'Outfit-Regular', color: C.t0, fontSize: 14, padding: 0 },
    funnel: { width: 46, height: 46, borderRadius: 14, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
    funnelBadge: {
        position: 'absolute',
        top: -5,
        right: -5,
        minWidth: 17,
        height: 17,
        paddingHorizontal: 4,
        borderRadius: 9,
        backgroundColor: C.accent,
        borderWidth: 2,
        borderColor: C.bg,
        alignItems: 'center',
        justifyContent: 'center',
    },
    funnelBadgeTxt: { fontFamily: 'Outfit-Bold', fontSize: 9, color: C.accentInk },

    // Role tabs + More pill
    tabsRow: { marginBottom: 14, flexGrow: 0, flexShrink: 0 },
    tab: {
        height: 33,
        paddingHorizontal: 14,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: C.hair2,
        alignItems: 'center',
        justifyContent: 'center',
    },
    tabOn: { backgroundColor: C.accent, borderColor: C.accent },
    tabTxt: { fontFamily: 'SpaceMono-Regular', fontSize: 10, letterSpacing: 1, color: C.t2 },
    tabTxtOn: { fontFamily: 'Outfit-Bold', color: C.accentInk },
    more: {
        height: 33,
        paddingHorizontal: 13,
        borderRadius: 11,
        borderWidth: 1,
        borderColor: C.hair2,
        backgroundColor: C.well,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 7,
    },
    moreTxt: { fontFamily: 'SpaceMono-Regular', fontSize: 10, letterSpacing: 1, color: C.t1 },
    moreBadge: {
        minWidth: 15,
        height: 15,
        paddingHorizontal: 4,
        borderRadius: 8,
        backgroundColor: C.accent,
        alignItems: 'center',
        justifyContent: 'center',
    },
    moreBadgeTxt: { fontFamily: 'Outfit-Bold', fontSize: 9, color: C.accentInk },

    // Active-filter chips
    chipsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 },
    chip: {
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
    },
    chipTxt: { fontFamily: 'Outfit-SemiBold', fontSize: 12, color: C.offwhiteText },

    // Count row
    countRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: 10,
        minHeight: 20,
    },
    count: { fontFamily: 'SpaceMono-Regular', fontSize: 10, letterSpacing: 1.6, color: C.t3 },
    countB: { fontFamily: 'Outfit-Bold', color: C.t1 },
});

export default function Talent() {
    const router = useRouter();
    const queryClient = useQueryClient();
    const navClearance = (useMobileTabBarHeight() || 64) + 56;
    const onNavScroll = useBottomNavScroll();
    const listRef = useRef<any>(null);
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

    const { data, isLoading, isFetching } = useQuery({
        queryKey: ['directory', debouncedQ, role, filters],
        queryFn: () => directoryService.list({ q: debouncedQ, role, filters }),
        // Keep previous results on screen while a new query (debounced search, tab,
        // or filter change) is in flight — no teardown to skeletons mid-search,
        // mirroring the events board. isFetching drives the quiet count-row spinner.
        placeholderData: keepPreviousData,
    });
    // Defense in depth: even under "All", a CL never sees agencies. The directory
    // API also enforces this server-side (viewer-scoped pipeline); this guards
    // against stale or over-broad responses.
    const people = (data?.people ?? []).filter((p) => !(isCreativeLead && p.kind === 'agency'));

    // The pinned header keeps the list mounted across searches (the old layout
    // unmounted it on each load, which reset scroll as a side effect). Reset to
    // the top when the query changes so new results don't land mid-list.
    useEffect(() => {
        listRef.current?.scrollToOffset({ offset: 0, animated: false });
    }, [debouncedQ, role, filters]);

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
                {/* Masthead — eyebrow · serif title · subtitle (mirrors the events board) */}
                <View style={hs.masthead}>
                    <Text style={hs.eyebrow}>DISCOVER · TALENT</Text>
                    <Text style={hs.title}>Find talent</Text>
                    <Text style={hs.sub}>{'Dancers, actors, musicians & creative leads.'}</Text>
                </View>

                {/* Toolbar: search · filter funnel */}
                <View style={hs.toolbar}>
                    <View style={hs.search}>
                        <Search size={18} color={isFetching && q ? C.t0 : C.t3} />
                        <TextInput
                            value={q}
                            onChangeText={setQ}
                            placeholder="Search dancers, choreographers…"
                            placeholderTextColor={C.t3}
                            style={hs.searchInput}
                            returnKeyType="search"
                        />
                        {q.length > 0 && (
                            <Pressable onPress={() => setQ('')} hitSlop={8} accessibilityLabel="clear-search">
                                <X size={16} color={C.t2} />
                            </Pressable>
                        )}
                    </View>

                    {/* Funnel → opens the refine sheet. Greyscale fill when filters are
                        active, with an off-white count badge. */}
                    <Pressable
                        onPress={() => setFilterOpen(true)}
                        accessibilityLabel="open-filters"
                        style={[
                            hs.funnel,
                            {
                                borderColor: hasFilters ? C.hair2 : C.hair,
                                backgroundColor: hasFilters ? C.avatarbg : C.well,
                            },
                        ]}
                    >
                        <Filter size={18} color={hasFilters ? C.t0 : C.t2} />
                        {hasFilters && (
                            <View style={hs.funnelBadge}>
                                <Text style={hs.funnelBadgeTxt}>{activeFilterCount(filters)}</Text>
                            </View>
                        )}
                    </Pressable>
                </View>

                {/* Role tabs + More pill (a second entry into the refine sheet) */}
                <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 8, paddingRight: 4 }}
                    style={hs.tabsRow}
                >
                    {[
                        { k: null, l: 'All' },
                        { k: 'artist', l: 'Artists' },
                        { k: 'creative_lead', l: 'Creative Leads' },
                        // Agencies are hidden from creative_lead viewers.
                        ...(isCreativeLead ? [] : [{ k: 'agency', l: 'Agencies' }]),
                    ].map((r) => {
                        const active = role === r.k;
                        return (
                            <Pressable key={r.l} onPress={() => setRole(r.k)} style={[hs.tab, active && hs.tabOn]}>
                                <Text style={[hs.tabTxt, active && hs.tabTxtOn]}>{r.l.toUpperCase()}</Text>
                            </Pressable>
                        );
                    })}
                    <Pressable onPress={() => setFilterOpen(true)} style={hs.more} accessibilityLabel="more-filters">
                        <SlidersHorizontal size={13} color={C.t2} />
                        <Text style={hs.moreTxt}>MORE</Text>
                        {hasFilters && (
                            <View style={hs.moreBadge}>
                                <Text style={hs.moreBadgeTxt}>{activeFilterCount(filters)}</Text>
                            </View>
                        )}
                    </Pressable>
                </ScrollView>

                {/* Active filters — removable off-white chips */}
                {chips.length > 0 && (
                    <View style={hs.chipsRow}>
                        {chips.map((chip) => (
                            <Pressable
                                key={chip.key}
                                onPress={chip.clear}
                                accessibilityLabel={`clear-filter-${chip.key}`}
                                style={hs.chip}
                            >
                                <Text style={hs.chipTxt}>{chip.label}</Text>
                                <X size={13} color={C.t4} />
                            </Pressable>
                        ))}
                    </View>
                )}

                {/* Count row (mirrors the events board's "{n} · FOUND") */}
                <View style={hs.countRow}>
                    {isLoading ? (
                        <Text style={hs.count}>SEARCHING…</Text>
                    ) : (
                        <Text style={hs.count}>
                            <Text style={hs.countB}>{people.length}</Text>
                            {` ${people.length === 1 ? 'PERSON' : 'PEOPLE'} · FOUND`}
                        </Text>
                    )}
                    {isFetching && !isLoading ? <ActivityIndicator size="small" color={C.t3} /> : null}
                </View>

                {/* Results */}
                {isLoading ? (
                    <TalentSkeleton />
                ) : (
                    <Animated.FlatList
                        ref={listRef}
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
