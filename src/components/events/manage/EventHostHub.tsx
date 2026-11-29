/**
 * EventHostHub — the A·Minimal host console for a hosted event, the events sibling
 * of the gig hub's HirerGigHub. Replaces the warm "Living Poster" overview.
 *
 * The spine is the attendee lifecycle — Requests (gated only) · Going · Waitlist ·
 * Checked-in — not a poster: the listing is demoted to a compact header + a
 * "preview how viewers see it" link, and the next action stays on screen. Owner POV,
 * role-agnostic. Mockup: DOCS/04-design/mockups/manage-event-aminimal.html (frames
 * 1–10, 12). Composition + decisions: DOCS/03-features/events/
 * MANAGE_EVENT_BACKEND_READINESS.md.
 *
 * Reuses every existing piece — roster, approve/decline (RequestCard), check-in
 * scanner (route), walk-up (WalkupAddSheet), announce (AnnouncementComposer),
 * cancel (OrganizerCancellationModal), preview (EventPreviewModal), DM
 * (ContactActionSheet), payout status (usePayoutAccount) — behind one selector,
 * useEventHubData. Pay-as-fact: no fee math, no fabricated metrics; the host sees
 * only their own net ("Earned").
 *
 * Both per-attendee row actions are backed (netsaa-backend #35):
 *   • Manual check-in by registrationId — flips reg → attended + ticket(s) → checked_in.
 *   • Cancel + refund (per attendee) — cancels, voids ticket(s), frees the seat and
 *     initiates a refund for paid regs. The per-reg payment/ticket read stays B3.
 */
import React, { useState, useCallback } from 'react';
import {
  View, Text, ScrollView, TouchableOpacity, Pressable, ActivityIndicator,
  Alert, Modal, StyleSheet, useWindowDimensions,
} from 'react-native';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Image as ExpoImage } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Megaphone, QrCode, Plus, ChevronRight,
  Calendar, MapPin, Ticket, Clock, Share2, Pencil, Users, Lock, Check, X, MessageSquare,
} from 'lucide-react-native';

import { useEventHubData, type EventHubStage } from '@/hooks/useEventHubData';
import { usePublishEvent, useUpdateEvent, useDeleteEvent } from '@/hooks/useEvents';
import { useEventAttendeeActions } from '@/hooks/useEventAttendeeActions';
import type { EventDoc, EventRosterRow } from '@/services/eventService';
import { dateRange, timeLine, lowestPrice } from '@/lib/eventDetailV3';
import { formatRupees } from '@/lib/eventPricing';
import { shareEvent } from '@/lib/eventShare';

import AttendeeRow from './AttendeeRow';
import EventPosterHero from './EventPosterHero';
import AttendeeDetailSheet from './AttendeeDetailSheet';
import EventActionsSheet from './EventActionsSheet';
import RequestCard from './RequestCard';
import AnnouncementComposer from './AnnouncementComposer';
import OrganizerCancellationModal, { type OrganizerCancelResult } from './OrganizerCancellationModal';
import WalkupAddSheet from './WalkupAddSheet';
import EventPreviewModal from '@/components/events/detail/EventPreviewModal';
import DiscussionTab from '@/components/common/DiscussionTab';
import { ContactActionSheet } from '@/features/team/ContactActionSheet';
import { C, F } from './hubTokens';
import { pendingSummary } from './requestFormat';
import { EVENT_WAITLIST_ENABLED, EVENT_EDIT_IN_PREVIEW } from '@/lib/constants';

const HORIZ = 18;
const DAY = 86_400_000;
const PREVIEW_LIMIT = 8; // the hub shows a capped preview; "See all" opens the full paginated list

/** A registration that landed in the last 24h gets a new-dot. */
function isRecent(iso?: string): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  return Number.isFinite(t) && Date.now() - t < DAY;
}

