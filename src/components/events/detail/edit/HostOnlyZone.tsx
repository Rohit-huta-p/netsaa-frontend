/**
 * HostOnlyZone — the "Only you see this" panel the host sees below the event body in
 * edit mode (P2). It surfaces the rest of the event form — the fields attendees don't
 * see inline — as quiet rows: tap a row to open its focused sheet (reusing the composer
 * inputs), or edit door inline. Each commit routes through useEventEdit's debounced save.
 *
 * Gated entirely on edit mode by the caller (EventDetailViewer), so the view/preview
 * output stays byte-identical. P3 adds capacity, discounts, media + cover.
 */
import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import { View, Text, StyleSheet, Pressable, TextInput } from 'react-native';
import dayjs from 'dayjs';
import { EyeOff, Shapes, DoorOpen, Clock, MessageSquare, Users, ShieldAlert, Eye, RotateCcw, Pencil, ChevronRight, CalendarDays, Ticket, Tag, Images } from 'lucide-react-native';
import { useComposerStoreV4 } from '../../composer/v4/useComposerStoreV4';
import { useComposerVideoPoll } from '../../composer/v4/useComposerVideoPoll';
import { presetFor } from '../../composer/v4/eventTypePresets';
import { Segmented } from '../../composer/v4/ui';
import { C, F, R } from '../../composer/v4/theme';
import { CalendarModal } from '@/components/ui/CalendarModal';
import type { EventDoc } from '@/services/eventService';
import type { HostEditController } from './useEventEdit';
import FieldSheet from './FieldSheet';
import {
  TypeSheetBody, DetailsSheetBody, AgeSheetBody, VisibilitySheetBody, RefundSheetBody, QuestionsSheetBody,
  DateLocationSheetBody, DiscountsSheetBody, MediaSheetBody,
} from './HostSheetBodies';

export type SheetKey = 'type' | 'details' | 'whenwhere' | 'questions' | 'age' | 'visibility' | 'refund' | 'discounts' | 'media';

/** Imperative handle so a caller (e.g. the facts pencil) can open a specific sheet. */
export type HostOnlyZoneHandle = { openSheet: (key: SheetKey) => void };

const AGES: Record<number, string> = { 0: 'Any age', 16: '16+', 18: '18+', 21: '21+' };

const SHEETS: Record<SheetKey, { title: string; sub?: string; scroll?: boolean }> = {
  type: { title: 'Event type', sub: 'It only fills in suggestions — every event gets the same form.' },
  details: { title: 'Audience & details', sub: 'Who it’s for, level, style and language.' },
  whenwhere: { title: 'Date & location', sub: 'When it happens and where people go.' },
  questions: { title: 'Sign-up questions', sub: 'What you ask when someone registers.' },
  age: { title: 'Age limit', sub: 'The minimum age to register.' },
  visibility: { title: 'Who can see it', scroll: false },
  refund: { title: 'Refund policy', scroll: false },
  discounts: { title: 'Pricing & discounts', sub: 'Ticket price, discounts and group rates.' },
  media: { title: 'Photos & video', sub: 'Your cover, gallery photos and short clips.' },
};

