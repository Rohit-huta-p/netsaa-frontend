// src/components/dashboard/creativeLead/home/CreativeLeadDiscover.tsx
//
// Section 4 — Discover. A horizontal peek rail (card 1 fills, card 2 peeks ~20%
// to signal swipe), mirroring ArtistDiscover's grammar.
//
// Client is deferred app-wide, so Discover has a single live face today: TALENT
// — artist discovery. Person-led cards (avatar · craft · name · city · trust)
// with an inline Connect; the card taps through to the artist's profile, and
// SEE ALL opens the Talent tab (/talent). The feed is GET /users/directory
// (directoryService), the same users-service endpoint behind the Talent screen,
// role-scoped to artists (a CL hires DOWN the chain). Connect reuses the Talent
// screen's query keys + optimistic flow, so state stays in sync across screens.
//
// Connect is the shippable action today: a CL can only Connect to an artist
// (InviteSheet hides its pitch section for non-client viewers, and there is no
// CL→gig invite flow yet). "Invite to your gig" is the net-new follow-up.
//
// Client briefs are preserved behind CLIENT_BRIEFS_ENABLED (off): flip it and a
// "Client briefs" tab returns alongside Talent, with its own live feed + rail.
// Design: DOCS/04-design/mockups/cl-discover-talent.html.

import React, { useMemo, useState } from 'react';
import { View, Text, Pressable, ScrollView, StyleSheet, Dimensions, Image } from 'react-native';
import { useRouter } from 'expo-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Check } from 'lucide-react-native';
import { requirementService } from '@/services/requirementService';
import { directoryService } from '@/services/directoryService';
import connectionService from '@/services/connectionService';
import { useAuthStore } from '@/stores/authStore';
import { HC, HF, SectionTitle, SegTabs, fmtRupees, fmtShortDate } from '@/components/dashboard/artist/home/ui';

// Client briefs stay gated off while the client role is deferred (no clients →
// nothing to pitch on). Flip to true to bring back the "Client briefs" tab, its
// live feed and rail — the Talent face stays live either way.
const CLIENT_BRIEFS_ENABLED = false;

type Tab = 'briefs' | 'talent';
type ConnState = 'none' | 'pending' | 'connected';

const SCREEN_W = Dimensions.get('window').width;
const GUTTER = 20;
const GAP = 12;
const CARD_W = Math.min(300, Math.round((SCREEN_W - GUTTER - GAP) / 1.2));
const MAX = 4;
const TALENT_CARD_H = 176;

// ── Client-brief helpers (dormant) ──
const briefTitle = (r: any): string => r?.occasionText || r?.title || 'Client brief';
const briefMeta = (r: any): string =>
  [r?.clientSnapshot?.displayName, r?.city || r?.clientSnapshot?.city].filter(Boolean).join(' · ').toUpperCase();
const briefBudget = (r: any): string => {
  const b = r?.budgetMax ?? r?.budgetMin ?? null;
  return b ? fmtRupees(b) : 'Budget open';
};

// ── Talent helpers ──
const initials = (name?: string): string =>
  (name || '?').split(' ').filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';

// Tinted initial discs (face-forward but no stock photos), cycled by index.
const AVT_TINTS: [string, string][] = [
  ['rgba(255,107,53,0.16)', '#FFC9A8'],
  ['rgba(139,92,246,0.18)', '#CBB6F7'],
  ['rgba(59,130,246,0.16)', '#AECBF5'],
  ['rgba(34,197,94,0.15)', '#9BE3B4'],
];

// trustTier → quiet label + colour. Rendered only when set (sparse until the
// Trust Engine ships); 'new'/unknown show nothing rather than a grey chip.
const trustMeta = (tier?: string): { label: string; color: string } | null => {
  switch ((tier || '').toLowerCase()) {
    case 'verified': return { label: 'Verified', color: HC.gold };
    case 'trusted': return { label: 'Trusted', color: HC.green };
    case 'rising': return { label: 'Rising', color: HC.blue };
    default: return null;
  }
};