export default function EventHostHub({ eventId }: { eventId: string }) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const showMobileHeader = width < 768;

  const data = useEventHubData(eventId);

  // Stage selection — follows the phase-aware default until the host taps a tab.
  const [stage, setStage] = useState<EventHubStage | null>(null);
  const activeStage: EventHubStage = stage ?? data.defaultStage;

  // Top-level tab: 'registrations' (the attendee spine + list) vs 'discussion'
  // (the event thread). Mirrors HirerGigHub's Applicants/Discussion switcher.
  const [topTab, setTopTab] = useState<'registrations' | 'discussion'>('registrations');
  // Live Discussion count for the tab chip — fed by DiscussionTab (fetch + socket),
  // so the chip doesn't go stale when the host posts. Falls back to event.discussionCount.
  const [discussionLive, setDiscussionLive] = useState<number | null>(null);
  const onDiscussionMessages = useCallback((msgs: { isDeleted?: boolean }[], loading: boolean) => {
    if (!loading) setDiscussionLive(msgs.filter((m) => !m?.isDeleted).length);
  }, []);

  // Sheets / modals
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [walkupOpen, setWalkupOpen] = useState(false);

  // Attendee row actions — the shared controller (also used by the See-all screen):
  // the per-row busy lock, feedback banner, open detail row + contact target, and the
  // check-in / no-show / cancel+refund / promote / approve / decline / message mutations.
  const {
    feedback, clearFeedback, busyId,
    detailRow, openDetail, closeDetail,
    contactTarget, messageRow, closeContact,
    checkInRow, cancelRefundRow, markNoShow, promoteRow, approveRequest, declineRequest, promoting,
  } = useEventAttendeeActions(eventId, data.event);

  const publish = usePublishEvent(eventId);
  const del = useDeleteEvent();
  const updateEvent = useUpdateEvent(eventId);

  if (data.isLoading) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator color={C.orange} />
      </View>
    );
  }
  if (data.error || !data.event) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Text style={{ fontFamily: F.body, color: C.t2 }}>Couldn't load this event.</Text>
      </View>
    );
  }

  const event = data.event;
  const {
    counts, seatsTotal, seatsTaken, seatsOpen, isPaid, priceRupees, earnedNet,
    payoutStatus, payout, dayOf, statusPill, gated, sticky, isDraft, isEmpty,
    canCancel, walkupsAllowed, goingRows, checkedInRows, waitlistRows, requestRows, approvedRows,
  } = data;

  const confirmedCount = counts.going + counts.checkedIn;
  const checkedInSeats = checkedInRows.reduce((n, r) => n + (r.seats ?? 1), 0);
  const door = event.registration?.door;

  // ---- hero meta + price (pay-as-fact): "Mar 14 — 20 · Venue"  ·  "₹4,500 tkt" ----
  const price = lowestPrice(event);
  const heroPriceMain = door === 'apply'
    ? 'Apply'
    : !isPaid || price.amount === 0
      ? 'Free'
      : formatRupees(price.amount);
  const heroPriceUnit = isPaid && door !== 'apply' && price.amount > 0 ? 'tkt' : '';
  const venueLine = [event.location?.venueName, event.location?.city].filter(Boolean).join(', ');
  const heroVenue = event.location?.kind === 'online'
    ? (event.location?.onlinePlatform ?? 'Online')
    : (event.location?.venueName ?? event.location?.city ?? '');
  const heroMeta = [dateRange(event.startsAt, event.endsAt), heroVenue].filter(Boolean).join('  ·  ');
  const heroPct = seatsTotal > 0 ? Math.round((seatsTaken / seatsTotal) * 100) : 0;
  const showBackstage = !isEmpty || dayOf;

  const back = () => (router.canGoBack() ? router.back() : router.replace('/' as any));
  const goPayouts = () => router.push('/settings/payouts' as any);
  const goSettings = () => router.push(`/events/${eventId}/manage/settings` as any);
  // Edit event → new in-place "Edit in Preview" surface when the flag is on; the
  // composer wizard (/events/:id/edit) stays the fallback.
  const goEdit = () =>
    router.push(
      (EVENT_EDIT_IN_PREVIEW ? `/events/${eventId}/edit-preview` : `/events/${eventId}/edit`) as any,
    );
  const goScanner = () => router.push(`/events/${eventId}/manage/check-in` as any);
  const openSeeAll = (stage: string) => router.push(`/events/${eventId}/manage/attendees?stage=${stage}` as any);

  const onShare = async () => {
    try { await shareEvent(event); } catch { /* dismissed */ }
  };

  // ---- row actions (thin wrappers over the shared controller) ----
  // The hub passes the attendee's name so the controller's copy reads the same; the
  // RequestCard onApprove/onDecline signatures stay (registrationId[, reason]).
  const onPromote = promoteRow;
  const onApprove = (registrationId: string) =>
    approveRequest(registrationId, requestRows.find((r) => r._id === registrationId)?.name);
  const onDecline = (registrationId: string, reason?: string) =>
    declineRequest(registrationId, reason, requestRows.find((r) => r._id === registrationId)?.name);

  const onPublish = () => {
    publish.mutate(undefined, {
      onError: () => Alert.alert('Could not publish', 'Something went wrong publishing your event. Please try again.'),
    });
  };
  const onToggleAcceptingRsvps = (nextAccepting: boolean) => {
    // Accepting RSVPs ⇒ registration NOT closed.
    updateEvent.mutate({ registrationClosed: !nextAccepting } as any);
  };

  const handleCancelled = (_r: OrganizerCancelResult) => {
    setCancelOpen(false);
    Alert.alert('Event cancelled', 'Attendees will be notified and refunds are being processed.');
  };

  // ------------------------------------------------------------------ hero
  // Living-poster hero (cover band + overlaid glass nav + serif title/tagline/
  // meta/price + capacity fill) — mockup frame 01. The gear opens the Event
  // actions sheet (mockup frame 12), so no access is lost vs. the old ⋯.
  const Hero = (
    <EventPosterHero
      event={event}
      statusPill={statusPill}
      status={event.status}
      dayOf={dayOf}
      daysLeft={data.daysLeft}
      isPaid={isPaid}
      priceMain={heroPriceMain}
      priceUnit={heroPriceUnit}
      heroMeta={heroMeta}
      pct={heroPct}
      draft={isDraft}
      showBack={showMobileHeader}
      onBack={back}
      onPreview={() => setPreviewOpen(true)}
      onShare={onShare}
      onActions={() => setActionsOpen(true)}
    />
  );

  const Grab = (
    <View style={{ width: 36, height: 4, borderRadius: 99, backgroundColor: C.t3, alignSelf: 'center', marginTop: 10, marginBottom: 2 }} />
  );

  // ------------------------------------------------------------------ draft
  if (isDraft) {
    return (
      <View style={{ flex: 1, backgroundColor: C.bg }}>
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          {Hero}
          {Grab}
          <View style={{ alignItems: 'center', paddingHorizontal: 34, paddingTop: 44, paddingBottom: 8 }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
              <Pencil size={28} color={C.t2} strokeWidth={1.6} />
            </View>
            <Text style={{ fontFamily: F.serif, fontSize: 21, color: C.cream, textAlign: 'center' }}>Still a draft</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13.5, color: C.t3, marginTop: 9, lineHeight: 21, textAlign: 'center' }}>
              No one can see or register yet. Publish to open the room — the managing tools appear once it’s live.
            </Text>
            <TouchableOpacity
              onPress={onPublish}
              disabled={publish.isPending}
              accessibilityRole="button"
              accessibilityLabel="Publish event"
              style={{ width: '100%', maxWidth: 260, height: 50, borderRadius: 14, backgroundColor: C.orange, alignItems: 'center', justifyContent: 'center', marginTop: 22, opacity: publish.isPending ? 0.6 : 1 }}
            >
              <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{publish.isPending ? 'Publishing…' : 'Publish event'}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={goEdit}
              accessibilityRole="button"
              accessibilityLabel="Edit event details"
              style={{ width: '100%', maxWidth: 260, height: 50, borderRadius: 14, borderWidth: 1, borderColor: C.hairline, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}
            >
              <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.t2 }}>Edit details</Text>
            </TouchableOpacity>
          </View>

          <SectionLabel>Before you publish</SectionLabel>
          <View style={{ paddingHorizontal: HORIZ }}>
            <ChecklistRow done label="Cover, story & agenda" />
            <ChecklistRow done label="Date, venue & capacity" />
            {isPaid && payoutStatus !== 'verified' ? (
              <TouchableOpacity onPress={goPayouts} accessibilityRole="button" accessibilityLabel="Set up payouts">
                <ChecklistRow gold label={`Set up payouts to collect ${priceRupees > 0 ? formatRupees(priceRupees) : ''} tickets`} />
              </TouchableOpacity>
            ) : isPaid ? (
              <ChecklistRow done label="Payouts ready" />
            ) : null}
          </View>
        </ScrollView>

        <EventPreviewModal event={event} visible={previewOpen} onClose={() => setPreviewOpen(false)} />

        {/* ⋯ menu on a draft: the only action is Delete (nothing live to manage yet). */}
        <EventActionsSheet
          visible={actionsOpen}
          eventTitle={event.title}
          statusLabel={statusPill.label.toLowerCase()}
          isDraft
          onClose={() => setActionsOpen(false)}
          onDelete={() => { setActionsOpen(false); setDeleteOpen(true); }}
        />

        {/* Delete-draft confirm (a sheet, not Alert — Alert is a no-op on web). */}
        <Modal visible={deleteOpen} transparent animationType="slide" onRequestClose={() => setDeleteOpen(false)}>
          <Pressable onPress={() => setDeleteOpen(false)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.58)', justifyContent: 'flex-end' }}>
            <Pressable onPress={(e) => e.stopPropagation()} style={{ backgroundColor: C.sheet, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderTopWidth: 1, borderTopColor: C.hairline, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 28 }}>
              <View style={{ width: 36, height: 4, borderRadius: 99, backgroundColor: C.t3, alignSelf: 'center', marginBottom: 16 }} />
              <Text style={{ fontFamily: F.serif, fontSize: 21, color: C.cream }}>Delete this draft?</Text>
              <Text style={{ fontFamily: F.body, fontSize: 13.5, color: C.t2, marginTop: 8, lineHeight: 20 }}>
                This permanently removes "{event.title}". It can't be undone.
              </Text>
              {del.isError ? (
                <Text style={{ fontFamily: F.body, fontSize: 12.5, color: C.coral, marginTop: 10 }}>Couldn't delete. Please try again.</Text>
              ) : null}
              <TouchableOpacity
                onPress={() => del.mutate(eventId, { onSuccess: () => { setDeleteOpen(false); back(); } })}
                disabled={del.isPending}
                accessibilityRole="button"
                accessibilityLabel="Delete event"
                style={{ height: 50, borderRadius: 14, backgroundColor: C.coral, alignItems: 'center', justifyContent: 'center', marginTop: 20, opacity: del.isPending ? 0.6 : 1 }}
              >
                <Text style={{ fontFamily: F.bold, fontSize: 15, color: C.ink }}>{del.isPending ? 'Deleting…' : 'Delete event'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => setDeleteOpen(false)}
                accessibilityRole="button"
                accessibilityLabel="Keep draft"
                style={{ height: 50, borderRadius: 14, borderWidth: 1, borderColor: C.hairline, alignItems: 'center', justifyContent: 'center', marginTop: 10 }}
              >
                <Text style={{ fontFamily: F.semibold, fontSize: 15, color: C.t2 }}>Keep</Text>
              </TouchableOpacity>
            </Pressable>
          </Pressable>
        </Modal>
      </View>
    );
  }

  // ------------------------------------------------------------- spine data
  const spineStages: { key: EventHubStage; label: string; n: string; ph2?: boolean }[] = [
    ...(gated ? [{ key: 'requests' as const, label: 'Requests', n: String(counts.requests), ph2: true }] : []),
    { key: 'going', label: 'Confirmed', n: String(counts.going) },
    ...(EVENT_WAITLIST_ENABLED ? [{ key: 'waitlist' as const, label: 'Waitlist', n: String(counts.waitlist) }] : []),
    { key: 'checkedIn', label: 'Checked-in', n: counts.checkedIn > 0 ? String(counts.checkedIn) : '—' },
  ];

  // capacity bar — seats filled, or check-in progress on the checked-in stage
  const barTotalCells = Math.min(seatsTotal || 0, 36);
  const barLitSource = activeStage === 'checkedIn' ? checkedInSeats : seatsTaken;
  const barLit = seatsTotal > 0 ? Math.round((barLitSource / seatsTotal) * barTotalCells) : 0;

  const barnote = (() => {
    if (activeStage === 'requests') {
      return `${counts.requests} awaiting your approval${approvedRows.length ? ` · ${approvedRows.length} approved` : ''}`;
    }
    if (activeStage === 'waitlist') {
      const open = seatsOpen > 0 ? `${seatsOpen} seat${seatsOpen === 1 ? '' : 's'} open` : 'Full house';
      const waiting = `${counts.waitlist} waiting`;
      const tail = seatsOpen > 0 && counts.waitlist > 0 ? ' · promote the top of the queue' : '';
      return `${open} · ${waiting}${tail}`;
    }
    if (activeStage === 'checkedIn') {
      return `${counts.checkedIn} of ${confirmedCount || counts.checkedIn} checked in`;
    }
    if (isEmpty) return `0 of ${seatsTotal} seats · the room is open`;
    return `${seatsTaken} of ${seatsTotal} seats${seatsOpen > 0 ? ` · ${seatsOpen} to a full house` : ' · full house'}`;
  })();

  const lsecLabel = (() => {
    if (activeStage === 'requests') return `Requests · ${counts.requests}`;
    if (activeStage === 'waitlist') return `Waitlist · ${counts.waitlist}`;
    if (activeStage === 'checkedIn') return `Checked in · ${counts.checkedIn} of ${confirmedCount || counts.checkedIn}`;
    return `Confirmed · ${counts.going}`;
  })();

  const stickyHeight = sticky.kind === 'none' || topTab !== 'registrations' ? 0 : 92;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ paddingBottom: stickyHeight + insets.bottom + 24 }}>
        {Hero}
        {Grab}

        {/* room · payout · mirror — always shown, both empty and filled (mockup frames 01 + 09) */}
        {isEmpty ? (
          <Text style={{ fontFamily: F.monoBold, fontSize: 9.5, letterSpacing: 1.9, textTransform: 'uppercase', color: C.t3, textAlign: 'center', paddingTop: 20, paddingBottom: 2 }}>The room · open</Text>
        ) : null}
        <RoomCard seatsTaken={seatsTaken} seatsTotal={seatsTotal} seatsOpen={seatsOpen} isPaid={isPaid} earnedNet={earnedNet} />
        <PayoutLine status={payoutStatus} payout={payout} onSetup={goPayouts} />
        <MirrorCard event={event} onEdit={goEdit} onPreview={() => setPreviewOpen(true)} />

        {/* Backstage — announcement + door controls (hidden on a pre-day empty room, per mockup frame 09) */}
        {showBackstage ? (
          <>
            <SectionLabel>Backstage</SectionLabel>
            <ToolRow
              iconBg="rgba(139,92,246,0.16)"
              icon={<Megaphone size={16} color={C.purple} strokeWidth={1.9} />}
              title="Send announcement"
              sub="push · email · SMS"
              onPress={() => setAnnounceOpen(true)}
              first
            />
            <DoorCtas
              live={dayOf}
              walkupEnabled={walkupsAllowed && seatsOpen > 0}
              onScanner={goScanner}
              onWalkup={() => setWalkupOpen(true)}
            />
          </>
        ) : null}

        {/* The room & the house — Registrations | Discussion (mockup .tabwrap) */}
        <TabSwitcher
          tab={topTab}
          onSelect={setTopTab}
          registrations={confirmedCount}
          discussion={discussionLive ?? event.discussionCount ?? 0}
        />

        {/* Registrations pane — kept mounted (display-toggled) so the stage's
            local state survives a tab switch, matching HirerGigHub. */}
        <View style={{ display: topTab === 'registrations' ? 'flex' : 'none' }}>
        {/* spine */}
        <View style={{ flexDirection: 'row', gap: 7, paddingHorizontal: HORIZ, paddingTop: 14 }}>
          {spineStages.map((s) => {
            const on = s.key === activeStage;
            return (
              <TouchableOpacity
                key={s.key}
                onPress={() => setStage(s.key)}
                accessibilityRole="tab"
                accessibilityLabel={`${s.label} stage`}
                accessibilityState={{ selected: on }}
                activeOpacity={0.8}
                style={{
                  flex: 1, paddingVertical: 9, paddingHorizontal: 6, borderRadius: 12, alignItems: 'center',
                  backgroundColor: on ? C.orangeSoft : C.card,
                  borderWidth: 1,
                  borderColor: on ? C.orangeLine : C.hairSoft,
                  borderStyle: s.ph2 ? 'dashed' : 'solid',
                }}
              >
                <Text style={{ fontFamily: F.bold, fontSize: 17, color: C.cream }}>{s.n}</Text>
                <Text style={{ fontFamily: F.monoBold, fontSize: 7.5, letterSpacing: 0.7, textTransform: 'uppercase', marginTop: 4, color: on ? (s.ph2 ? C.purple : C.orangeTint) : C.t3 }}>
                  {s.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* capacity bar + barnote */}
        {activeStage !== 'requests' && barTotalCells > 0 ? (
          <View style={{ flexDirection: 'row', gap: 3, height: 5, marginTop: 12, paddingHorizontal: HORIZ }}>
            {Array.from({ length: barTotalCells }).map((_, i) => (
              <View key={i} style={{ flex: 1, borderRadius: 3, backgroundColor: i < barLit ? C.orange : C.slotOff }} />
            ))}
          </View>
        ) : null}
        <Text style={{ fontFamily: F.monoBold, fontSize: 8, letterSpacing: 1, textTransform: 'uppercase', color: activeStage === 'requests' ? C.purple : C.t3, marginTop: 8, paddingHorizontal: HORIZ }}>
          {barnote}
        </Text>

        {/* feedback banner (requests / promote / no-show) */}
        {feedback ? (
          <Pressable
            onPress={clearFeedback}
            style={{
              flexDirection: 'row', alignItems: 'center', gap: 10, marginHorizontal: HORIZ, marginTop: 14,
              borderRadius: 11, borderWidth: 1, padding: 12,
              backgroundColor: feedback.kind === 'error' ? C.coralSoft : C.mintSoft,
              borderColor: feedback.kind === 'error' ? C.coralLine : C.mintLine,
            }}
            accessibilityRole="button"
            accessibilityLabel={`${feedback.text}. Dismiss.`}
          >
            <Text style={{ flex: 1, fontFamily: F.medium, fontSize: 12.5, lineHeight: 18, color: feedback.kind === 'error' ? C.coral : C.mint }}>
              {feedback.text}
            </Text>
            <X size={15} color={feedback.kind === 'error' ? C.coral : C.mint} />
          </Pressable>
        ) : null}

        {/* empty room */}
        {isEmpty ? (
          <View style={{ alignItems: 'center', paddingHorizontal: 34, paddingTop: 48, paddingBottom: 24 }}>
            <View style={{ width: 72, height: 72, borderRadius: 36, borderWidth: 1, borderColor: C.hairline, backgroundColor: C.card, alignItems: 'center', justifyContent: 'center', marginBottom: 22 }}>
              <Users size={28} color={C.t2} strokeWidth={1.6} />
            </View>
            <Text style={{ fontFamily: F.serif, fontSize: 21, color: C.cream, textAlign: 'center' }}>No one’s registered yet</Text>
            <Text style={{ fontFamily: F.body, fontSize: 13.5, color: C.t3, marginTop: 9, lineHeight: 21, textAlign: 'center' }}>
              Share your event to fill the first seats. Registrations show up here as they come in.
            </Text>
            <TouchableOpacity
              onPress={onShare}
              accessibilityRole="button"
              accessibilityLabel="Share your event"
              style={{ width: '100%', maxWidth: 240, height: 50, borderRadius: 14, backgroundColor: C.cream, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, marginTop: 22 }}
            >
              <Share2 size={15} color={C.ink} strokeWidth={1.9} />
              <Text style={{ fontFamily: F.bold, fontSize: 14, color: C.ink }}>Share your event</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            {/* list header */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: HORIZ, paddingTop: 16, paddingBottom: 2 }}>
              <Text style={{ fontFamily: F.monoBold, fontSize: 9.5, letterSpacing: 1.5, textTransform: 'uppercase', color: C.t2 }}>{lsecLabel}</Text>
              <Text style={{ fontFamily: F.monoBold, fontSize: 9, letterSpacing: 0.6, color: C.t3 }}>
                {activeStage === 'waitlist' ? 'POSITION' : 'RECENT'}
              </Text>
            </View>

            {/* body per stage */}
            <View style={{ paddingTop: 4 }}>
              {activeStage === 'requests' ? (
                <RequestsBody
                  eventId={eventId}
                  requestRows={requestRows}
                  approvedRows={approvedRows}
                  spots={event.spots}
                  busyId={busyId}
                  onApprove={onApprove}
                  onDecline={onDecline}
                />
              ) : activeStage === 'waitlist' ? (
                <WaitlistBody
                  rows={waitlistRows}
                  canPromoteTop={seatsOpen > 0}
                  promoting={promoting}
                  busyId={busyId}
                  autoPromote={!!event.waitlistAutoPromote}
                  onPromote={onPromote}
                  onSeeAll={() => openSeeAll('waitlist')}
                />
              ) : activeStage === 'checkedIn' ? (
                <CheckedInBody
                  attended={checkedInRows}
                  pending={goingRows}
                  onCheckIn={checkInRow}
                  onOpen={openDetail}
                  onSeeAll={() => openSeeAll('checkedin')}
                />
              ) : (
                <GoingBody rows={goingRows} onOpen={openDetail} onSeeAll={() => openSeeAll('confirmed')} />
              )}
            </View>

            {/* Essentials */}
            <SectionLabel>Essentials</SectionLabel>
            <View style={{ paddingHorizontal: HORIZ }}>
              <EssRow icon={<Calendar size={18} color={C.t2} strokeWidth={1.8} />} k="When" v={`${dateRange(event.startsAt, event.endsAt)}${timeLine(event) ? ` · ${timeLine(event)}` : ''}${data.daysLeft > 0 ? `  ·  ${data.daysLeft} day${data.daysLeft === 1 ? '' : 's'} to go` : ''}`} />
              {venueLine ? <EssRow icon={<MapPin size={18} color={C.t2} strokeWidth={1.8} />} k="Where" v={venueLine} /> : null}
              <EssRow icon={<Ticket size={18} color={C.t2} strokeWidth={1.8} />} k="Capacity · Price" v={`${seatsTotal} seats · ${isPaid && priceRupees > 0 ? `${formatRupees(priceRupees)} / ticket` : 'Free'}`} />
              {event.registrationDeadline ? (
                <EssRow icon={<Clock size={18} color={C.t2} strokeWidth={1.8} />} k="Registration deadline" v={formatDeadline(event.registrationDeadline)} last />
              ) : null}
            </View>
            <TouchableOpacity onPress={goSettings} accessibilityRole="button" accessibilityLabel="Edit in settings" hitSlop={6} style={{ alignItems: 'flex-end', paddingHorizontal: HORIZ, paddingTop: 12 }}>
              <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.orange }}>Edit in settings →</Text>
            </TouchableOpacity>
          </>
        )}
        </View>

        {/* Discussion pane — a single event thread. The host has no EventRegistration,
            so we render DiscussionTab directly (the routes are protect-only), not the
            registration-gated DiscussionTabs wrapper. Two channels (public + attendees)
            = backend follow-up. Kept mounted (display-toggled) so its socket + the live
            count survive a tab switch. */}
        <View style={{ display: topTab === 'discussion' ? 'flex' : 'none', paddingHorizontal: HORIZ, paddingTop: 10 }}>
          <DiscussionTab
            id={event._id}
            type="event"
            inline
            variant="glass"
            ownerId={typeof event.organizerId === 'object' ? event.organizerId?._id : event.organizerId}
            onMessagesChange={onDiscussionMessages}
          />
        </View>

        {/* quiet cancel foot */}
        {canCancel ? (
          <TouchableOpacity
            onPress={() => setCancelOpen(true)}
            accessibilityRole="button"
            accessibilityLabel="Cancel event"
            hitSlop={8}
            style={{ alignItems: 'center', marginHorizontal: HORIZ, marginTop: 22, paddingTop: 16, borderTopWidth: 1, borderTopColor: C.hairSoft }}
          >
            <Text style={{ fontFamily: F.semibold, fontSize: 12, color: C.coral }}>Cancel event</Text>
          </TouchableOpacity>
        ) : null}
      </ScrollView>

      {/* sticky — Registrations tab only (Discussion has its own composer) */}
      {sticky.kind !== 'none' && topTab === 'registrations' ? (
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingHorizontal: HORIZ, paddingTop: 14, paddingBottom: insets.bottom + 16, backgroundColor: C.bg }}>
          <TouchableOpacity
            onPress={() => {
              if (sticky.kind === 'announce') setAnnounceOpen(true);
              else if (sticky.kind === 'promote') { setStage('waitlist'); if (waitlistRows[0]) onPromote(waitlistRows[0]); }
            }}
            disabled={sticky.kind === 'promote' && promoting}
            accessibilityRole="button"
            accessibilityLabel={sticky.label}
            style={{
              height: 52, borderRadius: 15, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8,
              backgroundColor: sticky.kind === 'promote' ? C.cream : C.orangeSoft,
              borderWidth: sticky.kind === 'promote' ? 0 : 1, borderColor: C.orangeLine,
              opacity: sticky.kind === 'promote' && promoting ? 0.6 : 1,
            }}
          >
            {sticky.kind === 'promote'
              ? <Check size={16} color={C.ink} strokeWidth={2.2} />
              : <Megaphone size={16} color={C.orange} strokeWidth={1.9} />}
            <Text style={{ fontFamily: F.bold, fontSize: 14.5, color: sticky.kind === 'promote' ? C.ink : C.orange }}>{sticky.label}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {/* sheets / modals */}
      <AnnouncementComposer visible={announceOpen} eventId={event._id} onClose={() => setAnnounceOpen(false)} onSent={() => setAnnounceOpen(false)} />
      <OrganizerCancellationModal
        visible={cancelOpen}
        eventId={event._id}
        attendeeCount={seatsTaken}
        ticketPriceRupees={priceRupees}
        onClose={() => setCancelOpen(false)}
        onCancelled={handleCancelled}
      />
      <EventPreviewModal event={event} visible={previewOpen} onClose={() => setPreviewOpen(false)} />
      {walkupsAllowed ? (
        <WalkupAddSheet
          visible={walkupOpen}
          event={event}
          remaining={seatsOpen}
          onClose={() => setWalkupOpen(false)}
          onAdded={() => setWalkupOpen(false)}
        />
      ) : null}
      <EventActionsSheet
        visible={actionsOpen}
        eventTitle={event.title}
        statusLabel={statusPill.label.toLowerCase()}
        isPaid={isPaid}
        priceRupees={priceRupees}
        payoutVerified={payoutStatus === 'verified'}
        payoutLine={payoutLineText(payout)}
        acceptingRsvps={!event.registrationClosed}
        seatsTaken={seatsTaken}
        seatsTotal={seatsTotal}
        canCancel={canCancel}
        onClose={() => setActionsOpen(false)}
        onEdit={() => { setActionsOpen(false); goEdit(); }}
        onShare={() => { setActionsOpen(false); onShare(); }}
        onPreview={() => { setActionsOpen(false); setPreviewOpen(true); }}
        onPayouts={() => { setActionsOpen(false); goPayouts(); }}
        onToggleAcceptingRsvps={onToggleAcceptingRsvps}
        onSettings={() => { setActionsOpen(false); goSettings(); }}
        onCancel={() => { setActionsOpen(false); setCancelOpen(true); }}
      />
      <AttendeeDetailSheet
        visible={!!detailRow}
        row={detailRow}
        busy={!!busyId && detailRow?._id === busyId}
        onClose={closeDetail}
        onMessage={messageRow}
        onCheckIn={checkInRow}
        onMarkNoShow={markNoShow}
        onCancelRefund={cancelRefundRow}
      />
      <ContactActionSheet visible={!!contactTarget} onClose={closeContact} target={contactTarget} />
    </View>
  );
}

