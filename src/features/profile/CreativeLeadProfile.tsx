/**
 * CreativeLeadProfile.tsx
 *
 * The Creative Lead = COMPANY / ORGANIZATION profile page (Wellfound / LinkedIn
 * company inspired). One common page for every viewer (artist deciding whether to
 * apply, client sizing them up). A·Minimal language (#121216), mirrors the locked
 * mockup DOCS/04-design/mockups/creative-lead-profile.html.
 *
 * Section order: Masthead (cover · logo · name · verified + tier · type·city · stat
 * strip [A·Editorial] · connections·followers · Connect + Follow) → What we do (bio · specialties · details)
 * → Productions (shared MediaViewer showcase) → [Now hiring — Phase 2] → Events they
 * host (public) → [Reviews — Phase 2] → [Team — Phase 2].
 *
 * Data: GET /users/:id (public DTO; for the OWNER we merge GET /organizers/me which
 * is me-scoped and complete). Events via useEventsByOrganizer (public). There is NO
 * public organizerId gig endpoint yet → "Now hiring" is Phase 2 (hidden here).
 *
 * Cold-start safe: every showcase field may be absent — never crash. For a VISITOR
 * an absent section renders nothing; for the OWNER every section stays visible with
 * an "Add …" affordance (bio, website/Instagram, Productions, gigs, events), mirroring
 * the artist "Spotlight" page so the owner can always see & fill what's missing.
 *
 * The profile page for every creative_lead / organizer target (artist to apply,
 * client to size up).
 */

import { useMemo, useState } from 'react';
import {
    View,
    Text,
    Image,
    ScrollView,
    Pressable,
    Share,
    Linking,
    Modal,
    Alert,
    ActivityIndicator,
    useWindowDimensions,
    StyleSheet,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useConfirm } from '@/components/ui/ConfirmProvider';
import { ChevronLeft, MoreHorizontal, Check, Play, Settings, Eye, Plus, Pencil, ChevronRight, Image as LucideImage, Globe, Instagram, Youtube, Music2, UserPlus, Clock, Bell, Ban, Share2 } from 'lucide-react-native';

import { useUser } from '@/hooks/useUser';
import { useOrganizer } from '@/hooks/useOrganizer';
import { useEventsByOrganizer } from '@/hooks/useEventsByOrganizer';
import { useOrganizerGigsPublic } from '@/hooks/useOrganizerGigsPublic';
import { useOrganizerGigs } from '@/hooks/useGigs';
import { orgTypeLabel } from '@/constants/orgTypes';
import { isDeadlinePassed, deadlineDaysLeft } from '@/lib/deadline';
import MediaViewer, { type MediaViewerItem } from '@/components/profile/MediaViewer';
import { useConnectionStatus } from '@/features/profile/hooks/useConnectionStatus';
import { useMyConnectionsCount } from '@/hooks/useConnectionMeta';
import conversationService from '@/services/conversationService';
import * as Haptics from 'expo-haptics';
import { useFollow } from '@/hooks/useFollow';

// ── A·Minimal palette (shared with gig detail / artist home / mockup) ──
const C = {
    canvas: '#121216',
    card: '#1C1C23',
    well: '#212129',
    chip: '#24242E',
    chipB: '#3C3C47',
    hair: 'rgba(255,255,255,0.08)',
    hairSoft: 'rgba(255,255,255,0.06)',
    cream: '#FFFFFF',
    t1: '#D4D4D8',
    t2: '#A1A1AA',
    t3: '#8B8B99',
    t4: '#6B6B78',
    orange: '#FF6B35',
    orangeSoft: 'rgba(255,107,53,0.12)',
    orangeB: 'rgba(255,107,53,0.30)',
    green: '#22C55E',
    gold: '#F59E0B',
    blue: '#3B82F6',
};
const F = {
    serif: 'DMSerifDisplay_400Regular',
    mono: 'SpaceMono-Regular',
    light: 'Outfit-Light',
    body: 'Outfit-Regular',
    semi: 'Outfit-SemiBold',
    bold: 'Outfit-Bold',
};

// Warm gradient placeholders for the owner's empty Productions tiles (never flat grey —
// mirrors the artist "Spotlight" showcase bento).
const GRAD: [string, string][] = [
    ['#2a1206', '#120a14'],
    ['#2a0f22', '#120710'],
    ['#1a1030', '#0d0a16'],
];

type Props = {
    userId: string;
    isOwner?: boolean;
    viewerIsClientOrCL?: boolean;
};

// Loose view of the fields this page reads off the public DTO / organizer doc.
type CLData = {
    _id?: string;
    displayName?: string;
    organizationName?: string;
    profileImageUrl?: string;
    logoUrl?: string;
    coverImageUrl?: string;
    organizerTypeCategory?: string;
    city?: string;
    primaryCity?: string;
    tagline?: string;
    bio?: string;
    services?: string[];
    photos?: string[];
    organizationWebsite?: string;
    yearsInBusiness?: number;
    teamSize?: number;
    verified?: boolean;
    trustTier?: 'new' | 'rising' | 'trusted' | 'verified' | string;
    instagramHandle?: string;
    youtubeUrl?: string;
    spotifyUrl?: string;
    connections?: number;
    organizerStats?: {
        gigsPosted?: number;
        eventsCreated?: number;
        artistsHired?: number;
        averageRating?: number;
        totalReviews?: number;
        responseRate?: number;
        avgReplyMinutes?: number;
    };
    verification?: { businessVerified?: boolean; verificationLevel?: string };
};

const TIER_COLOR: Record<string, string> = {
    verified: C.gold,
    trusted: C.green,
    rising: C.blue,
    new: C.t3,
};

function replyLabel(stats?: CLData['organizerStats']): string | null {
    if (!stats) return null;
    const m = stats.avgReplyMinutes;
    if (m != null && m > 0) {
        if (m < 60) return `~${Math.round(m)}m`;
        return `~${Math.round(m / 60)}h`;
    }
    if (stats.responseRate != null) return `${Math.round(stats.responseRate)}%`;
    return null;
}