export default function CreativeLeadDiscover() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const currentUserId = useAuthStore((s) => s.user?._id);
  const [tab, setTab] = useState<Tab>(CLIENT_BRIEFS_ENABLED ? 'briefs' : 'talent');
  const onTalent = !CLIENT_BRIEFS_ENABLED || tab === 'talent';

  // Client briefs — dormant; never fires while the flag is off.
  const briefsQ = useQuery({
    queryKey: ['creativeLead', 'briefs'],
    queryFn: () => requirementService.feed({ pageSize: 8 }),
    staleTime: 60_000,
    enabled: CLIENT_BRIEFS_ENABLED && tab === 'briefs',
  });
  const briefs = useMemo(() => (briefsQ.data?.requirements ?? []).slice(0, MAX), [briefsQ.data]);

  // Talent — live. GET /users/directory, scoped to artists (a CL hires down).
  const talentQ = useQuery({
    queryKey: ['creativeLead', 'discoverTalent'],
    queryFn: () => directoryService.list({ role: 'artist', pageSize: 10 }),
    staleTime: 60_000,
  });
  const talent = useMemo(
    () => (talentQ.data?.people ?? [])
      .filter((p) => String(p._id) !== String(currentUserId))
      .slice(0, MAX),
    [talentQ.data, currentUserId],
  );

  // Connection state — shared cache with the Talent screen (same query keys), so
  // a Connect here reflects there and vice-versa.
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

  // Inline connect — optimistic → Pending, rolls back on failure. There's no
  // sheet on the rail, so the error is swallowed (the rollback returns the pill
  // to Connect); the full flow with messaging lives on the Talent screen.
  const connect = (id: string) => {
    if (connectedSet.has(id) || pendingSet.has(id)) return;
    queryClient.setQueryData<any[]>(['connections', 'sentPending'], (prev = []) => [
      ...prev,
      { _id: `opt-${id}`, recipientId: { _id: id }, status: 'pending' },
    ]);
    connectionService
      .sendConnectionRequest(id)
      .then(() => queryClient.invalidateQueries({ queryKey: ['connections'] }))
      .catch(() => {
        queryClient.setQueryData<any[]>(['connections', 'sentPending'], (prev = []) =>
          prev.filter((r) => (r?.recipientId?._id ?? r?.recipientId) !== id),
        );
      });
  };

  return (
    <View style={styles.root}>
      <View style={styles.head}>
        <SectionTitle hint="swipe →">Discover</SectionTitle>
        {CLIENT_BRIEFS_ENABLED ? (
          <SegTabs
            value={tab}
            onChange={setTab}
            options={[
              { key: 'briefs', label: 'Client briefs' },
              { key: 'talent', label: 'Talent' },
            ]}
          />
        ) : null}
      </View>

      {onTalent ? (
        talentQ.isLoading ? (
          <View style={styles.railPad}>
            <View style={[styles.card, { width: CARD_W, minHeight: TALENT_CARD_H, opacity: 0.4 }]} />
          </View>
        ) : talent.length === 0 ? (
          <View style={styles.head}>
            <Pressable onPress={() => router.push('/(app)/talent' as any)} style={styles.emptyCard}>
              <Text style={styles.emptyTxt}>No talent to show yet.</Text>
              <View style={styles.viewRow}>
                <Text style={styles.emptyCta}>BROWSE TALENT</Text>
                <ArrowRight size={11} color={HC.orange} />
              </View>
            </Pressable>
          </View>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.railPad}
            snapToInterval={CARD_W + GAP}
            decelerationRate="fast"
            snapToAlignment="start"
          >
            {talent.map((p, i) => {
              const st = connStateFor(p._id);
              const tint = AVT_TINTS[i % AVT_TINTS.length];
              const trust = trustMeta(p.trustTier);
              return (
                <Pressable
                  key={p._id}
                  onPress={() => router.push(`/(app)/profile/${p._id}` as any)}
                  style={[styles.card, { width: CARD_W, minHeight: TALENT_CARD_H }]}
                >
                  <View style={styles.cardTop}>
                    {p.profileImageUrl ? (
                      <Image source={{ uri: p.profileImageUrl }} style={styles.avt} />
                    ) : (
                      <View style={[styles.avt, styles.avtFallback, { backgroundColor: tint[0] }]}>
                        <Text style={[styles.avtTxt, { color: tint[1] }]}>{initials(p.displayName)}</Text>
                      </View>
                    )}
                    {p.artType ? (
                      <View style={styles.craftChip}>
                        <Text style={styles.craftTxt} numberOfLines={1}>{p.artType.toUpperCase()}</Text>
                      </View>
                    ) : null}
                  </View>

                  <Text style={styles.cardTitle} numberOfLines={1}>{p.displayName}</Text>
                  {p.city ? <Text style={styles.cardMeta} numberOfLines={1}>{p.city.toUpperCase()}</Text> : null}
                  {p.headline ? <Text style={styles.headline} numberOfLines={1}>{p.headline}</Text> : null}

                  <View style={styles.cardFoot}>
                    {trust ? (
                      <View style={styles.trustRow}>
                        <View style={[styles.trustDot, { backgroundColor: trust.color }]} />
                        <Text style={[styles.trustTxt, { color: trust.color }]}>{trust.label}</Text>
                      </View>
                    ) : (
                      <View />
                    )}

                    {st === 'connected' ? (
                      <View style={styles.viewRow}>
                        <Check size={11} color={HC.green} />
                        <Text style={[styles.ctaTxt, { color: HC.t3 }]}>CONNECTED</Text>
                      </View>
                    ) : st === 'pending' ? (
                      <Text style={[styles.ctaTxt, { color: HC.t3 }]}>PENDING</Text>
                    ) : (
                      <Pressable onPress={() => connect(p._id)} hitSlop={10} style={styles.viewRow}>
                        <Text style={styles.ctaTxt}>CONNECT</Text>
                        <ArrowRight size={11} color={HC.orange} />
                      </Pressable>
                    )}
                  </View>
                </Pressable>
              );
            })}

            <Pressable onPress={() => router.push('/(app)/talent' as any)} style={styles.seeTile}>
              <View style={styles.seeIcon}>
                <ArrowRight size={15} color={HC.orange} />
              </View>
              <Text style={styles.seeTxt}>SEE ALL{'\n'}TALENT</Text>
            </Pressable>
          </ScrollView>
        )
      ) : briefsQ.isLoading ? (
        <View style={styles.railPad}>
          <View style={[styles.card, { width: CARD_W, opacity: 0.4 }]} />
        </View>
      ) : briefs.length === 0 ? (
        <View style={styles.head}>
          <Pressable onPress={() => router.push('/requirements' as any)} style={styles.emptyCard}>
            <Text style={styles.emptyTxt}>No open client briefs right now.</Text>
            <View style={styles.viewRow}>
              <Text style={styles.emptyCta}>BROWSE BRIEFS</Text>
              <ArrowRight size={11} color={HC.orange} />
            </View>
          </Pressable>
        </View>
      ) : (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.railPad}
          snapToInterval={CARD_W + GAP}
          decelerationRate="fast"
          snapToAlignment="start"
        >
          {briefs.map((r: any) => (
            <Pressable
              key={r._id}
              onPress={() => router.push(`/(app)/requirements/${r._id}` as any)}
              style={[styles.card, { width: CARD_W }]}
            >
              <View style={styles.cardTop}>
                <View style={styles.kindChip}>
                  <Text style={styles.kindTxt}>BRIEF</Text>
                </View>
                {r?.eventDate ? <Text style={styles.cardDate}>{fmtShortDate(r.eventDate)}</Text> : null}
              </View>
              <Text style={styles.cardTitle} numberOfLines={2}>{briefTitle(r)}</Text>
              <Text style={styles.cardMeta} numberOfLines={1}>{briefMeta(r)}</Text>
              <View style={styles.cardFoot}>
                <Text style={styles.pay}>{briefBudget(r)}</Text>
                <View style={styles.viewRow}>
                  <Text style={styles.ctaTxt}>PITCH</Text>
                  <ArrowRight size={11} color={HC.orange} />
                </View>
              </View>
            </Pressable>
          ))}

          <Pressable onPress={() => router.push('/requirements' as any)} style={styles.seeTile}>
            <View style={styles.seeIcon}>
              <ArrowRight size={15} color={HC.orange} />
            </View>
            <Text style={styles.seeTxt}>SEE ALL{'\n'}BRIEFS</Text>
          </Pressable>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { marginTop: 8 },
  head: { paddingHorizontal: GUTTER },
  railPad: { paddingHorizontal: GUTTER, paddingVertical: 2, gap: GAP },

  card: {
    backgroundColor: HC.card,
    borderWidth: 1,
    borderColor: HC.hair,
    borderRadius: 16,
    padding: 15,
    minHeight: 156,
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 },

  // Talent — avatar (initials disc fallback) + neutral craft chip.
  avt: { width: 40, height: 40, borderRadius: 20, backgroundColor: HC.well },
  avtFallback: { alignItems: 'center', justifyContent: 'center' },
  avtTxt: { fontFamily: 'Outfit-Bold', fontSize: 14 },
  // Neutral craft chip — blue means 'brief' and purple means 'event' in this rail.
  craftChip: { borderWidth: 1, borderColor: HC.hair, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3, maxWidth: 160 },
  craftTxt: { fontFamily: HF.mono, fontSize: 8, letterSpacing: 1.4, color: HC.t2 },

  // Briefs (dormant) — blue kind chip + event date.
  kindChip: { borderWidth: 1, borderColor: 'rgba(59,130,246,0.30)', borderRadius: 6, paddingHorizontal: 7, paddingVertical: 3 },
  kindTxt: { fontFamily: HF.mono, fontSize: 8, letterSpacing: 1.4, color: HC.blue },
  cardDate: { fontFamily: HF.mono, fontSize: 9, letterSpacing: 0.5, color: HC.t3 },

  cardTitle: { fontFamily: HF.serif, fontSize: 19, lineHeight: 21, letterSpacing: -0.3, color: HC.cream },
  cardMeta: { fontFamily: HF.mono, fontSize: 9, letterSpacing: 0.5, color: HC.t2, marginTop: 7 },
  headline: { fontFamily: HF.body, fontSize: 11.5, lineHeight: 15, color: HC.t3, marginTop: 8 },

  cardFoot: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 'auto', paddingTop: 14 },
  pay: { fontFamily: HF.serif, fontSize: 17, color: HC.cream },

  trustRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  trustDot: { width: 6, height: 6, borderRadius: 3 },
  trustTxt: { fontFamily: HF.mono, fontSize: 8.5, letterSpacing: 1 },

  viewRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  ctaTxt: { fontFamily: HF.mono, fontSize: 9, letterSpacing: 1, color: HC.orange },

  seeTile: {
    width: 118,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: HC.hair,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  seeIcon: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, borderColor: HC.hair, alignItems: 'center', justifyContent: 'center' },
  seeTxt: { fontFamily: HF.mono, fontSize: 9, letterSpacing: 1.3, color: HC.t1, textAlign: 'center', lineHeight: 14 },

  emptyCard: { backgroundColor: HC.card, borderWidth: 1, borderColor: HC.hair, borderRadius: 16, padding: 20, alignItems: 'center', gap: 10 },
  emptyTxt: { fontFamily: HF.body, fontSize: 13, color: HC.t2 },
  emptyCta: { fontFamily: HF.mono, fontSize: 10, letterSpacing: 1.3, color: HC.orange },
});