// ───────────────────────────────────────────────────────── stage bodies

function GoingBody({ rows, onOpen, onSeeAll }: { rows: EventRosterRow[]; onOpen: (r: EventRosterRow) => void; onSeeAll: () => void }) {
  if (rows.length === 0) {
    return <EmptyBody text="No one’s confirmed yet." />;
  }
  return (
    <>
      {rows.slice(0, PREVIEW_LIMIT).map((row, i) => (
        <AttendeeRow key={row._id} row={row} variant="going" isNew={isRecent(row.registeredAt)} onPress={() => onOpen(row)} first={i === 0} />
      ))}
      {rows.length > PREVIEW_LIMIT ? <SeeAllRow n={rows.length} label="confirmed" onPress={onSeeAll} /> : null}
    </>
  );
}

function CheckedInBody({
  attended, pending, onCheckIn, onOpen, onSeeAll,
}: {
  attended: EventRosterRow[]; pending: EventRosterRow[];
  onCheckIn: (r: EventRosterRow) => void; onOpen: (r: EventRosterRow) => void; onSeeAll: () => void;
}) {
  if (attended.length === 0 && pending.length === 0) {
    return <EmptyBody text="No one’s in yet. Open the scanner to check attendees in." />;
  }
  let idx = 0;
  // Cap only the attended rows — the pending "Check in" buttons (day-of manual check-in)
  // must all stay on screen, so they are never truncated by the preview.
  return (
    <>
      {attended.slice(0, PREVIEW_LIMIT).map((row) => (
        <AttendeeRow key={row._id} row={row} variant="attended" onPress={() => onOpen(row)} first={idx++ === 0} />
      ))}
      {attended.length > PREVIEW_LIMIT ? <SeeAllRow n={attended.length} label="checked in" onPress={onSeeAll} /> : null}
      {pending.map((row) => (
        <AttendeeRow key={row._id} row={row} variant="pending-checkin" onCheckIn={() => onCheckIn(row)} first={idx++ === 0} />
      ))}
    </>
  );
}

