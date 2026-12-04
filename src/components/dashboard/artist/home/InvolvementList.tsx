// src/components/dashboard/artist/home/InvolvementList.tsx
//
// One renderer for a "What you're in" sub-tab list, shared by the home section
// (capped via `limit`, with a See-all) and the full activity page (uncapped).
// Selection + row shape per (primary, sub) live here so the two screens can't
// drift apart.

import React from 'react';
import { View } from 'react-native';
import { useRouter } from 'expo-router';
import { Row, EmptyState, PillTone, fmtShortDate, fmtAgo, fmtRupees } from './ui';
import { ArtistInvolvement } from './useArtistInvolvement';

export type Primary = 'gigs' | 'events';

const APP_PILL: Record<string, { label: string; tone: PillTone }> = {
  applied: { label: 'Applied', tone: 'muted' },
  reviewed: { label: 'Reviewed', tone: 'purple' },
  pending: { label: 'Reviewed', tone: 'purple' },
  shortlisted: { label: 'Shortlisted', tone: 'gold' },
  offered: { label: 'Offered', tone: 'green' },
  approved: { label: 'Offered', tone: 'green' },
};
const appPill = (s?: string): { label: string; tone: PillTone } =>
  APP_PILL[String(s ?? '').toLowerCase()] ?? { label: 'Applied', tone: 'muted' };
const initialOf = (t?: string) => (t?.[0] ?? '·').toUpperCase();

/** The bucket array backing a (primary, sub) pair. */
export function pickItems(inv: ArtistInvolvement, primary: Primary, sub: string): any[] {
  if (primary === 'gigs') {
    if (sub === 'hired') return inv.hired;
    if (sub === 'saved') return inv.savedGigs;
    return inv.applied;
  }
  if (sub === 'registered') return inv.registered;
  if (sub === 'past') return inv.past;
  return inv.savedEvents;
}

const EMPTY: Record<string, { copy: string; cta: string; to: '/gigs' | '/events' }> = {
  'gigs/applied': { copy: 'No active applications. Apply to a gig and it lands here.', cta: 'Browse gigs', to: '/gigs' },
  'gigs/hired': { copy: 'No confirmed gigs yet. Your bookings show up here.', cta: 'Browse gigs', to: '/gigs' },
  'gigs/saved': { copy: 'No saved gigs. Bookmark the ones worth revisiting.', cta: 'Browse gigs', to: '/gigs' },
  'events/registered': { copy: 'No registrations yet. RSVP to events near you.', cta: 'Browse events', to: '/events' },
  'events/saved': { copy: 'No saved events. Bookmark to come back later.', cta: 'Browse events', to: '/events' },
  'events/past': { copy: 'No past events yet. Attended events show up here.', cta: 'Browse events', to: '/events' },
};