const HostOnlyZone = forwardRef<HostOnlyZoneHandle, { host: HostEditController; event: EventDoc }>(
  function HostOnlyZone({ host, event }, ref) {
  const form = useComposerStoreV4((s) => s.form);
  const update = useComposerStoreV4((s) => s.update);
  const updateSpot = useComposerStoreV4((s) => s.updateSpot);
  const [sheet, setSheet] = useState<SheetKey | null>(null);
  const [calOpen, setCalOpen] = useState(false);

  // Let a caller open a specific sheet (the facts pencil opens 'whenwhere').
  useImperativeHandle(ref, () => ({ openSheet: (k: SheetKey) => setSheet(k) }), []);

  // Drive Mux reel polling for the whole edit session. The composer runs this at its shell
  // level so polling survives step changes; edit mode has no shell, so the host zone — always
  // mounted in edit mode, and alive across sheet open/close — owns it. A reel added in the media
  // sheet keeps processing after the sheet closes; the poll fills in its playbackId when ready.
  useComposerVideoPoll();

  // The single place media persists: the media sheet only mutates the store, and this effect
  // fires the debounced diff save whenever the PERSISTABLE media fingerprint changes — a cover
  // swap, a photo add/remove, a coverFit flip, or a reel finishing processing (incl. after the
  // sheet has closed). Keyed on exactly what buildMedia emits, so a still-processing reel (no
  // playbackId) is absent until ready → no premature save and no premature S3/Mux cleanup. The
  // first run only seeds the ref (no save-on-hydrate); a remove→restore within the debounce
  // nets to the base payload, so nothing is sent and no asset is wrongly deleted.
  const mediaKey = JSON.stringify({
    cover: form.cover?.url ?? null,
    coverFit: form.coverFit,
    photos: form.photos.map((p) => p.url),
    videos: form.videos.filter((v) => v.status === 'ready' && v.muxPlaybackId).map((v) => v.muxPlaybackId),
  });
  const prevMediaKey = useRef<string | null>(null);
  useEffect(() => {
    if (prevMediaKey.current === null) { prevMediaKey.current = mediaKey; return; }
    if (prevMediaKey.current !== mediaKey) { prevMediaKey.current = mediaKey; host.scheduleSave(); }
  }, [mediaKey, host]);

  const close = () => { host.scheduleSave(); setSheet(null); }; // commit on close (idempotent)

  // Capacity + discounts fold a tiered (multi-spot) event to one spot, which would wipe
  // the tiers — so they're editable only for a single-spot event (same gate as price).
  const spot = form.spots[0];
  const singleSpot = (event.spots?.length ?? 0) <= 1;

  // ── summaries (read live off the store / event) ──
  const typeLabel = form.eventTypeLabel || presetFor(form.eventType).label;
  const qCount = form.questions.filter((q) => q.label.trim()).length;
  const ageLabel = AGES[form.ageRestriction ?? 0] ?? 'Any age';
  const visLabel = form.visibility === 'public' ? 'Public · anyone can find it' : 'Only people with the link';
  const refundLabel = form.refundPolicy === 'firm' ? 'Firm · no refunds'
    : form.refundPolicy === 'custom' ? 'Custom policy'
    : 'Flexible · full refund up to 24h before';

  const deadlineIso = event.registrationDeadline;
  const deadlineLabel = deadlineIso ? dayjs(deadlineIso).format('MMM D, YYYY') : 'No deadline';
  const deadlineDate = deadlineIso ? dayjs(deadlineIso).toDate() : undefined;

  const whenLabel = whenWhereSummary(form);
  const capValue = spot?.capacity ?? 0;
  const pricingLabel = `₹${(spot?.price ?? 0).toLocaleString('en-IN')}${form.offers.length ? '  ·  ' + discountSummary(form) : ''}`;
  const mediaLabel = mediaSummary(form);

  const setCapacity = (n: number) => { if (spot) { updateSpot(spot.id, { capacity: n }); if (n >= 1) host.scheduleSave(); } };

  const DOOR_OPTS = [
    { key: 'open' as const, label: 'Open door' },
    { key: 'guest_list' as const, label: 'Guest list' },
    { key: 'apply' as const, label: 'Apply' },
  ];

  return (
    <View style={s.zone}>
      <View style={s.head}>
        <View style={s.lockIc}><EyeOff size={15} color="#FF6B35" /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.headT}>Only you see this</Text>
          <Text style={s.headS}>The rest of the event form — not shown to attendees</Text>
        </View>
      </View>

      <SheetRow icon={Shapes} label="Event type" value={typeLabel} onPress={() => setSheet('type')} />
      <SheetRow icon={Users} label="Audience & details" value={audienceSummary(form)} onPress={() => setSheet('details')} />
      <SheetRow icon={CalendarDays} label="Date & location" value={whenLabel} onPress={() => setSheet('whenwhere')} />

      {/* Door — inline (no sheet): the one real registration decision. */}
      <View style={s.row}>
        <View style={s.rowIc}><DoorOpen size={16} color={C.dim} /></View>
        <View style={{ flex: 1 }}>
          <Text style={s.rowLabel}>How people get in</Text>
          <View style={{ marginTop: 9 }}>
            <Segmented
              value={form.door}
              onChange={(v) => { update('door', v); host.scheduleSave(); }}
              options={DOOR_OPTS}
            />
          </View>
        </View>
      </View>

      {/* Capacity — inline numeric; single-spot only (a tiered event would collapse). */}
      {singleSpot ? (
        <View style={s.row}>
          <View style={s.rowIc}><Ticket size={16} color={C.dim} /></View>
          <View style={{ flex: 1 }}>
            <Text style={s.rowLabel}>Capacity</Text>
            <Text style={s.rowValue}>How many can join</Text>
          </View>
          <View style={s.capBox}>
            <TextInput keyboardType="number-pad" value={capValue ? String(capValue) : ''} placeholder="20" placeholderTextColor={C.dim2}
              onChangeText={(t) => setCapacity(parseInt(t.replace(/[^0-9]/g, ''), 10) || 0)} style={s.capInput} accessibilityLabel="Capacity" />
            <Text style={s.capSuffix}>seats</Text>
          </View>
        </View>
      ) : null}

      {/* Registration deadline — opens the calendar directly (not in the composer form).
          Sibling Pressables (not nested) so the clear button doesn't double-fire on web. */}
      <View style={s.row}>
        <View style={s.rowIc}><Clock size={16} color={C.dim} /></View>
        <Pressable style={{ flex: 1 }} onPress={() => setCalOpen(true)} accessibilityRole="button" accessibilityLabel="Edit registration deadline">
          <Text style={s.rowLabel}>Registration deadline</Text>
          <Text style={[s.rowValue, !deadlineIso && s.rowValueDim]}>{deadlineLabel}</Text>
        </Pressable>
        {deadlineIso ? (
          <Pressable hitSlop={8} onPress={() => host.saveDeadline(null)} style={s.removeBtn} accessibilityRole="button" accessibilityLabel="Remove deadline">
            <Text style={s.removeTxt}>Remove</Text>
          </Pressable>
        ) : null}
        <Pressable hitSlop={8} onPress={() => setCalOpen(true)} accessibilityRole="button" accessibilityLabel="Pick a deadline">
          <Pencil size={14} color={C.dim2} />
        </Pressable>
      </View>

      <SheetRow icon={Images} label="Photos & video" value={mediaLabel} onPress={() => setSheet('media')} />
      <SheetRow icon={MessageSquare} label="Sign-up questions" value={qCount ? `${qCount} asked at sign-up` : 'None'} onPress={() => setSheet('questions')} />
      <SheetRow icon={ShieldAlert} label="Age limit" value={ageLabel} onPress={() => setSheet('age')} />
      <SheetRow icon={Eye} label="Who can see it" value={visLabel} onPress={() => setSheet('visibility')} />
      {form.paid && singleSpot ? (
        <SheetRow icon={Tag} label="Pricing & discounts" value={pricingLabel} onPress={() => setSheet('discounts')} />
      ) : null}
      {form.paid ? (
        <SheetRow icon={RotateCcw} label="Refund policy" value={refundLabel} onPress={() => setSheet('refund')} />
      ) : null}

      <Text style={s.foot}>Everything the composer had · one surface</Text>

      {/* The one active sheet. */}
      {sheet ? (
        <FieldSheet visible title={SHEETS[sheet].title} sub={SHEETS[sheet].sub} scroll={SHEETS[sheet].scroll} onClose={close}>
          {sheet === 'type' ? <TypeSheetBody scheduleSave={host.scheduleSave} /> : null}
          {sheet === 'details' ? <DetailsSheetBody scheduleSave={host.scheduleSave} /> : null}
          {sheet === 'whenwhere' ? <DateLocationSheetBody scheduleSave={host.scheduleSave} /> : null}
          {sheet === 'media' ? <MediaSheetBody /> : null}
          {sheet === 'discounts' ? <DiscountsSheetBody scheduleSave={host.scheduleSave} /> : null}
          {sheet === 'questions' ? <QuestionsSheetBody scheduleSave={host.scheduleSave} /> : null}
          {sheet === 'age' ? <AgeSheetBody scheduleSave={host.scheduleSave} /> : null}
          {sheet === 'visibility' ? <VisibilitySheetBody scheduleSave={host.scheduleSave} /> : null}
          {sheet === 'refund' ? <RefundSheetBody scheduleSave={host.scheduleSave} /> : null}
        </FieldSheet>
      ) : null}

      <CalendarModal
        visible={calOpen}
        onClose={() => setCalOpen(false)}
        date={deadlineDate}
        onSelect={(d) => host.saveDeadline(dayjs(d).toISOString())}
      />
    </View>
  );
});