function WaitlistBody({
  rows, canPromoteTop, promoting, busyId, autoPromote, onPromote, onSeeAll,
}: {
  rows: EventRosterRow[]; canPromoteTop: boolean; promoting: boolean; busyId: string | null;
  autoPromote: boolean; onPromote: (r: EventRosterRow) => void; onSeeAll: () => void;
}) {
  if (rows.length === 0) {
    return <EmptyBody text="No one’s waiting. A full house with a free seat promotes from here." />;
  }
  return (
    <>
      {rows.slice(0, PREVIEW_LIMIT).map((row, i) => (
        <AttendeeRow
          key={row._id}
          row={row}
          variant="waitlist"
          canPromote={i === 0 && canPromoteTop}
          promoting={promoting && busyId === row._id}
          onPromote={() => onPromote(row)}
          first={i === 0}
        />
      ))}
      {rows.length > PREVIEW_LIMIT ? <SeeAllRow n={rows.length} label="on the waitlist" onPress={onSeeAll} /> : null}
      <View style={{ marginHorizontal: HORIZ, marginTop: 16, borderRadius: 10, borderWidth: 1, borderColor: 'rgba(59,130,246,0.26)', backgroundColor: 'rgba(59,130,246,0.10)', padding: 12 }}>
        <Text style={{ fontFamily: F.body, fontSize: 11.5, lineHeight: 18, color: C.t1 }}>
          {autoPromote
            ? 'Auto-promote is on — the top of the queue gets 30 min to confirm when a seat opens. Promote manually any time.'
            : 'Auto-promote is off — promote the top of the queue manually when a seat opens.'}
        </Text>
      </View>
    </>
  );
}