function RowFor({ primary, sub, it, idx }: { primary: Primary; sub: string; it: any; idx: number }) {
  const router = useRouter();

  if (primary === 'gigs') {
    if (sub === 'applied') {
      // getUserApplications populates `gigId` as the gig object
      // (title / compensation / location / schedule / status). Older/flat
      // shapes used `gig`, or a bare string gigId. Read defensively — the old
      // code used `it.gig.*` (always undefined) + `id = it.gigId` (an object),
      // which produced "Application" / blank pay / `/gigs/[object Object]`.
      const gig = (it?.gigId && typeof it.gigId === 'object' ? it.gigId : null) ?? it?.gig ?? null;
      const id = gig?._id ?? gig?.id ?? (typeof it?.gigId === 'string' ? it.gigId : undefined);
      const title = gig?.title ?? it?.gigTitle ?? 'Application';
      const loc =
        (typeof gig?.location === 'string' ? gig.location : gig?.location?.city ?? gig?.location?.venueName) ??
        it?.location;
      const when = gig?.schedule?.startDate ?? gig?.startsAt ?? gig?.date;
      const pay = gig?.compensation?.amount ?? it?.payRupees;
      return (
        <Row
          kind="gig"
          initial={initialOf(title)}
          title={title}
          pill={appPill(it?.status)}
          meta={[loc, when ? fmtShortDate(when) : null].filter(Boolean).join(' · ')}
          right={fmtRupees(pay)}
          rightSub={fmtAgo(it?.appliedAt)}
          onPress={() => id && router.push(`/gigs/${id}` as any)}
        />
      );
    }
    if (sub === 'hired') {
      return (
        <Row
          kind="gig"
          initial={initialOf(it?.title)}
          title={it?.title ?? 'Confirmed gig'}
          pill={{ label: 'Confirmed', tone: 'green' }}
          meta={[it?.location, it?.date ? fmtShortDate(it.date) : null].filter(Boolean).join(' · ')}
          right={fmtRupees(it?.payRupees)}
          onPress={() => router.push(`/gigs/${it?.id ?? ''}` as any)}
        />
      );
    }
    // Saved gig — useSavedItems' SavedItem exposes `id` (not `_id`) and a
    // pre-formatted `date` string; the old row read `it._id` (→ `/gigs/`, a
    // dead tap) and had no payRupees (→ "Free"). Use id/payRupees from the
    // transform, and show the already-formatted date as-is.
    const savedDate = typeof it?.date === 'string' && !/TBD/i.test(it.date) ? it.date : null;
    return (
      <Row
        kind="gig"
        initial={initialOf(it?.title)}
        title={it?.title ?? 'Saved gig'}
        meta={[it?.location ?? it?.city, savedDate].filter(Boolean).join(' · ')}
        right={fmtRupees(it?.payRupees)}
        saved
        onPress={() => router.push(`/gigs/${it?.id ?? it?._id ?? ''}` as any)}
      />
    );
  }

  // events
  if (sub === 'registered') {
    const free = !it?.payRupees || it.payRupees <= 0;
    return (
      <Row
        kind="event"
        initial={initialOf(it?.title)}
        title={it?.title ?? 'Registered event'}
        pill={it?._promoted ? { label: 'Seat open · confirm', tone: 'green' } : { label: 'Registered', tone: 'blue' }}
        meta={[it?.location, it?.date ? fmtShortDate(it.date) : null].filter(Boolean).join(' · ')}
        right={free ? 'Free' : fmtRupees(it?.payRupees)}
        onPress={() => router.push(`/events/${it?.id ?? ''}` as any)}
      />
    );
  }
  if (sub === 'past') {
    return (
      <Row
        kind="event"
        muted
        initial={initialOf(it?.title)}
        title={it?.title ?? 'Past event'}
        meta={it?.location ?? ''}
        rightSub="ATTENDED"
        onPress={() => router.push(`/events/${it?.id ?? it?._id ?? ''}` as any)}
      />
    );
  }
  const amt = it?.pricing?.amount;
  return (
    <Row
      kind="event"
      initial={initialOf(it?.title)}
      title={it?.title ?? 'Saved event'}
      meta={[it?.location ?? it?.city, it?.startsAt ? fmtShortDate(it.startsAt) : null].filter(Boolean).join(' · ')}
      right={amt ? fmtRupees(amt) : 'Free'}
      saved
      onPress={() => router.push(`/events/${it?._id ?? ''}` as any)}
    />
  );
}

export function InvolvementList({
  inv,
  primary,
  sub,
  limit,
}: {
  inv: ArtistInvolvement;
  primary: Primary;
  sub: string;
  limit?: number;
}) {
  const router = useRouter();
  const items = pickItems(inv, primary, sub);

  if (items.length === 0) {
    const e = EMPTY[`${primary}/${sub}`] ?? EMPTY['gigs/applied'];
    return <EmptyState copy={e.copy} cta={e.cta} onPress={() => router.push(e.to as any)} />;
  }

  const shown = typeof limit === 'number' ? items.slice(0, limit) : items;
  return (
    <View>
      {shown.map((it, i) => (
        <RowFor key={it?._id ?? it?.id ?? `${primary}-${sub}-${i}`} primary={primary} sub={sub} it={it} idx={i} />
      ))}
    </View>
  );
}