export default HostOnlyZone;

type Form = ReturnType<typeof useComposerStoreV4.getState>['form'];

function audienceSummary(form: Form): string {
  if (form.openToAll) return 'All creatives';
  const who = form.whoFor.length ? form.whoFor.join(', ') : 'Anyone';
  const lvl = form.levels.length ? ` · ${form.levels.join('/')}` : '';
  return who + lvl;
}

function whenWhereSummary(form: Form): string {
  const date = form.timeTbd || !form.startsAt ? 'Date TBA' : dayjs(form.startsAt).format('MMM D');
  const place = form.format === 'online'
    ? (form.location.onlinePlatform || 'Online')
    : (form.location.venueName || form.location.city || 'Venue TBA');
  return `${date} · ${place}`;
}

function discountSummary(form: Form): string {
  return form.offers
    .map((o) => (o.audience === 'group' ? `Group of ${o.minSeats ?? 2}+` : (o.name || 'Discount')))
    .join(' · ');
}

function mediaSummary(form: Form): string {
  const parts: string[] = [];
  parts.push(form.cover ? '1 cover' : 'No cover');
  if (form.photos.length) parts.push(`${form.photos.length} photo${form.photos.length === 1 ? '' : 's'}`);
  // Count only reels that actually persist (processing/errored don't ride the payload).
  const vids = form.videos.filter((v) => v.status === 'ready' && v.muxPlaybackId).length;
  if (vids) parts.push(`${vids} video${vids === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

function SheetRow({ icon: Icon, label, value, onPress }: {
  icon: React.ComponentType<{ size?: number; color?: string }>; label: string; value: string; onPress: () => void;
}) {
  return (
    <Pressable style={s.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={`Edit ${label}`}>
      <View style={s.rowIc}><Icon size={16} color={C.dim} /></View>
      <View style={{ flex: 1 }}>
        <Text style={s.rowLabel}>{label}</Text>
        <Text style={s.rowValue} numberOfLines={1}>{value}</Text>
      </View>
      <Pencil size={14} color={C.dim2} />
      <ChevronRight size={16} color={C.dim2} />
    </Pressable>
  );
}

const s = StyleSheet.create({
  zone: { marginHorizontal: 18, marginTop: 22, backgroundColor: 'rgba(255,107,53,0.03)', borderWidth: 1, borderStyle: 'dashed', borderColor: 'rgba(255,107,53,0.30)', borderRadius: 18, padding: 6, paddingTop: 14, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingHorizontal: 10, marginBottom: 12 },
  lockIc: { width: 30, height: 30, borderRadius: 9, backgroundColor: 'rgba(255,107,53,0.14)', alignItems: 'center', justifyContent: 'center' },
  headT: { fontFamily: F.mono, fontSize: 10, color: '#FF6B35', letterSpacing: 1.4, textTransform: 'uppercase' },
  headS: { fontFamily: F.body, fontSize: 11.5, color: C.dim, marginTop: 2, lineHeight: 15 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: C.card, borderWidth: 1, borderColor: C.border, borderRadius: R.lg, paddingHorizontal: 13, paddingVertical: 13, marginBottom: 6 },
  rowIc: { width: 30, height: 30, borderRadius: 9, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
  rowLabel: { fontFamily: F.semibold, fontSize: 13.5, color: C.t2 },
  rowValue: { fontFamily: F.body, fontSize: 12, color: C.t4, marginTop: 3 },
  rowValueDim: { color: C.dim2 },
  removeBtn: { paddingHorizontal: 11, height: 28, borderRadius: 14, backgroundColor: C.card2, alignItems: 'center', justifyContent: 'center' },
  removeTxt: { fontFamily: F.semibold, fontSize: 11.5, color: C.dim, letterSpacing: 0.2 },
  capBox: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: C.card2, borderWidth: 1, borderColor: C.border2, borderRadius: R.md, paddingHorizontal: 11, height: 40, width: 108, flexShrink: 0 },
  capInput: { flex: 1, fontFamily: F.semibold, fontSize: 15, color: C.t1, padding: 0, textAlign: 'right', minWidth: 28 },
  capSuffix: { fontFamily: F.body, fontSize: 12, color: C.dim },
  foot: { fontFamily: F.mono, fontSize: 9.5, letterSpacing: 0.5, color: C.dim2, textAlign: 'center', marginTop: 8, marginBottom: 4 },
});