function RequestsBody({
  eventId, requestRows, approvedRows, spots, busyId, onApprove, onDecline,
}: {
  eventId: string;
  requestRows: EventRosterRow[];
  approvedRows: EventRosterRow[];
  spots?: any[];
  busyId: string | null;
  onApprove: (id: string) => void;
  onDecline: (id: string, reason?: string) => void;
}) {
  if (requestRows.length === 0 && approvedRows.length === 0) {
    return <EmptyBody text="You’re all caught up. New requests land here with their answers to approve or decline." />;
  }
  return (
    <View style={{ paddingHorizontal: HORIZ, paddingTop: 8 }}>
      {requestRows.length > 0 ? (
        <View style={{ marginBottom: approvedRows.length > 0 ? 24 : 0 }}>
          <Text style={{ fontFamily: F.body, fontSize: 11.5, color: C.t3, marginBottom: 12 }}>{pendingSummary(requestRows.length)}</Text>
          {requestRows.map((row) => (
            <RequestCard key={row._id} row={row} spots={spots} mode="pending" busy={busyId === row._id} onApprove={onApprove} onDecline={onDecline} />
          ))}
        </View>
      ) : null}
      {approvedRows.length > 0 ? (
        <View>
          <Text style={{ fontFamily: F.monoBold, fontSize: 9.5, letterSpacing: 1.5, textTransform: 'uppercase', color: C.t3, marginBottom: 12 }}>Awaiting payment · {approvedRows.length}</Text>
          {approvedRows.map((row) => (
            <RequestCard key={row._id} row={row} spots={spots} mode="approved" />
          ))}
        </View>
      ) : null}
    </View>
  );
}