export function CreativeLeadProfile({ userId, isOwner = false, viewerIsClientOrCL }: Props) {
    const { data: fetched } = useUser(userId);
    // Owner gets the complete, me-scoped organizer doc merged over the public DTO.
    const { organizer } = useOrganizer();
    const { data: eventsData } = useEventsByOrganizer(userId);
    const { data: gigsData } = useOrganizerGigsPublic(userId);
    // Owner-only, me-scoped gig list (status + applicant counts + drafts). Disabled
    // for non-owners — the endpoint resolves gigs from req.user, so it must never run
    // for a visitor viewing someone else's page.
    const { data: ownerGigsRaw } = useOrganizerGigs(isOwner ? userId : '');
    // Real connection backend (user-to-user, role-agnostic) — replaces the old local "follow" stub.
    const {
        connectionStatus, sendRequest, withdrawRequest, removeConnection, isConnectionLoading,
        isBlocked, canBlock, block, unblock,
    } = useConnectionStatus(userId, isOwner);
    const { data: myConnectionsCount } = useMyConnectionsCount(isOwner);
    // Follow = one-way, instant subscription (notified when they post a gig/event).
    const { isFollowing, followerCount, toggle: toggleFollow, busy: followBusy } = useFollow(userId);

    const confirm = useConfirm();
    const [connBusy, setConnBusy] = useState(false);
    const [msgBusy, setMsgBusy] = useState(false);
    const [sheetOpen, setSheetOpen] = useState(false);
    const [previewAsVisitor, setPreviewAsVisitor] = useState(false);
    const [viewerIndex, setViewerIndex] = useState<number | null>(null);
    const [menuOpen, setMenuOpen] = useState(false);
    const insets = useSafeAreaInsets();

    // The page body is rendered by renderBody(owner): the live page passes `isOwner`,
    // and the "View as visitor" phone preview passes `false`. "View as visitor" opens a
    // centred phone-frame Modal over the blurred owner page rather than swapping inline.
    const { width: winW, height: winH } = useWindowDimensions();
    const phoneW = Math.min(winW - 56, 380);
    const phoneH = Math.min(winH * 0.72, phoneW * 2.0);

    const d: CLData = useMemo(() => {
        const base = (fetched ?? {}) as any;
        // Owner: merge the live, editable organizer doc (useOrganizer) over the user.
        if (isOwner && organizer) return { ...base, ...(organizer as unknown as CLData) };
        // Public (GET /users/:id) nests the organizer under `organizerDetails`; lift its
        // showcase fields (tagline/bio/services/website/logo/stats…) to the top level so
        // visitors see them too. User-level keys (_id, cover, Instagram…) still win.
        const od = (base.organizerDetails ?? {}) as any;
        return { ...od, ...base } as CLData;
    }, [fetched, organizer, isOwner]);

    const name = d.organizationName || d.displayName || 'Creative Lead';
    const initial = (name[0] || 'M').toUpperCase();
    const city = d.city || d.primaryCity || '';
    const typeLabel = orgTypeLabel(d.organizerTypeCategory);
    const typeCity = [typeLabel, city].filter(Boolean).join(' · ');
    const verified = d.verified ?? d.verification?.businessVerified ?? false;
    const tier = (d.trustTier || '').toLowerCase();
    const tierColor = TIER_COLOR[tier] || C.t3;

    const logo = d.logoUrl || d.profileImageUrl;
    const tagline = (d.tagline || '').trim();
    const services = (d.services ?? []).filter(Boolean);
    const photos = (d.photos ?? []).filter(Boolean);
    const website = (d.organizationWebsite || '').trim();
    const ig = (d.instagramHandle || '').trim();
    const igUrl = ig ? `https://instagram.com/${ig.replace(/^@/, '')}` : null;
    const youtube = (d.youtubeUrl || '').trim();
    const spotify = (d.spotifyUrl || '').trim();
    const events = eventsData?.events ?? [];
    const gigs = gigsData?.gigs ?? [];
    const gigsTotal = gigsData?.total ?? 0;

    // ── Owner-only derived data (available whenever isOwner, independent of the
    // visitor-preview toggle, so the live owner page keeps its gigs while previewing) ──
    const ownerGigs: any[] = isOwner ? ((ownerGigsRaw as any[]) ?? []) : [];
    const applicantsToReview = ownerGigs.reduce((a, g) => a + (g.applicants ?? 0), 0);
    // Page completeness — filled showcase fields over the set a company page needs.
    const completeChecks = [
        !!logo || !!d.coverImageUrl,
        !!d.bio,
        services.length > 0,
        photos.length > 0,
        !!website,
        d.teamSize != null,
    ];
    const completePct = Math.round((completeChecks.filter(Boolean).length / completeChecks.length) * 100);

    // Stat strip (A·Editorial) — only cells that have data.
    const st = d.organizerStats;
    const stats: { v: string; unit?: string; star?: boolean; l: string }[] = [];
    if (st?.gigsPosted != null) stats.push({ v: String(st.gigsPosted), l: 'Gigs hosted' });
    if (st?.averageRating != null) stats.push({ v: st.averageRating.toFixed(1), star: true, l: 'Rating' });
    if (st?.artistsHired != null) stats.push({ v: String(st.artistsHired), l: 'Hired' });
    const rl = replyLabel(st);
    if (rl) {
        const m = rl.match(/^(~?\d+)(\D*)$/);
        stats.push({ v: m ? m[1] : rl, unit: m ? m[2] : undefined, l: 'Replies' });
    }

    const mediaItems: MediaViewerItem[] = useMemo(
        () => photos.map((url) => ({ url, type: 'image' as const, title: name, location: city || undefined })),
        [photos, name, city],
    );

    const onShare = () => {
        Share.share({
            message: website ? `${name} on NETSA — ${website}` : `${name} on NETSA`,
        }).catch(() => {});
    };
    const onEditProfile = () => router.push('/(app)/client/agency-profile' as any);
    const onSettings = () => router.push('/(app)/settings' as any);
    const onPostGig = () => router.push('/(app)/create' as any);
    const onCreateEvent = () => router.push('/(app)/create?initialTab=event' as any);
    const onManageGigs = () => router.push('/(app)/dashboard/cl-work?face=hiring' as any);
    const onManageEvents = () => router.push('/(app)/dashboard/cl-work?face=hosting' as any);
    // Empty socials tap → company editor, scrolled to the Links section.
    const onEditLinks = () => router.push('/(app)/client/agency-profile?section=links' as any);

    const normalizedWebsite = website
        ? (/^https?:\/\//i.test(website) ? website : `https://${website}`)
        : null;
    const urlify = (v: string) => (/^https?:\/\//i.test(v) ? v : `https://${v}`);

    // Socials row (replaces the Website/Instagram KV rows) — website · instagram ·
    // youtube · spotify. Present → tap opens the link; empty → greyed, owner-tap opens
    // the editor's Links section. Website lives on the organizer, the rest on the user.
    const socials: { key: string; present: boolean; url: string | null; color: string; Icon: typeof Globe }[] = [
        { key: 'website', present: !!normalizedWebsite, url: normalizedWebsite, color: '#5BC7DE', Icon: Globe },
        { key: 'instagram', present: !!igUrl, url: igUrl, color: '#E863B0', Icon: Instagram },
        { key: 'youtube', present: !!youtube, url: youtube ? urlify(youtube) : null, color: '#F06A6A', Icon: Youtube },
        { key: 'spotify', present: !!spotify, url: spotify ? urlify(spotify) : null, color: '#1DB954', Icon: Music2 },
    ];

    // ── Connections as quiet meta (like the artist Spotlight) + connect/follow wiring ──
    const connections = isOwner ? (myConnectionsCount ?? 0) : (d.connections ?? 0);
    const connected = connectionStatus === 'connected';
    const pending = connectionStatus === 'pending';
    const recentGig = gigs[0];

    const haptic = () => { try { Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light); } catch { /* noop */ } };
    const onConnect = async () => {
        if (connBusy || isConnectionLoading) return;
        haptic();
        setConnBusy(true);
        try {
            // Request sent → open the sheet that nudges Follow ("don't miss their next gig or event").
            if (connectionStatus === 'none') { await sendRequest(); setSheetOpen(true); }
            else if (connectionStatus === 'pending') await withdrawRequest();
        } catch { /* hook surfaces its own errors */ }
        finally { setConnBusy(false); }
    };
    const openMessage = async () => {
        if (msgBusy) return;
        setMsgBusy(true);
        try {
            const conv = await conversationService.createConversation(userId);
            router.push((conv?._id ? `/(app)/inbox?c=${conv._id}` : '/(app)/inbox') as any);
        } catch { /* user can retry */ }
        finally { setMsgBusy(false); }
    };
    const onManageConnection = async () => {
        if (await confirm({ title: `Connected with ${name}`, confirmLabel: 'Remove connection', destructive: true })) {
            removeConnection().catch(() => {});
        }
    };
    const onFollow = () => { haptic(); toggleFollow(); };

    const renderBody = (owner: boolean) => (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 90 }} showsVerticalScrollIndicator={false}>
                {/* ═══ MASTHEAD — cover + identity; Edit-cover straddles the divider ═══ */}
                <View style={s.masthead}>
                {/* ═══ COVER + TOPBAR ═══ */}
                <View style={s.cover}>
                    {d.coverImageUrl ? (
                        <Image source={{ uri: d.coverImageUrl }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                    ) : (
                        <LinearGradient
                            colors={['#241a16', '#16131b', C.canvas]}
                            start={{ x: 0, y: 0 }}
                            end={{ x: 1, y: 1 }}
                            style={StyleSheet.absoluteFill}
                        />
                    )}
                    <LinearGradient colors={['transparent', C.canvas]} style={s.coverFade} />
                    <SafeAreaView edges={['top']} style={s.topBar}>
                        {owner ? (
                            // Owner: empty left slot so the right cluster sits flush-right.
                            <View style={s.topSpacer} />
                        ) : (
                            <Pressable onPress={() => router.back()} style={s.circle} hitSlop={10}>
                                <ChevronLeft size={18} color={C.t1} />
                            </Pressable>
                        )}
                        {owner ? (
                            // Owner: View-as-visitor pill, then the settings gear after it.
                            <View style={s.topRight}>
                                <Pressable onPress={() => setPreviewAsVisitor(true)} style={s.viewAs} hitSlop={10}>
                                    <Eye size={13} color={C.t1} />
                                    <Text style={s.viewAsText}>View as visitor</Text>
                                </Pressable>
                                <Pressable onPress={onSettings} style={s.circle} hitSlop={10}>
                                    <Settings size={17} color={C.t1} />
                                </Pressable>
                            </View>
                        ) : (
                            // Guests can only share, so they need no menu.
                            <Pressable onPress={canBlock ? () => setMenuOpen((v) => !v) : onShare} style={s.circle} hitSlop={10} accessibilityRole="button" accessibilityLabel={canBlock ? 'More' : 'Share'}>
                                <MoreHorizontal size={18} color={C.t1} />
                            </Pressable>
                        )}
                    </SafeAreaView>
                </View>

                {/* ═══ IDENTITY ═══ */}
                <View style={s.identity}>
                    <View style={s.logoWrap}>
                        <View style={s.logo}>
                            {logo ? (
                                <Image source={{ uri: logo }} style={s.logoImg} />
                            ) : (
                                <Text style={s.logoInitial}>{initial}</Text>
                            )}
                        </View>
                        {owner && (
                            <Pressable onPress={onEditProfile} style={s.logoEdit} hitSlop={6}>
                                <Pencil size={11} color={C.cream} />
                            </Pressable>
                        )}
                    </View>

                    <View style={s.nameRow}>
                        <Text style={s.orgName} numberOfLines={2}>{name}</Text>
                        {verified && (
                            <View style={s.vmark}><Check size={10} color={C.green} strokeWidth={3} /></View>
                        )}
                        {owner && (
                            <Pressable onPress={onEditProfile} hitSlop={8}>
                                <Pencil size={13} color={C.t3} />
                            </Pressable>
                        )}
                    </View>

                    {!!typeCity && <Text style={s.typeline}>{typeCity}</Text>}

                    {!!tagline && <Text style={s.tagline} numberOfLines={2}>{tagline}</Text>}

                    {!!tier && tier !== 'new' && (
                        <View style={[s.tier, { borderColor: tierColor + '44', backgroundColor: tierColor + '1A' }]}>
                            <View style={[s.tierDot, { backgroundColor: tierColor }]} />
                            <Text style={[s.tierText, { color: tierColor }]}>{tier.toUpperCase()}</Text>
                        </View>
                    )}

                    <Text style={s.cmeta}>
                        <Text
                            onPress={() => router.push('/(app)/network' as any)}
                            suppressHighlighting
                            accessibilityRole="link"
                            accessibilityLabel={`${connections} connections`}
                        >
                            <Text style={s.cstrong}>{connections}</Text> connections
                        </Text>
                        {followerCount > 0 && (
                            <><Text style={s.csep}>{'   ·   '}</Text><Text style={s.cstrong}>{followerCount}</Text> followers</>
                        )}
                    </Text>
                </View>
                {/* Edit-cover chip — last child, straddles the cover's bottom divider, bottom-right */}
                {owner && (
                    <Pressable onPress={onEditProfile} style={s.editCover} hitSlop={6}>
                        <Pencil size={11} color={C.cream} />
                        <Text style={s.editCoverText}>Edit cover</Text>
                    </Pressable>
                )}
                {/* ⋯ menu — out here because the cover clips what hangs below it */}
                {!owner && menuOpen && (
                    <View style={[s.menu, { top: insets.top + 50 }]}>
                        <Pressable style={s.menuItem} onPress={() => { setMenuOpen(false); onShare(); }}>
                            <Share2 size={15} color={C.t1} /><Text style={s.menuText}>Share</Text>
                        </Pressable>
                        {!isBlocked && (
                            <Pressable style={[s.menuItem, s.menuNext]} onPress={() => { setMenuOpen(false); block(name); }}>
                                <Ban size={15} color="#EF8A8A" /><Text style={[s.menuText, { color: '#EF8A8A' }]}>Block</Text>
                            </Pressable>
                        )}
                    </View>
                )}
                </View>

                <View style={s.sect}>
                    {/* ═══ STAT STRIP — A·Editorial (no-box, hairline-framed, centered) ═══ */}
                    {stats.length > 0 && (
                        <View style={s.stats}>
                            {stats.map((x, i) => (
                                <View key={x.l} style={s.statCellWrap}>
                                    {i > 0 && <View style={s.statDivider} />}
                                    <View style={s.statCell}>
                                        <Text style={s.statV}>
                                            {x.v}
                                            {x.star && <Text style={s.statStar}>★</Text>}
                                            {x.unit ? <Text style={s.statUnit}>{x.unit}</Text> : null}
                                        </Text>
                                        <Text style={s.statL}>{x.l}</Text>
                                    </View>
                                </View>
                            ))}
                        </View>
                    )}

                    {/* ═══ OWNER INSIGHTS — private "to review" nudge ═══ */}
                    {owner && applicantsToReview > 0 && (
                        <Pressable style={s.pband} onPress={onManageGigs}>
                            <Text style={s.pbLock}>🔒  Private to you</Text>
                            <View style={s.pbRow}>
                                <Text style={s.pbCount}>{applicantsToReview}</Text>
                                <Text style={s.pbLabel}>applicant{applicantsToReview === 1 ? '' : 's'}{'\n'}to review</Text>
                                <ChevronRight size={18} color={C.orange} style={{ marginLeft: 'auto' }} />
                            </View>
                        </Pressable>
                    )}

                    {/* ═══ ACTIONS ═══ */}
                    <View style={s.actions}>
                        {owner ? (
                            <>
                                <Pressable style={[s.btn, s.btnGhostFill]} onPress={onEditProfile}>
                                    <Text style={s.btnGhostFillText}>Edit profile</Text>
                                </Pressable>
                                <Pressable style={[s.btn, s.btnGhost]} onPress={onShare}>
                                    <Text style={s.btnGhostText}>Share</Text>
                                </Pressable>
                            </>
                        ) : (
                            <>
                                {/* Connect — a relationship (pending until they accept); long-press Message to manage */}
                                {isBlocked ? (
                                    <Pressable style={[s.btn, s.btnRow, s.btnGhost]} onPress={() => unblock(name)} disabled={isConnectionLoading}>
                                        <Ban size={14} color={C.t3} /><Text style={s.btnGhostText}>Unblock</Text>
                                    </Pressable>
                                ) : connected ? (
                                    <Pressable style={[s.btn, s.btnRow, s.btnGhost]} onPress={openMessage} onLongPress={onManageConnection} disabled={msgBusy} accessibilityLabel="Message · long-press to manage">
                                        {msgBusy ? <ActivityIndicator size="small" color={C.t1} /> : <Text style={s.btnGhostText}>Message</Text>}
                                    </Pressable>
                                ) : pending ? (
                                    <Pressable style={[s.btn, s.btnRow, s.btnGhost]} onPress={onConnect} disabled={connBusy} accessibilityLabel="Requested — tap to withdraw">
                                        {connBusy ? <ActivityIndicator size="small" color={C.t3} /> : <><Clock size={14} color={C.t3} /><Text style={s.btnGhostText}>Requested</Text></>}
                                    </Pressable>
                                ) : (
                                    <Pressable style={[s.btn, s.btnRow, s.btnFollow]} onPress={onConnect} disabled={connBusy} accessibilityLabel="Connect">
                                        {connBusy ? <ActivityIndicator size="small" color="#190B05" /> : <><UserPlus size={15} color="#190B05" /><Text style={s.btnFollowText}>Connect</Text></>}
                                    </Pressable>
                                )}
                                {/* Follow — one-way, instant alerts for their gigs & events */}
                                <Pressable style={[s.btn, s.btnRow, isFollowing ? s.btnFollowing : s.btnGhost]} onPress={onFollow} disabled={followBusy} accessibilityLabel={isFollowing ? 'Following — tap to unfollow' : 'Follow for gig and event alerts'}>
                                    {followBusy
                                        ? <ActivityIndicator size="small" color={isFollowing ? C.orange : C.t1} />
                                        : <><Bell size={15} color={isFollowing ? C.orange : C.t1} />{isFollowing ? <Text style={s.btnFollowingText}>Following</Text> : <Text style={s.btnGhostText}>Follow</Text>}</>}
                                </Pressable>
                            </>
                        )}
                    </View>

                    {/* ═══ PAGE COMPLETENESS NUDGE (owner) ═══ */}
                    {owner && completePct < 100 && (
                        <Pressable style={s.complete} onPress={onEditProfile}>
                            <View style={s.cring}><Text style={s.cringText}>{completePct}%</Text></View>
                            <View style={{ flex: 1 }}>
                                <Text style={s.cTitle}>Your page is nearly there.</Text>
                                <Text style={s.cBody}>Fill the rest to show up your best to artists &amp; clients.</Text>
                                <View style={s.cBar}><View style={[s.cFill, { width: `${completePct}%` }]} /></View>
                            </View>
                        </Pressable>
                    )}

                    {/* ═══ WHAT WE DO ═══ */}
                    {(d.bio || services.length > 0 || website || ig || youtube || spotify || owner) && (
                        <>
                            <View style={s.shead}>
                                <Text style={s.stitle}>What we do</Text>
                                {owner && (
                                    <Pressable onPress={onEditProfile} hitSlop={8}><Text style={s.seeall}>EDIT</Text></Pressable>
                                )}
                            </View>
                            {d.bio ? (
                                <Text style={s.bio}>{d.bio}</Text>
                            ) : owner ? (
                                <Pressable onPress={onEditProfile}>
                                    <Text style={s.addTxMuted}>Tell artists &amp; clients what your company does</Text>
                                </Pressable>
                            ) : null}

                            {(services.length > 0 || owner) && (
                                <View style={s.chips}>
                                    {services.map((svc, i) => (
                                        <View key={`${svc}-${i}`} style={s.chipPill}>
                                            <Text style={s.chipText}>{svc}</Text>
                                        </View>
                                    ))}
                                    {owner && (
                                        <Pressable style={[s.chipPill, s.chipAdd]} onPress={onEditProfile}>
                                            <Text style={[s.chipText, { color: C.t2 }]}>Add specialties</Text>
                                        </Pressable>
                                    )}
                                </View>
                            )}

                            {/* ═══ SOCIALS — website · instagram · youtube · spotify ═══ */}
                            {(owner || socials.some((x) => x.present)) && (
                                <View style={s.socialWrap}>
                                    <Text style={s.socialLabel}>Socials</Text>
                                    <View style={s.socialRow}>
                                        {socials.map((soc) =>
                                            soc.present ? (
                                                <Pressable
                                                    key={soc.key}
                                                    style={[s.social, s.socialOn]}
                                                    onPress={() => soc.url && Linking.openURL(soc.url).catch(() => {})}
                                                    accessibilityLabel={soc.key}
                                                >
                                                    <soc.Icon size={18} color={soc.color} />
                                                </Pressable>
                                            ) : owner ? (
                                                <Pressable
                                                    key={soc.key}
                                                    style={[s.social, s.socialOff]}
                                                    onPress={onEditLinks}
                                                    accessibilityLabel={`Add ${soc.key}`}
                                                >
                                                    <soc.Icon size={18} color={C.t4} />
                                                </Pressable>
                                            ) : null,
                                        )}
                                    </View>
                                </View>
                            )}
                        </>
                    )}

                    {/* ═══ PRODUCTIONS — shared MediaViewer showcase (owner sees it even when empty) ═══ */}
                    {(photos.length > 0 || owner) && (
                        <>
                            <View style={s.divsec} />
                            <View style={s.shead}>
                                <Text style={s.stitle}>Productions</Text>
                                {photos.length > 0 ? (
                                    owner ? (
                                        <Pressable onPress={onEditProfile} hitSlop={8}>
                                            <Text style={s.seeall}>MANAGE</Text>
                                        </Pressable>
                                    ) : photos.length > 3 ? (
                                        <Pressable onPress={() => setViewerIndex(0)} hitSlop={8}>
                                            <Text style={s.seeall}>See all →</Text>
                                        </Pressable>
                                    ) : null
                                ) : null}
                            </View>

                            {photos.length > 0 ? (
                                <>
                                    <Pressable style={s.mfeature} onPress={() => setViewerIndex(0)}>
                                        <Image source={{ uri: photos[0] }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                                        <LinearGradient colors={['transparent', 'rgba(8,6,10,0.78)']} style={s.mfeatureFade} />
                                        {photos.length > 1 && (
                                            <View style={s.mplay}><Play size={14} color="#fff" fill="#fff" /></View>
                                        )}
                                    </Pressable>

                                    {photos.length > 1 && (
                                        <View style={s.mgrid}>
                                            {photos.slice(1, 4).map((url, i) => {
                                                const idx = i + 1;
                                                const extra = photos.length - 4;
                                                const isLast = i === 2 && extra > 0;
                                                return (
                                                    <Pressable key={`${url}-${idx}`} style={s.mtile} onPress={() => setViewerIndex(idx)}>
                                                        <Image source={{ uri: url }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                                                        {isLast && (
                                                            <View style={s.mmore}><Text style={s.mmoreText}>+{extra}</Text></View>
                                                        )}
                                                    </Pressable>
                                                );
                                            })}
                                        </View>
                                    )}

                                    {st?.artistsHired != null && st.artistsHired > 0 && (
                                        <Text style={s.workedTxt}>
                                            {st.artistsHired} artists have worked with {name}
                                        </Text>
                                    )}
                                </>
                            ) : (
                                // Owner, no photos yet — an empty showcase grid (feature + 3 tiles)
                                // mirroring the artist page, each tile tappable → company editor.
                                <View>
                                    <Pressable style={s.mfeature} onPress={onEditProfile}>
                                        <LinearGradient colors={['#241a16', '#16131b']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                                        <View style={s.mph}>
                                            <LucideImage size={27} color="rgba(255,255,255,0.16)" strokeWidth={1.6} />
                                            <Text style={s.mphText}>Add your productions</Text>
                                            <Text style={s.mphSub}>SHOWCASE YOUR BEST SHOWS &amp; SHOOTS</Text>
                                        </View>
                                    </Pressable>
                                    <View style={s.mgrid}>
                                        {[0, 1, 2].map((i) => (
                                            <Pressable key={i} style={s.mtile} onPress={onEditProfile}>
                                                <LinearGradient colors={GRAD[i % GRAD.length]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
                                                <View style={s.mph}><LucideImage size={19} color="rgba(255,255,255,0.13)" strokeWidth={1.7} /></View>
                                            </Pressable>
                                        ))}
                                    </View>
                                </View>
                            )}
                        </>
                    )}

                    {/* ═══ YOUR GIGS (owner) / NOW HIRING (public) ═══ */}
                    {owner ? (
                        <>
                            <View style={s.divsec} />
                            <View style={s.shead}>
                                <Text style={s.stitle}>Your gigs</Text>
                                {ownerGigs.length > 0 && (
                                    <Pressable onPress={onManageGigs} hitSlop={8}>
                                        <Text style={s.seeall}>MANAGE ALL {ownerGigs.length} →</Text>
                                    </Pressable>
                                )}
                            </View>
                            <Pressable style={s.postcta} onPress={onPostGig}>
                                <View style={s.postPlus}><Plus size={18} color={C.orange} /></View>
                                <View style={{ flex: 1 }}>
                                    <Text style={s.postTitle}>Post a gig</Text>
                                    <Text style={s.postSub}>HIRE ARTISTS FOR YOUR NEXT SHOW</Text>
                                </View>
                            </Pressable>
                            {ownerGigs.map((g: any) => (
                                <OwnerGigCard key={g._id} g={g} />
                            ))}
                        </>
                    ) : gigs.length > 0 ? (
                        <>
                            <View style={s.divsec} />
                            <View style={s.shead}>
                                <Text style={s.stitle}>Now hiring</Text>
                                {gigsTotal > gigs.length && (
                                    <Text style={s.seeall}>See all {gigsTotal} →</Text>
                                )}
                            </View>
                            {gigs.map((g: any) => (
                                <RoleCard key={g._id} g={g} />
                            ))}
                        </>
                    ) : null}

                    {/* ═══ EVENTS — "Your events" (owner) / "Events they host" (public) ═══ */}
                    {(owner || events.length > 0) && (
                        <>
                            <View style={s.divsec} />
                            <View style={s.shead}>
                                <Text style={s.stitle}>{owner ? 'Your events' : 'Events they host'}</Text>
                                {events.length > 2 && (
                                    owner ? (
                                        <Pressable onPress={onManageEvents} hitSlop={8}>
                                            <Text style={s.seeall}>MANAGE ALL {events.length} →</Text>
                                        </Pressable>
                                    ) : (
                                        <Text style={s.seeall}>See all {events.length} →</Text>
                                    )
                                )}
                            </View>
                        </>
                    )}
                </View>

                {(owner || events.length > 0) && (
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={{ gap: 12, paddingHorizontal: 20 }}
                    >
                        {owner && (
                            <Pressable style={s.ecardAdd} onPress={onCreateEvent}>
                                <View style={s.postPlus}><Plus size={18} color={C.orange} /></View>
                                <Text style={s.ecardAddText}>Create{'\n'}event</Text>
                            </Pressable>
                        )}
                        {events.map((e: any) => <EventCard key={e._id} e={e} owner={owner} />)}
                    </ScrollView>
                )}

                {/* ═══ REVIEWS — Phase 2 · TEAM — Phase 2 ═══ */}

                <View style={s.frule} />
                <Text style={s.fcap}>{name.toUpperCase()}{d.yearsInBusiness != null ? ` · SINCE ${new Date().getFullYear() - d.yearsInBusiness}` : ''}</Text>
            </ScrollView>
    );

    return (
        <View style={s.container}>
            {renderBody(isOwner)}

            {viewerIndex !== null && mediaItems[viewerIndex] && (
                <MediaViewer
                    items={mediaItems}
                    index={viewerIndex}
                    onClose={() => setViewerIndex(null)}
                    artist={{ id: userId, name, location: city || undefined }}
                    isOwner={isOwner}
                />
            )}

            {/* ═══ VIEW-AS-VISITOR — centred phone-frame preview over the blurred page ═══ */}
            {isOwner && previewAsVisitor && (
                <Modal
                    visible
                    transparent
                    animationType="fade"
                    statusBarTranslucent
                    onRequestClose={() => setPreviewAsVisitor(false)}
                >
                    <BlurView intensity={26} tint="dark" style={StyleSheet.absoluteFill}>
                        <Pressable style={s.previewScrim} onPress={() => setPreviewAsVisitor(false)}>
                            <View style={s.previewHead}>
                                <Eye size={13} color={C.t2} />
                                <Text style={s.previewHeadText}>How visitors see your page</Text>
                            </View>

                            {/* Phone shell. Swallow taps so scrolling the preview doesn't dismiss it. */}
                            <Pressable style={[s.phone, { width: phoneW, height: phoneH }]} onPress={() => {}}>
                                <View style={s.phoneScreen}>
                                    {renderBody(false)}
                                    <LinearGradient
                                        colors={['transparent', 'rgba(5,5,8,0.85)']}
                                        style={s.phoneFade}
                                        pointerEvents="none"
                                    />
                                    <View style={s.phoneNotch} pointerEvents="none" />
                                </View>
                            </Pressable>

                            <Pressable style={s.previewDone} onPress={() => setPreviewAsVisitor(false)} hitSlop={8}>
                                <Text style={s.previewDoneText}>Done</Text>
                            </Pressable>
                        </Pressable>
                    </BlurView>
                </Modal>
            )}

            {/* ═══ CONNECT SHEET — "don't miss their next gig or event" → nudge Follow ═══ */}
            {sheetOpen && (
                <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={() => setSheetOpen(false)}>
                    <Pressable style={s.sheetScrim} onPress={() => setSheetOpen(false)}>
                        <Pressable style={s.sheet} onPress={() => {}}>
                            <View style={s.sheetGrab} />
                            <View style={s.okChip}>
                                <Check size={12} color={C.green} />
                                <Text style={s.okChipText}>Connection requested</Text>
                            </View>
                            <Text style={s.sheetH}>Don't miss their{'\n'}<Text style={{ color: C.orange }}>next gig or event.</Text></Text>
                            {recentGig ? (
                                <View style={s.gigPeek}>
                                    <Text style={s.gpKick}>They posted recently</Text>
                                    <Text style={s.gpTitle} numberOfLines={1}>{recentGig.title}</Text>
                                    <Text style={s.gpMeta} numberOfLines={1}>
                                        {[payLabel(recentGig.compensation), recentGig.location?.city].filter(Boolean).join('   ·   ')}
                                    </Text>
                                </View>
                            ) : null}
                            <Text style={s.gpNote}>
                                {recentGig
                                    ? 'Follow and the next one lands in your notifications.'
                                    : 'Follow to get a ping the moment they post a gig or event.'}
                            </Text>
                            <Pressable
                                style={[s.sheetPrimary, isFollowing && s.sheetPrimaryDone]}
                                onPress={() => { if (!isFollowing) onFollow(); setSheetOpen(false); }}
                                accessibilityLabel={isFollowing ? 'Following' : 'Follow for alerts'}
                            >
                                {isFollowing
                                    ? <><Check size={16} color={C.orange} /><Text style={s.sheetPrimaryDoneText}>Following</Text></>
                                    : <><Bell size={16} color="#190B05" /><Text style={s.sheetPrimaryText}>Follow for alerts</Text></>}
                            </Pressable>
                            <Pressable onPress={() => setSheetOpen(false)} hitSlop={8}>
                                <Text style={s.sheetGhostText}>Maybe later</Text>
                            </Pressable>
                        </Pressable>
                    </Pressable>
                </Modal>
            )}
        </View>
    );
}

export default CreativeLeadProfile;

// ── Small building blocks ──
function fmtDay(iso?: string): { d: string; m: string } {
    if (!iso) return { d: '', m: '' };
    try {
        const dt = new Date(iso);
        if (isNaN(dt.getTime())) return { d: '', m: '' };
        return {
            d: String(dt.getDate()),
            m: dt.toLocaleDateString('en-IN', { month: 'short' }).toUpperCase(),
        };
    } catch {
        return { d: '', m: '' };
    }
}

// Compact "role" card for Now hiring — serif title + ₹pay fact, facet pills,
// footer (schedule date · closes-in). Pay is a plain fact (no take-home math).
function payLabel(c?: any): string {
    if (!c) return '';
    const suffix: Record<string, string> = { hourly: '/hr', 'per-day': '/day', 'per-track': '/track', 'per-shoot': '/shoot' };
    const sfx = suffix[c.model] || '';
    if (typeof c.amount === 'number' && c.amount > 0) return `₹${c.amount.toLocaleString('en-IN')}${sfx}`;
    if (typeof c.minAmount === 'number' && typeof c.maxAmount === 'number') {
        return `₹${c.minAmount.toLocaleString('en-IN')}–${c.maxAmount.toLocaleString('en-IN')}${sfx}`;
    }
    if (c.negotiable) return 'Negotiable';
    return '';
}

function closesLabel(deadline?: string): string {
    if (!deadline) return '';
    // Calendar-day deadline: "Closed" only once the day is over for this viewer,
    // consistent with the apply gate (see @/lib/deadline).
    if (isDeadlinePassed(deadline)) return 'Closed';
    const days = deadlineDaysLeft(deadline);
    if (days == null) return '';
    if (days <= 0) return 'Closes today';
    if (days === 1) return 'Closes in 1 day';
    return `Closes in ${days} days`;
}

function RoleCard({ g }: { g: any }) {
    const pay = payLabel(g.compensation);
    const type = (g.artistTypes?.[0] || g.category || '').toString();
    const loc = g.location?.isRemote ? 'Remote' : (g.location?.city ? `On-site · ${g.location.city}` : '');
    const start = fmtDay(g.schedule?.startDate || g.startDate);
    const when = start.d ? `${start.m} ${start.d}` : '';
    const closes = closesLabel(g.applicationDeadline);
    const foot = [when, closes].filter(Boolean).join(' · ');
    const facets = [type, loc].filter(Boolean);

    return (
        <Pressable style={s.gcard} onPress={() => router.push(`/gigs/${g._id}` as any)}>
            <View style={s.gtop}>
                <Text style={s.gtitle} numberOfLines={2}>{g.title || 'Open role'}</Text>
                {!!pay && <Text style={s.gpay}>{pay}</Text>}
            </View>
            {facets.length > 0 && (
                <View style={s.gfacets}>
                    {facets.map((f, i) => (
                        <View key={`${f}-${i}`} style={s.gf}><Text style={s.gfText}>{f}</Text></View>
                    ))}
                </View>
            )}
            <View style={s.gfoot}>
                {!!foot && <Text style={s.gmeta}>{foot}</Text>}
                <Text style={s.gapply}>APPLY →</Text>
            </View>
        </Pressable>
    );
}

// Owner "Your gigs" card — status chip (Live/Draft/Closed) + pay + facets +
// footer action (applicant count, or "Finish & publish" for a draft).
function gigStatusMeta(status?: string, deadline?: string): { label: string; color: string } {
    switch (status) {
        case 'published': {
            const c = closesLabel(deadline);
            return { label: c && c !== 'Closed' ? `Live · ${c.replace('Closes', 'closes')}` : 'Live', color: C.green };
        }
        case 'draft': return { label: 'Draft · not visible yet', color: C.t3 };
        case 'paused': return { label: 'Paused', color: C.gold };
        case 'closed':
        case 'expired': return { label: 'Closed', color: C.t4 };
        default: return { label: status || '', color: C.t3 };
    }
}

function OwnerGigCard({ g }: { g: any }) {
    const pay = payLabel(g.compensation);
    const type = (g.artistTypes?.[0] || g.category || '').toString();
    const loc = g.location?.isRemote ? 'Remote' : (g.location?.city ? `On-site · ${g.location.city}` : '');
    const facets = [type, loc].filter(Boolean);
    const sm = gigStatusMeta(g.status, g.applicationDeadline);
    const isDraft = g.status === 'draft';
    const count = g.applicants ?? 0;
    const go = () => router.push((isDraft ? `/create?gigId=${g._id}` : `/gigs/${g._id}?tab=applicants`) as any);
    return (
        <Pressable style={s.gcard} onPress={go}>
            <View style={s.gstatus}>
                <View style={[s.gstatusDot, { backgroundColor: sm.color }]} />
                <Text style={[s.gstatusText, { color: sm.color }]}>{sm.label}</Text>
            </View>
            <View style={s.gtop}>
                <Text style={s.gtitle} numberOfLines={2}>{g.title || 'Untitled gig'}</Text>
                {!!pay && <Text style={s.gpay}>{pay}</Text>}
            </View>
            {facets.length > 0 && (
                <View style={s.gfacets}>
                    {facets.map((f, i) => (<View key={`${f}-${i}`} style={s.gf}><Text style={s.gfText}>{f}</Text></View>))}
                </View>
            )}
            <View style={s.gfoot}>
                <Text style={s.gapply}>
                    {isDraft ? 'Finish & publish →' : `${count} applicant${count === 1 ? '' : 's'} →`}
                </Text>
            </View>
        </Pressable>
    );
}

function EventCard({ e, owner }: { e: any; owner?: boolean }) {
    const title = e.title || e.name || 'Event';
    const kind = (e.eventType || e.type || e.category || '').toString().toUpperCase();
    const place = (e.venue?.city || e.city || e.location || '').toString().toUpperCase();
    const when = fmtDay(e.startDate || e.date || e.startsAt);
    const price =
        e.price === 0 || e.isFree ? 'Free'
        : e.price != null ? `₹${e.price}`
        : e.registration?.door != null ? `₹${e.registration.door}`
        : '';
    const cover = e.coverImageUrl || e.coverUrl || (Array.isArray(e.media) ? e.media[0]?.url : undefined);

    return (
        <Pressable style={s.ecard} onPress={owner ? () => router.push(`/events/${e._id}/manage/overview` as any) : undefined}>
            <View style={s.eposter}>
                {cover ? (
                    <Image source={{ uri: cover }} style={StyleSheet.absoluteFill} resizeMode="cover" />
                ) : (
                    <LinearGradient colors={['#2a1d30', '#17131c']} style={StyleSheet.absoluteFill} />
                )}
                {!!when.d && (
                    <View style={s.edate}>
                        <Text style={s.edateD}>{when.d}</Text>
                        <Text style={s.edateM}>{when.m}</Text>
                    </View>
                )}
                {!!kind && <View style={s.ekind}><Text style={s.ekindText}>{kind}</Text></View>}
            </View>
            <View style={s.ebody}>
                <Text style={s.ett} numberOfLines={1}>{title}</Text>
                {!!place && <Text style={s.emeta}>{place}</Text>}
                {!!price && <Text style={s.eprice}>{price}</Text>}
                {owner && <Text style={s.emanage}>MANAGE →</Text>}
            </View>
        </Pressable>
    );
}

// ── Styles ──
const s = StyleSheet.create({
    container: { flex: 1, backgroundColor: C.canvas },
    sect: { paddingHorizontal: 20 },

    // cover + topbar
    cover: { height: 132, position: 'relative', overflow: 'hidden' },
    coverFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 90 },
    topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 16, paddingTop: 8 },
    topRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
    topSpacer: { width: 36, height: 36 },
    circle: { width: 36, height: 36, borderRadius: 18, backgroundColor: 'rgba(10,10,12,0.55)', borderWidth: 1, borderColor: C.hair, alignItems: 'center', justifyContent: 'center' },

    // identity
    identity: { paddingHorizontal: 20, marginTop: -42 },
    logo: { width: 84, height: 84, borderRadius: 22, borderWidth: 3, borderColor: C.canvas, backgroundColor: '#2a1a12', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
    logoImg: { width: 78, height: 78, borderRadius: 19 },
    logoInitial: { fontFamily: F.serif, fontSize: 34, color: C.orange },
    nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 14 },
    orgName: { fontFamily: F.serif, fontSize: 25, color: C.cream, letterSpacing: -0.5, flexShrink: 1 },
    vmark: { width: 17, height: 17, borderRadius: 9, backgroundColor: 'rgba(34,197,94,0.14)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.4)', alignItems: 'center', justifyContent: 'center' },
    typeline: { fontFamily: F.mono, fontSize: 10, letterSpacing: 1.2, color: C.t3, textTransform: 'uppercase', marginTop: 7 },
    tagline: { fontFamily: F.body, fontSize: 14.5, lineHeight: 20, color: C.t1, marginTop: 9, maxWidth: 440 },
    tier: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', borderWidth: 1, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 4, marginTop: 12 },
    tierDot: { width: 5, height: 5, borderRadius: 3 },
    tierText: { fontFamily: F.mono, fontSize: 9, letterSpacing: 1.2 },

    // stat strip — editorial
    stats: { flexDirection: 'row', borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.hair, paddingVertical: 11, marginTop: 16 },
    statCellWrap: { flex: 1, flexDirection: 'row', alignItems: 'center' },
    statDivider: { width: 1, height: 26, backgroundColor: C.hairSoft },
    statCell: { flex: 1, alignItems: 'center' },
    statV: { fontFamily: F.serif, fontSize: 20, color: C.cream, letterSpacing: -0.4 },
    statStar: { fontFamily: F.serif, fontSize: 11, color: C.gold },
    statUnit: { fontFamily: F.serif, fontSize: 11, color: C.t3 },
    statL: { fontFamily: F.mono, fontSize: 7, letterSpacing: 0.9, color: C.t3, textTransform: 'uppercase', marginTop: 7 },

    // actions
    actions: { flexDirection: 'row', gap: 9, marginTop: 15 },
    btn: { flex: 1, paddingVertical: 10, borderRadius: 11, alignItems: 'center' },
    btnFollow: { backgroundColor: C.orange },
    btnFollowText: { fontFamily: F.bold, fontSize: 12.5, color: '#190B05', letterSpacing: 0.2 },
    btnFollowing: { backgroundColor: C.orangeSoft, borderWidth: 1, borderColor: C.orangeB },
    btnFollowingText: { fontFamily: F.bold, fontSize: 12.5, color: C.orange, letterSpacing: 0.2 },
    btnGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.hair },
    btnGhostText: { fontFamily: F.bold, fontSize: 12.5, color: C.t1, letterSpacing: 0.2 },
    btnGhostFill: { backgroundColor: C.chip, borderWidth: 1, borderColor: C.chipB },
    btnGhostFillText: { fontFamily: F.bold, fontSize: 12.5, color: C.cream, letterSpacing: 0.2 },
    btnRow: { flexDirection: 'row', gap: 7, justifyContent: 'center' },
    btnMore: { paddingVertical: 10, paddingHorizontal: 13, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
    cmeta: { fontFamily: F.body, fontSize: 12.5, color: C.t3, marginTop: 12 },
    cstrong: { fontFamily: F.semi, color: C.t1 },
    csep: { color: C.t4 },

    // connect sheet — "don't miss their next gig or event" → nudge Follow
    sheetScrim: { flex: 1, backgroundColor: 'rgba(5,5,8,0.62)', justifyContent: 'flex-end' },
    sheet: { backgroundColor: '#16161C', borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderColor: C.hair, paddingHorizontal: 20, paddingTop: 12, paddingBottom: 30 },
    sheetGrab: { width: 38, height: 4, borderRadius: 3, backgroundColor: 'rgba(255,255,255,0.16)', alignSelf: 'center', marginBottom: 16 },
    okChip: { flexDirection: 'row', alignItems: 'center', gap: 7, alignSelf: 'flex-start', backgroundColor: 'rgba(34,197,94,0.10)', borderWidth: 1, borderColor: 'rgba(34,197,94,0.26)', borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5 },
    okChipText: { fontFamily: F.mono, fontSize: 9.5, letterSpacing: 0.4, color: C.green },
    sheetH: { fontFamily: F.serif, fontSize: 24, lineHeight: 28, color: C.cream, letterSpacing: -0.3, marginTop: 14 },
    gigPeek: { backgroundColor: C.well, borderWidth: 1, borderColor: C.hair, borderRadius: 14, paddingHorizontal: 15, paddingVertical: 13, marginTop: 15 },
    gpKick: { fontFamily: F.mono, fontSize: 7.5, letterSpacing: 1, color: C.orange, textTransform: 'uppercase' },
    gpTitle: { fontFamily: F.serif, fontSize: 17, color: C.cream, marginTop: 7 },
    gpMeta: { fontFamily: F.body, fontSize: 12.5, color: C.t2, marginTop: 5 },
    gpNote: { fontFamily: F.body, fontSize: 12, color: C.t4, marginTop: 11, textAlign: 'center' },
    sheetPrimary: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: C.orange, borderRadius: 13, paddingVertical: 13, marginTop: 18 },
    sheetPrimaryText: { fontFamily: F.bold, fontSize: 14, color: '#190B05', letterSpacing: 0.2 },
    sheetPrimaryDone: { backgroundColor: C.orangeSoft, borderWidth: 1, borderColor: C.orangeB },
    sheetPrimaryDoneText: { fontFamily: F.bold, fontSize: 14, color: C.orange, letterSpacing: 0.2 },
    sheetGhostText: { fontFamily: F.semi, fontSize: 12.5, color: C.t3, textAlign: 'center', paddingVertical: 12, marginTop: 2 },

    // section head
    shead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end', marginTop: 28, marginBottom: 13 },
    stitle: { fontFamily: F.serif, fontSize: 21, color: C.cream, letterSpacing: -0.4 },
    seeall: { fontFamily: F.mono, fontSize: 9.5, letterSpacing: 1, color: C.orange },
    divsec: { height: 1, backgroundColor: C.hair, marginTop: 28 },

    // about
    bio: { fontFamily: F.body, fontSize: 13.5, lineHeight: 22, color: C.t1 },
    // Greyish placeholder-style prompt (bio) — reads as dimmed placeholder, not a loud CTA.
    addTxMuted: { fontFamily: F.body, fontSize: 13.5, lineHeight: 22, color: C.t3 },
    // Socials — website · instagram · youtube · spotify icon buttons (replaces the Website/IG KV).
    socialWrap: { marginTop: 18 },
    socialLabel: { fontFamily: F.mono, fontSize: 8, letterSpacing: 1.2, color: C.t4, textTransform: 'uppercase', marginBottom: 11 },
    socialRow: { flexDirection: 'row', gap: 10 },
    social: { width: 46, height: 46, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 1 },
    socialOn: { backgroundColor: 'rgba(255,255,255,0.05)', borderColor: C.hair },   // present → active, tap opens link
    socialOff: { backgroundColor: 'transparent', borderColor: C.hair, borderStyle: 'dashed' }, // empty → greyed, owner-tap → editor
    // Empty Productions tiles — faint image glyph over a warm gradient (mirrors Spotlight).
    mph: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', gap: 7 },
    mphText: { fontFamily: F.semi, fontSize: 13, color: C.t2 },
    mphSub: { fontFamily: F.mono, fontSize: 8, letterSpacing: 0.8, color: C.t4, textTransform: 'uppercase' },
    chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 7, marginTop: 14 },
    chipPill: { backgroundColor: C.chip, borderWidth: 1, borderColor: C.chipB, borderRadius: 999, paddingHorizontal: 11, paddingVertical: 5 },
    chipText: { fontFamily: F.mono, fontSize: 10, color: C.t2, letterSpacing: 0.3 },

    // productions showcase
    mfeature: { height: 158, borderRadius: 13, overflow: 'hidden', backgroundColor: '#17131c', position: 'relative' },
    mfeatureFade: { position: 'absolute', left: 0, right: 0, bottom: 0, top: '45%' },
    mplay: { position: 'absolute', top: '50%', left: '50%', marginLeft: -22, marginTop: -22, width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(10,10,12,0.5)', borderWidth: 1, borderColor: C.hair, alignItems: 'center', justifyContent: 'center' },
    mgrid: { flexDirection: 'row', gap: 7, marginTop: 7 },
    mtile: { flex: 1, height: 92, borderRadius: 11, overflow: 'hidden', backgroundColor: '#191419' },
    mmore: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(10,10,12,0.5)' },
    mmoreText: { fontFamily: F.mono, fontSize: 12, color: C.t1 },
    workedTxt: { fontFamily: F.mono, fontSize: 10, letterSpacing: 0.3, color: C.t2, marginTop: 12 },

    // now hiring — role cards
    gcard: { backgroundColor: C.card, borderWidth: 1, borderColor: C.hair, borderRadius: 15, padding: 14, marginBottom: 9 },
    gtop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 },
    gtitle: { flex: 1, fontFamily: F.serif, fontSize: 17, letterSpacing: -0.3, color: C.cream, lineHeight: 20 },
    gpay: { fontFamily: F.serif, fontSize: 16, color: C.cream },
    gfacets: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 10 },
    gf: { backgroundColor: C.chip, borderWidth: 1, borderColor: C.chipB, borderRadius: 999, paddingHorizontal: 9, paddingVertical: 3 },
    gfText: { fontFamily: F.mono, fontSize: 9, letterSpacing: 0.3, color: C.t2 },
    gfoot: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 11, paddingTop: 10, borderTopWidth: 1, borderTopColor: C.hairSoft },
    gmeta: { fontFamily: F.mono, fontSize: 9, letterSpacing: 0.3, color: C.t3 },
    gapply: { marginLeft: 'auto', fontFamily: F.mono, fontSize: 9, letterSpacing: 1, color: C.orange },

    // events rail
    ecard: { width: 208, borderRadius: 14, borderWidth: 1, borderColor: C.hair, overflow: 'hidden', backgroundColor: C.card },
    eposter: { height: 94, position: 'relative' },
    edate: { position: 'absolute', top: 8, left: 8, backgroundColor: 'rgba(10,10,12,0.6)', borderWidth: 1, borderColor: C.hair, borderRadius: 8, paddingHorizontal: 7, paddingVertical: 4, alignItems: 'center' },
    edateD: { fontFamily: F.serif, fontSize: 15, color: C.cream, lineHeight: 15 },
    edateM: { fontFamily: F.mono, fontSize: 7, letterSpacing: 1, color: C.t2 },
    ekind: { position: 'absolute', top: 8, right: 8, backgroundColor: 'rgba(139,92,246,0.18)', borderRadius: 5, paddingHorizontal: 6, paddingVertical: 2 },
    ekindText: { fontFamily: F.mono, fontSize: 7.5, letterSpacing: 1, color: '#8B5CF6' },
    ebody: { padding: 12 },
    ett: { fontFamily: F.serif, fontSize: 15, color: C.cream },
    emeta: { fontFamily: F.mono, fontSize: 8.5, letterSpacing: 0.3, color: C.t2, marginTop: 6 },
    eprice: { fontFamily: F.mono, fontSize: 9, letterSpacing: 0.5, color: C.t1, marginTop: 8 },

    // footer
    frule: { alignSelf: 'center', width: '34%', height: 1, backgroundColor: C.hair, marginTop: 28, marginBottom: 9 },
    fcap: { textAlign: 'center', fontFamily: F.bold, fontSize: 9, letterSpacing: 2, color: C.t4, paddingBottom: 22 },

    // ── Owner layer ──
    // masthead owner controls
    viewAs: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 36, paddingHorizontal: 12, borderRadius: 18, backgroundColor: 'rgba(10,10,12,0.55)', borderWidth: 1, borderColor: C.hair },
    viewAsText: { fontFamily: F.semi, fontSize: 11, color: C.t1 },
    // Masthead wraps cover(132) + identity; relative so Edit-cover can straddle the divider.
    masthead: { position: 'relative' },
    // Centred on the cover's bottom edge (the divider, y=132): top 118 = 132 − half the chip.
    // Last child of masthead + high z, so it paints over both cover and identity.
    editCover: { position: 'absolute', right: 16, top: 118, zIndex: 10, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(10,10,12,0.72)', borderWidth: 1, borderColor: C.hair, borderRadius: 999, paddingHorizontal: 10, paddingVertical: 6 },
    editCoverText: { fontFamily: F.semi, fontSize: 10.5, color: C.cream },
    menu: { position: 'absolute', right: 16, zIndex: 20, elevation: 12, minWidth: 170, backgroundColor: C.card, borderWidth: 1, borderColor: C.hair, borderRadius: 14 },
    menuItem: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 13, paddingHorizontal: 14 },
    menuNext: { borderTopWidth: 1, borderTopColor: C.hair },
    menuText: { fontFamily: F.semi, fontSize: 13, color: C.t1 },
    logoWrap: { width: 84, position: 'relative' },
    logoEdit: { position: 'absolute', right: -4, bottom: -4, width: 26, height: 26, borderRadius: 13, backgroundColor: C.orange, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: C.canvas },

    // insights band
    pband: { backgroundColor: '#0D0D12', borderWidth: 1, borderColor: C.hair, borderLeftWidth: 2, borderLeftColor: C.orange, borderRadius: 13, padding: 14, marginTop: 16 },
    pbLock: { fontFamily: F.mono, fontSize: 8.5, letterSpacing: 1, color: C.t3, textTransform: 'uppercase', marginBottom: 10 },
    pbRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    pbCount: { fontFamily: F.serif, fontSize: 30, color: C.cream, letterSpacing: -0.5 },
    pbLabel: { fontFamily: F.mono, fontSize: 9, letterSpacing: 0.6, color: C.t2, textTransform: 'uppercase', lineHeight: 13 },

    // completeness nudge
    complete: { flexDirection: 'row', alignItems: 'center', gap: 14, backgroundColor: C.well, borderWidth: 1, borderColor: C.hair, borderRadius: 13, padding: 14, marginTop: 12 },
    cring: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: C.orange, alignItems: 'center', justifyContent: 'center' },
    cringText: { fontFamily: F.bold, fontSize: 12, color: C.orange },
    cTitle: { fontFamily: F.semi, fontSize: 13.5, color: C.cream },
    cBody: { fontFamily: F.body, fontSize: 11.5, color: C.t3, marginTop: 2 },
    cBar: { height: 3, borderRadius: 99, backgroundColor: C.hair, overflow: 'hidden', marginTop: 9 },
    cFill: { height: '100%', borderRadius: 99, backgroundColor: C.orange },

    // post-a-gig CTA + gig status + add-chip
    postcta: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.well, borderWidth: 1, borderColor: C.hair, borderStyle: 'dashed', borderRadius: 14, padding: 14, marginBottom: 10 },
    postPlus: { width: 34, height: 34, borderRadius: 17, backgroundColor: C.orangeSoft, alignItems: 'center', justifyContent: 'center' },
    postTitle: { fontFamily: F.semi, fontSize: 14.5, color: C.cream },
    postSub: { fontFamily: F.mono, fontSize: 8.5, letterSpacing: 0.8, color: C.t3, textTransform: 'uppercase', marginTop: 2 },
    gstatus: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 9 },
    gstatusDot: { width: 6, height: 6, borderRadius: 3 },
    gstatusText: { fontFamily: F.mono, fontSize: 9, letterSpacing: 0.6, textTransform: 'uppercase' },
    chipAdd: { borderColor: C.chipB, borderStyle: 'dashed', backgroundColor: 'transparent' },

    // create-event tile + manage + preview bar
    ecardAdd: { width: 128, borderRadius: 14, borderWidth: 1, borderColor: C.hair, borderStyle: 'dashed', backgroundColor: C.well, alignItems: 'center', justifyContent: 'center', gap: 8, paddingVertical: 20 },
    ecardAddText: { fontFamily: F.semi, fontSize: 12, color: C.t1, textAlign: 'center', lineHeight: 15 },
    emanage: { fontFamily: F.mono, fontSize: 9, letterSpacing: 0.8, color: C.orange, marginTop: 8 },
    // View-as-visitor phone-frame preview
    previewScrim: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 36, gap: 16, backgroundColor: 'rgba(6,6,10,0.42)' },
    previewHead: { flexDirection: 'row', alignItems: 'center', gap: 7 },
    previewHeadText: { fontFamily: F.semi, fontSize: 12, color: C.t2, letterSpacing: 0.3 },
    phone: { borderRadius: 46, borderWidth: 9, borderColor: '#060608', backgroundColor: '#060608', overflow: 'hidden', shadowColor: '#000', shadowOffset: { width: 0, height: 24 }, shadowOpacity: 0.55, shadowRadius: 44, elevation: 24 },
    phoneScreen: { flex: 1, borderRadius: 37, overflow: 'hidden', backgroundColor: C.canvas },
    phoneNotch: { position: 'absolute', top: 11, left: '50%', width: 104, height: 24, marginLeft: -52, borderRadius: 12, backgroundColor: '#060608' },
    phoneFade: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 44 },
    previewDone: { paddingHorizontal: 28, paddingVertical: 11, borderRadius: 22, backgroundColor: C.cream },
    previewDoneText: { fontFamily: F.bold, fontSize: 13, color: '#121216', letterSpacing: 0.2 },
});