// ───────────────────────────────────────────────────────── small pieces

function EmptyBody({ text }: { text: string }) {
  return (
    <View style={{ paddingHorizontal: 34, paddingVertical: 40, alignItems: 'center' }}>
      <Text style={{ fontFamily: F.body, fontSize: 13, color: C.t3, textAlign: 'center', lineHeight: 20 }}>{text}</Text>
    </View>
  );
}

/** "See all N →" — opens the full paginated list (EventAttendeesAllScreen) for a stage. */
function SeeAllRow({ n, label, onPress }: { n: number; label: string; onPress: () => void }) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`See all ${n} ${label}`}
      activeOpacity={0.7}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: HORIZ, paddingVertical: 14, borderTopWidth: 1, borderTopColor: C.hairSoft }}
    >
      <Text style={{ fontFamily: F.semibold, fontSize: 13, color: C.orange }}>{`See all ${n} →`}</Text>
      <ChevronRight size={16} color={C.orange} strokeWidth={2} />
    </TouchableOpacity>
  );
}

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <Text style={{ fontFamily: F.monoBold, fontSize: 9.5, letterSpacing: 1.9, textTransform: 'uppercase', color: C.t3, paddingHorizontal: HORIZ, paddingTop: 24, paddingBottom: 10 }}>
      {children}
    </Text>
  );
}

function ToolRow({
  icon, iconBg, title, sub, titleColor, onPress, trailing, lock, first,
}: {
  icon: React.ReactNode; iconBg: string; title: string; sub: string;
  titleColor?: string; onPress?: () => void; trailing?: React.ReactNode; lock?: boolean; first?: boolean;
}) {
  const Wrapper: any = onPress ? TouchableOpacity : View;
  return (
    <Wrapper
      onPress={onPress}
      {...(onPress ? { accessibilityRole: 'button', accessibilityLabel: title, activeOpacity: 0.7 } : {})}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: HORIZ, paddingVertical: 12, borderTopWidth: first ? 0 : 1, borderTopColor: C.hairSoft }}
    >
      <View style={{ width: 32, height: 32, borderRadius: 9, backgroundColor: iconBg, alignItems: 'center', justifyContent: 'center' }}>{icon}</View>
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: titleColor ?? C.cream }}>{title}</Text>
        <Text style={{ fontFamily: F.body, fontSize: 10.5, color: C.t3, marginTop: 2 }}>{sub}</Text>
      </View>
      {trailing ?? (lock ? <Lock size={13} color={C.t3} strokeWidth={1.9} /> : <ChevronRight size={16} color={C.t2} strokeWidth={2} />)}
    </Wrapper>
  );
}

/** The room — Seats (taken/total) · Open · Earned, a bordered tile under the hero (mockup `.room`). */
function RoomCard({ seatsTaken, seatsTotal, seatsOpen, isPaid, earnedNet }: {
  seatsTaken: number; seatsTotal: number; seatsOpen: number; isPaid: boolean; earnedNet: number;
}) {
  return (
    <View style={{ flexDirection: 'row', marginHorizontal: HORIZ, marginTop: 14, borderWidth: 1, borderColor: C.hairSoft, borderRadius: 16, backgroundColor: C.card, overflow: 'hidden' }}>
      <RStat n={<>{seatsTaken}<Text style={{ color: C.t3, fontSize: 13 }}>/{seatsTotal}</Text></>} k="Seats" first />
      <RStat n={String(seatsOpen)} k="Open" />
      <RStat n={isPaid ? formatRupees(earnedNet) : 'Free'} k="Earned" />
    </View>
  );
}

function RStat({ n, k, first }: { n: React.ReactNode; k: string; first?: boolean }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', paddingVertical: 14, paddingHorizontal: 6, borderLeftWidth: first ? 0 : 1, borderLeftColor: C.hairSoft }}>
      <Text style={{ fontFamily: F.serif, fontSize: 23, color: C.cream, lineHeight: 24 }} numberOfLines={1} adjustsFontSizeToFit>{n}</Text>
      <Text style={{ fontFamily: F.mono, fontSize: 8, letterSpacing: 1, textTransform: 'uppercase', color: C.t3, marginTop: 7 }}>{k}</Text>
    </View>
  );
}

/** "How viewers see it" — an honest mirror of the public listing (mockup `.mirror`). Fields are real-only. */
function MirrorCard({ event, onEdit, onPreview }: { event: EventDoc; onEdit: () => void; onPreview: () => void }) {
  const media = [...(event.media ?? [])].sort((a, b) => a.sortOrder - b.sortOrder);
  const shown = media.filter((m) => m.url && m.url !== 'netsa-fallback');
  const cover = shown[0];
  const coverUri = cover ? (cover.kind === 'video' ? cover.thumbnailUrl ?? cover.url : cover.url) : undefined;
  const isPaid = event.registrationMode === 'paid_ticket';
  const amount = event.pricing?.amount ?? 0;
  const snippet = event.about?.trim();
  const facts = [
    event.agenda?.length ? `${event.agenda.length}-DAY AGENDA` : null,
    isPaid ? `PAID ${formatRupees(amount)}` : 'FREE',
    ...(event.topicTags ?? []).slice(0, 2).map((t) => t.toUpperCase()),
  ].filter(Boolean).join(' · ');

  return (
    <>
      <SectionLabel>How viewers see it</SectionLabel>
      <View style={{ marginHorizontal: HORIZ, backgroundColor: C.card, borderWidth: 1, borderColor: C.hairSoft, borderRadius: 16, overflow: 'hidden' }}>
        <View style={{ flexDirection: 'row', gap: 12, padding: 13 }}>
          <View style={{ width: 66, height: 66, borderRadius: 12, overflow: 'hidden', backgroundColor: '#0c0910', flexShrink: 0 }}>
            {coverUri ? (
              <ExpoImage source={{ uri: coverUri }} style={StyleSheet.absoluteFill} contentFit="cover" />
            ) : (
              <LinearGradient colors={['rgba(255,107,53,0.75)', '#1b1420', '#0c0910']} start={{ x: 0.6, y: 0.2 }} end={{ x: 0.1, y: 1 }} style={StyleSheet.absoluteFill} />
            )}
            {shown.length > 0 ? (
              <Text style={{ position: 'absolute', right: 5, bottom: 5, fontFamily: F.mono, fontSize: 8, color: '#fff', backgroundColor: 'rgba(0,0,0,0.55)', borderRadius: 5, paddingHorizontal: 5, paddingVertical: 1, overflow: 'hidden' }}>{shown.length}</Text>
            ) : null}
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={{ fontFamily: F.serif, fontSize: 16, lineHeight: 18, color: C.cream }} numberOfLines={1}>{event.title}</Text>
            {snippet ? <Text style={{ fontFamily: F.body, fontSize: 11.5, lineHeight: 17, color: C.t2, marginTop: 4 }} numberOfLines={2}>{snippet}</Text> : null}
            {facts ? <Text style={{ fontFamily: F.mono, fontSize: 9, letterSpacing: 0.3, color: C.t3, marginTop: 7 }}>{facts}</Text> : null}
          </View>
        </View>
        <View style={{ flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.hairSoft }}>
          <TouchableOpacity onPress={onEdit} accessibilityRole="button" accessibilityLabel="Edit listing" activeOpacity={0.7} style={{ flex: 1, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, borderRightWidth: 1, borderRightColor: C.hairSoft }}>
            <Pencil size={13} color={C.t1} strokeWidth={1.9} />
            <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: C.t1 }}>Edit listing</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onPreview} accessibilityRole="button" accessibilityLabel="Open full preview" activeOpacity={0.7} style={{ flex: 1, paddingVertical: 12, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
            <Text style={{ fontFamily: F.semibold, fontSize: 12.5, color: C.orange }}>Open full preview →</Text>
          </TouchableOpacity>
        </View>
      </View>
    </>
  );
}

/**
 * The two door controls (mockup `.doorctas`). Pre-day they're shown DISABLED, exactly
 * as the mockup draws them; on event day (`live`) they become the working scanner +
 * walk-up — the mockup only depicts the pre-day state, so day-of keeps them functional.
 */
function DoorCtas({ live, walkupEnabled, onScanner, onWalkup }: {
  live: boolean; walkupEnabled: boolean; onScanner: () => void; onWalkup: () => void;
}) {
  const scanOn = live;
  const walkOn = live && walkupEnabled;
  const ScanW: any = scanOn ? TouchableOpacity : View;
  const WalkW: any = walkOn ? TouchableOpacity : View;
  return (
    <View style={{ flexDirection: 'row', gap: 9, paddingHorizontal: HORIZ, paddingTop: 12 }}>
      <ScanW
        onPress={scanOn ? onScanner : undefined}
        {...(scanOn ? { accessibilityRole: 'button', accessibilityLabel: 'Open check-in scanner', activeOpacity: 0.85 } : {})}
        style={{ flex: 1, minWidth: 0, height: 46, borderRadius: 12, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: scanOn ? C.cream : C.card, borderColor: scanOn ? C.cream : C.hairSoft, opacity: scanOn ? 1 : 0.6 }}
      >
        <QrCode size={15} color={scanOn ? C.ink : C.t3} strokeWidth={1.9} />
        <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: scanOn ? C.ink : C.t3 }} numberOfLines={1}>Open check-in scanner</Text>
      </ScanW>
      <WalkW
        onPress={walkOn ? onWalkup : undefined}
        {...(walkOn ? { accessibilityRole: 'button', accessibilityLabel: 'Add a walk-up', activeOpacity: 0.85 } : {})}
        style={{ flex: 1, minWidth: 0, height: 46, borderRadius: 12, borderWidth: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, backgroundColor: walkOn ? C.orangeSoft : C.card, borderColor: walkOn ? C.orangeLine : C.hairSoft, opacity: walkOn ? 1 : 0.6 }}
      >
        <Plus size={15} color={walkOn ? C.orange : C.t3} strokeWidth={2.2} />
        <Text style={{ fontFamily: F.bold, fontSize: 11.5, color: walkOn ? C.orange : C.t3 }} numberOfLines={1}>Add a walk-up</Text>
      </WalkW>
    </View>
  );
}

/** "The room & the house" — the Registrations | Discussion switcher (mockup `.tabwrap`). */
function TabSwitcher({ tab, onSelect, registrations, discussion }: {
  tab: 'registrations' | 'discussion';
  onSelect: (t: 'registrations' | 'discussion') => void;
  registrations: number;
  discussion: number;
}) {
  return (
    <View style={{ marginHorizontal: HORIZ, marginTop: 22 }}>
      <Text style={{ fontFamily: F.monoBold, fontSize: 9.5, letterSpacing: 1.9, textTransform: 'uppercase', color: C.t3, marginBottom: 10, marginLeft: 2 }}>The room & the house</Text>
      <View style={{ flexDirection: 'row', gap: 6, padding: 5, backgroundColor: C.card, borderWidth: 1, borderColor: C.hairSoft, borderRadius: 15 }}>
        <TabBtn on={tab === 'registrations'} Icon={Users} label="Registrations" count={registrations} onPress={() => onSelect('registrations')} />
        <TabBtn on={tab === 'discussion'} Icon={MessageSquare} label="Discussion" count={discussion} onPress={() => onSelect('discussion')} />
      </View>
    </View>
  );
}

function TabBtn({ on, Icon, label, count, onPress }: {
  on: boolean; Icon: any; label: string; count: number; onPress: () => void;
}) {
  return (
    <TouchableOpacity
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: on }}
      accessibilityLabel={`${label} tab`}
      activeOpacity={0.8}
      style={{ flex: 1, height: 44, borderRadius: 11, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, backgroundColor: on ? C.orangeSoft : 'transparent', borderWidth: 1, borderColor: on ? C.orangeLine : 'transparent' }}
    >
      <Icon size={15} color={on ? C.orange : C.t2} strokeWidth={1.9} />
      <Text style={{ fontFamily: F.semibold, fontSize: 14, color: on ? C.orange : C.t2 }}>{label}</Text>
      {count > 0 ? (
        <Text style={{ fontFamily: F.mono, fontSize: 9.5, color: on ? C.orange : C.t3, backgroundColor: on ? 'rgba(255,107,53,0.14)' : C.chip, borderRadius: 999, paddingHorizontal: 6, paddingVertical: 1, overflow: 'hidden' }}>{count}</Text>
      ) : null}
    </TouchableOpacity>
  );
}

function PayoutLine({ status, payout, onSetup }: { status: string | null; payout: any; onSetup: () => void }) {
  if (status === null) return null; // loading — no flash
  if (status === 'verified') {
    return (
      <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.2, color: C.t3, textAlign: 'center', paddingHorizontal: HORIZ, paddingTop: 12 }}>
        {payoutDestination(payout)} · <Text style={{ fontFamily: F.monoBold, color: C.mint }}>verified</Text> · payout ~2 days after
      </Text>
    );
  }
  if (status === 'submitted' || status === 'pending_kyc') {
    return (
      <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.2, color: C.gold, textAlign: 'center', paddingHorizontal: HORIZ, paddingTop: 12 }}>
        verifying payouts…
      </Text>
    );
  }
  // not_started / rejected / suspended
  return (
    <TouchableOpacity onPress={onSetup} hitSlop={8} accessibilityRole="button" accessibilityLabel="Set up payouts to get paid" style={{ paddingTop: 12 }}>
      <Text style={{ fontFamily: F.mono, fontSize: 10, letterSpacing: 0.2, color: C.orange, textAlign: 'center' }}>
        {status === 'rejected' || status === 'suspended' ? 'Payouts need attention — tap to fix →' : 'Set up payouts to get paid →'}
      </Text>
    </TouchableOpacity>
  );
}

function EssRow({ icon, k, v, last }: { icon: React.ReactNode; k: string; v: string; last?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 13, paddingVertical: 13, borderBottomWidth: last ? 0 : 1, borderBottomColor: C.hairSoft, alignItems: 'flex-start' }}>
      <View style={{ width: 22, paddingTop: 1 }}>{icon}</View>
      <View style={{ flex: 1 }}>
        <Text style={{ fontFamily: F.mono, fontSize: 9, letterSpacing: 1.3, textTransform: 'uppercase', color: C.t3 }}>{k}</Text>
        <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: C.t1, marginTop: 3 }}>{v}</Text>
      </View>
    </View>
  );
}

function ChecklistRow({ label, done, gold }: { label: string; done?: boolean; gold?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', gap: 13, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: C.hairSoft, alignItems: 'center' }}>
      <View style={{ width: 22, alignItems: 'center' }}>
        {done ? <Check size={18} color={C.mint} strokeWidth={2} /> : <Clock size={18} color={C.gold} strokeWidth={1.9} />}
      </View>
      <Text style={{ fontFamily: F.medium, fontSize: 13.5, color: gold ? C.gold : C.t1 }}>{label}</Text>
    </View>
  );
}

// ───────────────────────────────────────────────────────── helpers

/** "HDFC ••1234" / "user@okaxis" — the verified payout destination. */
function payoutDestination(payout: any): string {
  if (!payout) return 'Bank';
  if (payout.payoutMethod === 'upi' && payout.upiVpaMasked) return payout.upiVpaMasked;
  return `${payout.bankName ?? 'Bank'} ••${payout.bankLast4 ?? ''}`.trim();
}

/** Subtitle for the ⋯ sheet's verified Payouts row. */
function payoutLineText(payout: any): string | undefined {
  if (!payout || payout.status !== 'verified') return undefined;
  return `${payoutDestination(payout)} · payout ~2 days after`;
}

function formatDeadline(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const date = d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  const time = d.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `${date} · ${time}`;
}
