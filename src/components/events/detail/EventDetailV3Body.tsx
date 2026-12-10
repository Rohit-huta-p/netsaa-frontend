/**
 * EventDetailV3Body — the scrolling content for the E·9 photo-led detail page.
 *
 * Order (each section hides itself when its data is empty — no placeholders):
 *   facts (When · Where · Spots) → meta line → style tags → About → gallery →
 *   Hosted by → Led by → type-specific details → day-by-day → venue / online.
 *
 * Reads only from EventDoc; "who's going" is passed in from the public roster.
 */
import { useRef, useState } from 'react';
import { View, Text, Pressable, Linking, StyleSheet, ScrollView } from 'react-native';
import { Image as ExpoImage } from 'expo-image';
import {
  BadgeCheck, MapPin, Video, Lock, Navigation, UserPlus, Play, Pencil, Plus,
} from 'lucide-react-native';
import type { EventDoc } from '@/services/eventService';
import type { MediaViewerItem } from '@/components/profile/MediaViewer';
import {
  metaParts, dateRange, timeLine, initials, featuringLabel, EVENT_TYPE_LABEL,
} from '@/lib/eventDetailV3';
import InlineEdit, { type InlineEditHandle } from './edit/InlineEdit';
import EditableList from './edit/EditableList';
import FeaturingSheet from './edit/FeaturingSheet';
import type { EventEditController } from './edit/useEventEdit';
import type { SheetKey } from './edit/HostOnlyZone';

/* ── v6 / E·9 palette ── (canvas = A·Minimal C.canvas #121216) */
const BG = '#121216';
const SURFACE = 'rgba(255,255,255,0.04)';
const HAIR = 'rgba(255,255,255,0.07)';
const HAIR2 = 'rgba(255,255,255,0.10)';
const T0 = '#F3EFE8';
const T1 = '#C9C4BC';
const T2 = '#8C857B';
const T3 = '#57524C';
const ORANGE = '#FF6B35';
const ORANGE_HI = '#FF8A5C';
const GREEN = '#22C55E';
const GOLD = '#C9A961';

const SERIF = 'DMSerifDisplay_400Regular';
const OUTFIT = 'Outfit-Regular';
const OUTFIT_MED = 'Outfit-Medium';
const OUTFIT_SEMI = 'Outfit-SemiBold';
const OUTFIT_BOLD = 'Outfit-Bold';
const MONO = 'SpaceMono-Regular';
const MONO_BOLD = 'SpaceMono-Bold';
const PAD = 20;

interface Props {
  event: EventDoc;
  goingCount?: number;
  goingNames?: string[];
  organizerId?: string;
  onOpenProfile?: (userId?: string) => void;
  /** The event's gallery (photos + videos) for the rail + fullscreen viewer. */
  media?: MediaViewerItem[];
  /** Open the fullscreen MediaViewer at this index. */
  onOpenMedia?: (index: number) => void;
  /** Host "Edit in Preview": About / price / What's-included / Line-up become inline
   *  editors. When absent the body renders byte-identically to view/preview. */
  edit?: EventEditController | null;
  /** Host "Edit in Preview": a read-only section's pencil → scroll to the host zone +
   *  open the given sheet (facts → whenwhere, price → discounts). Edit mode only. */
  onOpenHostSheet?: (key: SheetKey) => void;
}

const AVT_COLORS = ['#8a4a2a', '#46307a', '#2c5a4a', '#6a2a44', '#2a4a6a'];
type FeatPerson = { name: string; role?: string; invited?: boolean; userId?: string; avatarUrl?: string };

/* Small mono section label (E·9 uses labels, not divider lines). */
function SectionLabel({ children, aside, onEdit }: { children: string; aside?: string; onEdit?: () => void }) {
  return (
    <View style={styles.slRow}>
      <Text style={styles.sl}>{children}</Text>
      {aside ? <Text style={styles.slAside}>{aside}</Text> : null}
      {onEdit ? (
        <Pressable onPress={onEdit} hitSlop={8} style={aside ? styles.slPenAfter : styles.slPen} accessibilityRole="button" accessibilityLabel="Edit section">
          <Pencil size={11} color={ORANGE} strokeWidth={2} />
        </Pressable>
      ) : null}
    </View>
  );
}

export default function EventDetailV3Body({ event, goingCount = 0, goingNames = [], organizerId, onOpenProfile, media = [], onOpenMedia, edit, onOpenHostSheet }: Props) {
  const aboutRef = useRef<InlineEditHandle>(null);
  const [featSheet, setFeatSheet] = useState(false);
  const [editAgenda, setEditAgenda] = useState(false);
  const loc = event.location;
  const online = loc?.kind === 'online';
  const total = event.capacity?.total ?? 0;
  const registered = event.capacity?.registeredCount ?? 0;
  const spotsLeft = Math.max(0, total - registered);

  const org = event.organizerSnapshot;
  // Prefer the brand / organization name (studio, company) over the host's personal
  // name — the backend heals organizationName from the organizers collection. When a
  // brand is shown, surface the person's name as the subtitle (else the role).
  const hostName = org?.organizationName || org?.name;
  const hostSub = (org?.organizationName && org?.name) || org?.role;
  const metaPills = metaParts(event);
  const tags = event.topicTags ?? [];
  // In edit mode bind to the live form (edit.people) so edits show instantly; otherwise
  // the stored event. The two sources derive `invited` differently (form boolean vs the
  // stored invite sub-doc).
  const featuring: FeatPerson[] = edit
    ? edit.people.map((p) => ({ name: p.displayName, role: p.role, invited: !!p.invited, userId: p.userId, avatarUrl: p.avatarUrl }))
    : (event.people ?? []).map((p) => ({ name: p.displayName, role: p.role, invited: p.invite?.status === 'invited', userId: p.userId, avatarUrl: p.avatarUrl }));
  // Day-by-day binds to the live agenda draft in edit mode; otherwise the stored event.
  const agendaItems = edit ? edit.agenda : (event.agenda ?? []);

  return (
    <View style={{ backgroundColor: BG }}>
      {/* ═══ FACTS ═══ */}
      <View style={styles.facts}>
        <Fact
          label="When"
          value={dateRange(event.startsAt, event.endsAt)}
          sub={timeLine(event)}
          onEdit={edit && onOpenHostSheet ? () => onOpenHostSheet('whenwhere') : undefined}
        />
        <Fact
          label="Where"
          value={online ? 'Online' : (loc?.venueName || (loc as any)?.city || 'TBA')}
          sub={online ? (loc?.onlinePlatform || 'Link on register') : ((loc as any)?.city || '')}
          onEdit={edit && onOpenHostSheet ? () => onOpenHostSheet('whenwhere') : undefined}
        />
        <Fact
          label="Spots"
          value={total > 0 ? String(spotsLeft) : '—'}
          unit={total > 0 ? 'left' : undefined}
          last
        />
      </View>


      {/* ═══ ABOUT ═══ (editable in place in edit mode; shown even when empty so the
          host can add it) */}
      {edit || event.about ? (
        <View style={styles.sec}>
          <View style={styles.aboutHeadRow}>
            <Text style={styles.aboutH}>About this {(EVENT_TYPE_LABEL[event.eventType ?? ''] || 'event').toLowerCase()}</Text>
            {edit ? (
              <Pressable onPress={() => aboutRef.current?.focus()} hitSlop={8} accessibilityRole="button" accessibilityLabel="Edit about">
                <Pencil size={13} color={ORANGE} strokeWidth={2} />
              </Pressable>
            ) : null}
          </View>
          {edit ? (
            <InlineEdit
              ref={aboutRef}
              value={edit.about}
              onChangeText={edit.setAbout}
              textStyle={styles.p}
              placeholder="Describe your event — what happens, who it's for, why come."
              multiline
              hidePencil
              accessibilityLabel="about"
            />
          ) : (
            <Text style={styles.p}>{event.about}</Text>
          )}
          {event.whatToExpect ? <Text style={[styles.p, { marginTop: 12 }]}>{event.whatToExpect}</Text> : null}

          {/* ═══ BEGINNER FRIENDLY LINE ═══ */}
          {metaPills.length ? (
            <View style={styles.meta}>
              {metaPills.map((word, i) => (
                <View key={`meta-${i}`} style={styles.metaPill}>
                  <Text style={styles.metaPillText}>{word}</Text>
                </View>
              ))}
            </View>
          ) : null}

        </View>
      ) : null}

      {/* ═══ GALLERY ═══ (unlabelled media rail — tap a tile → fullscreen viewer) */}
      {media.length ? (
        <View style={styles.gallerySec}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.gal}
            contentContainerStyle={styles.galInner}
          >
            {media.map((m, i) => (
              <Pressable
                key={`media-${i}`}
                style={styles.gt}
                onPress={() => onOpenMedia?.(i)}
                accessibilityRole="imagebutton"
                accessibilityLabel={m.type === 'video' ? 'Play video' : 'View photo'}
              >
                <ExpoImage source={{ uri: m.url }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
                {m.type === 'video' ? (
                  <View style={styles.gtPlay}><View style={styles.gtPlayChip}><Play size={14} color="#fff" fill="#fff" /></View></View>
                ) : null}
              </Pressable>
            ))}
          </ScrollView>
        </View>
      ) : null}

      {/* ═══ HOSTED BY ═══ */}
      {org && hostName ? (
        <View style={styles.sec}>
          <SectionLabel>Hosted by</SectionLabel>
          <View style={styles.pr}>
            {org.profileImageUrl ? (
              <ExpoImage source={{ uri: org.profileImageUrl }} style={styles.avt} />
            ) : (
              <View style={[styles.avt, { backgroundColor: AVT_COLORS[4], alignItems: 'center', justifyContent: 'center' }]}>
                <Text style={styles.avtTxt}>{initials(hostName)}</Text>
              </View>
            )}
            <View style={styles.pn}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
                <Text style={styles.pnName} numberOfLines={1}>{hostName}</Text>
                {org.verified ? <BadgeCheck size={14} color={GREEN} fill={GREEN} strokeWidth={0} /> : null}
              </View>
              {hostSub ? <Text style={styles.pnSub} numberOfLines={1}>{hostSub}</Text> : null}
            </View>
            <Pressable style={styles.followChip} onPress={() => onOpenProfile?.(organizerId)} accessibilityRole="button">
              <UserPlus size={13} color={T0} />
              <Text style={styles.followTxt}>Follow</Text>
            </Pressable>
          </View>
        </View>
      ) : null}

      {/* ═══ LED BY ═══ (empty → hidden; in edit mode shown so the host can add people).
          The title pencil flips the cards into name/role rows + remove + add — the cards
          stay the "preview", so view renders byte-identically. */}
      {edit || featuring.length ? (
        <View style={styles.sec}>
          <SectionLabel>{featuringLabel(event)}</SectionLabel>
          {featuring.length === 1 ? (
            <PersonRow p={featuring[0]} index={0} onOpenProfile={onOpenProfile} onEdit={edit ? () => setFeatSheet(true) : undefined} />
          ) : featuring.length ? (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.ppl}>
              {featuring.map((p, i) => (
                <PersonCard key={`feat-${i}`} p={p} index={i} onOpenProfile={onOpenProfile} onEdit={edit ? () => setFeatSheet(true) : undefined} />
              ))}
            </ScrollView>
          ) : null}
          {edit ? (
            <Pressable onPress={() => setFeatSheet(true)} style={[styles.addFeat, featuring.length ? { marginTop: 14 } : null]} accessibilityRole="button" accessibilityLabel="Add a performer">
              <UserPlus size={14} color={ORANGE} />
              <Text style={styles.addFeatTxt}>Add a performer</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}



      {/* ═══ STYLE TAGS ═══ */}
      {tags.length ? (
        <View style={styles.tags}>
          <Text style={styles.tagLabel}>SKILLS</Text>
          {tags.map((t, i) => (
            <View key={`tag-${i}`} style={styles.tag}><Text style={styles.tagText}>{t}</Text></View>
          ))}
        </View>
      ) : null}

      {/* ═══ TYPE-SPECIFIC DETAILS ═══ */}
      <TypeBlock event={event} edit={edit} />

      {/* ═══ DAY BY DAY ═══ (edit: title pencil → add/edit/remove days; title-only, each day
          keeps its date/subtitle, committed via a narrow agenda PATCH) */}
      {edit || agendaItems.length ? (
        <View style={styles.sec}>
          <SectionLabel
            aside={agendaItems.length ? `${agendaItems.length} ${agendaItems.length === 1 ? 'day' : 'days'}` : undefined}
            onEdit={edit ? () => setEditAgenda((v) => !v) : undefined}
          >Day by day</SectionLabel>
          {edit && editAgenda ? (
            <EditableList
              items={edit.agenda.map((a) => a.title)}
              onChangeAt={edit.setAgendaTitleAt}
              onRemoveAt={edit.removeAgendaDayAt}
              onAdd={edit.addAgendaDay}
              onCommit={edit.commitAgenda}
              addLabel="Add a day"
              placeholder="What happens that day"
              prefix="day"
              itemTextStyle={styles.agTitle}
              editing
            />
          ) : agendaItems.length ? (
            agendaItems.map((a, i) => (
              <View key={`ag-${i}`} style={styles.ag}>
                <Text style={styles.agT}>DAY {i + 1}</Text>
                <View style={{ flex: 1 }}>
                  <Text style={styles.agTitle}>{a.title}</Text>
                  {a.subtitle ? <Text style={styles.agSub}>{a.subtitle}</Text> : null}
                </View>
              </View>
            ))
          ) : edit ? (
            <Pressable onPress={() => { setEditAgenda(true); edit.addAgendaDay(); }} style={styles.addFeat} accessibilityRole="button" accessibilityLabel="Add a day">
              <Plus size={14} color={ORANGE} />
              <Text style={styles.addFeatTxt}>Add a day</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* ═══ GETTING IN (price) ═══ — edit-only, single-ticket paid events. Free↔paid,
          tiered spots and discounts are deferred to the focused sheets (P3); here the
          host just sets the one price. */}
      {edit && edit.paid && edit.priceEditable ? (
        <View style={styles.sec}>
          <SectionLabel>Getting in</SectionLabel>
          <Pressable
            onPress={() => onOpenHostSheet?.('discounts')}
            style={styles.priceTap}
            accessibilityRole="button"
            accessibilityLabel="Edit pricing and discounts"
          >
            <Text style={styles.priceCur}>₹</Text>
            <Text style={styles.priceVal}>{edit.price ? edit.price.toLocaleString('en-IN') : '0'}</Text>
            <Text style={styles.priceUnit}>per ticket</Text>
            <View style={styles.pricePen}><Pencil size={11} color={ORANGE} strokeWidth={2} /></View>
          </Pressable>
        </View>
      ) : null}

      {/* ═══ WHERE / ONLINE ═══ (label removed; edit pencil top-right → Date & location sheet) */}
      <View style={styles.sec}>
        {edit && onOpenHostSheet ? (
          <View style={styles.whereHead}>
            <Pressable
              onPress={() => onOpenHostSheet('whenwhere')}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Edit location"
            >
              <Pencil size={11} color={ORANGE} strokeWidth={2} />
            </Pressable>
          </View>
        ) : null}
        {online ? (
          <View style={styles.venue}>
            <Video size={16} color={T1} />
            <View style={{ flex: 1 }}>
              <Text style={styles.vName}>Online · {loc?.onlinePlatform || 'link shared'}</Text>
              <Text style={styles.vSub}>The join link unlocks before it starts. We’ll email and notify you.</Text>
            </View>
          </View>
        ) : (loc as any)?.hideAddress ? (
          <View style={styles.venue}>
            <Lock size={16} color={T1} />
            <View style={{ flex: 1 }}>
              <Text style={styles.vName}>{(loc as any)?.city || 'Address shared on approval'}</Text>
              <Text style={styles.vSub}>The exact address is shared once you’re approved.</Text>
            </View>
          </View>
        ) : (
          <View style={styles.venueCol}>
            <View style={styles.venue}>
              <MapPin size={16} color={T1} />
              <View style={{ flex: 1 }}>
                <Text style={styles.vName}>{loc?.venueName || 'Venue TBA'}</Text>
                <Text style={styles.vSub}>{[loc?.address, (loc as any)?.city].filter(Boolean).join(', ')}</Text>
              </View>
            </View>
            {loc?.address || loc?.venueName ? (
              <Pressable
                style={[styles.dirBtn, styles.dirBtnRight]}
                onPress={() => Linking.openURL(`https://maps.google.com/?q=${encodeURIComponent(loc.address || loc.venueName || '')}`)}
              >
                <Navigation size={13} color={ORANGE} />
                <Text style={styles.dirTxt}>Directions</Text>
              </Pressable>
            ) : null}
          </View>
        )}
      </View>

      {/* Featuring editor — opened by a performer card's pencil or "Add a performer". */}
      {edit ? (
        <FeaturingSheet
          visible={featSheet}
          people={edit.people}
          roleLabel={edit.peopleRole}
          onAddPicked={edit.addPersonPicked}
          onAddPlain={edit.addPersonPlain}
          onMarkInvited={edit.markInvitedAt}
          onRemove={edit.removePersonAt}
          onClose={() => setFeatSheet(false)}
        />
      ) : null}
    </View>
  );
}

/* ── Fact cell ── */
function Fact({ label, value, sub, unit, last, onEdit }: { label: string; value: string; sub?: string; unit?: string; last?: boolean; onEdit?: () => void }) {
  return (
    <View style={[styles.fact, last && { borderRightWidth: 0, paddingRight: 0 }, !last && { paddingRight: 14 }]}>
      <View style={styles.factLabelRow}>
        <Text style={styles.factLabel}>{label}</Text>
        {onEdit ? (
          <Pressable onPress={onEdit} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Edit ${label.toLowerCase()}`}>
            <Pencil size={10} color={ORANGE} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>
      <Text style={styles.factVal} numberOfLines={2}>
        {value}{unit ? <Text style={styles.factUnit}> {unit}</Text> : null}
      </Text>
      {sub ? <Text style={styles.factSub} numberOfLines={1}>{sub}</Text> : null}
    </View>
  );
}

/* ── edit-only corner pencil badge on a performer avatar ── */
function FeatPen({ onPress }: { onPress: () => void }) {
  return (
    <Pressable onPress={onPress} hitSlop={8} style={styles.featPen} accessibilityRole="button" accessibilityLabel="Edit featuring">
      <Pencil size={12} color={ORANGE} strokeWidth={2} />
    </Pressable>
  );
}

/* ── Led-by: single-artist row (on-NETSA → avatar + role + Follow; guest → dashed + "Not
   on NETSA yet"). `onEdit` (edit mode) adds the corner pencil → Featuring sheet. ── */
function PersonRow({ p, index, onOpenProfile, onEdit }: { p: FeatPerson; index: number; onOpenProfile?: (id?: string) => void; onEdit?: () => void }) {
  const onNetsa = !!p.userId;
  return (
    <View style={styles.pr}>
      <View style={styles.avtWrap}>
        {p.avatarUrl && onNetsa ? (
          <ExpoImage source={{ uri: p.avatarUrl }} style={styles.avt} />
        ) : (
          <View style={[styles.avt, onNetsa ? { backgroundColor: AVT_COLORS[index % 5] } : styles.avtPlain, { alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={[styles.avtTxt, !onNetsa && { color: T2 }]}>{initials(p.name)}</Text>
          </View>
        )}
        {onEdit ? <FeatPen onPress={onEdit} /> : null}
      </View>
      <View style={styles.pn}>
        <Text style={styles.pnName} numberOfLines={1}>{p.name}</Text>
        <Text style={styles.pnSub} numberOfLines={1}>{onNetsa ? (p.role || '') : 'Not on NETSA yet'}</Text>
      </View>
      {onNetsa ? (
        <Pressable style={styles.followChip} onPress={() => onOpenProfile?.(p.userId)} accessibilityRole="button">
          <UserPlus size={13} color={T0} />
          <Text style={styles.followTxt}>Follow</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ── Led-by: multi-artist card (borderless, small). On-NETSA → avatar + role + Follow;
   guest → dashed + "Invited". `onEdit` adds the corner pencil → Featuring sheet. ── */
function PersonCard({ p, index, onOpenProfile, onEdit }: { p: FeatPerson; index: number; onOpenProfile?: (id?: string) => void; onEdit?: () => void }) {
  const onNetsa = !!p.userId;
  return (
    <View style={styles.pcard}>
      <View style={styles.avtWrap}>
        {p.avatarUrl && onNetsa ? (
          <ExpoImage source={{ uri: p.avatarUrl }} style={styles.avtBig} />
        ) : (
          <View style={[styles.avtBig, onNetsa ? { backgroundColor: AVT_COLORS[index % 5] } : styles.avtPlain, { alignItems: 'center', justifyContent: 'center' }]}>
            <Text style={[styles.avtTxtBig, !onNetsa && { color: T2 }]}>{initials(p.name)}</Text>
          </View>
        )}
        {onEdit ? <FeatPen onPress={onEdit} /> : null}
      </View>
      <Text style={styles.pcName} numberOfLines={1}>{p.name}</Text>
      <Text style={styles.pcRole} numberOfLines={1}>{onNetsa ? (p.role || '') : (p.invited ? 'Invited' : 'Not on NETSA yet')}</Text>
      {onNetsa ? (
        <Pressable style={styles.followChipSm} onPress={() => onOpenProfile?.(p.userId)} accessibilityRole="button">
          <UserPlus size={11} color={T0} />
          <Text style={styles.followTxtSm}>Follow</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/* ── Type-specific details (roles / slots / prizes / films / Bring-Get) ── */
function TypeBlock({ event, edit }: { event: EventDoc; edit?: EventEditController | null }) {
  const [editIncluded, setEditIncluded] = useState(false);
  const [editLineup, setEditLineup] = useState(false);
  const c = event.eventConfig;
  const bring = event.bring?.items ?? [];
  const included = event.included ?? [];
  const prizes = c?.prizes ?? [];
  const lineup = event.lineup ?? [];

  return (
    <>
      {/* What to bring / What's included.
          · view / preview: the two-column YOU BRING | YOU GET grid (unchanged).
          · edit: YOU BRING stays read-only (not editable in P1); What's-included
            becomes its own inline-editable list below. */}
      {edit ? (
        bring.length ? (
          <View style={styles.sec}>
            <SectionLabel>What to bring</SectionLabel>
            <View style={styles.gg}>
              <View style={styles.ggCol}>
                <Text style={styles.ggH}>YOU BRING</Text>
                {bring.map((b, i) => (
                  <View key={`br-${i}`} style={styles.ggLi}><View style={styles.ggDot} /><Text style={styles.ggTxt}>{b}</Text></View>
                ))}
              </View>
            </View>
            {event.bring?.note ? <Text style={[styles.p, { marginTop: 10, fontSize: 13 }]}>{event.bring.note}</Text> : null}
          </View>
        ) : null
      ) : bring.length || included.length ? (
        <View style={styles.sec}>
          <SectionLabel>What to bring</SectionLabel>
          <View style={styles.gg}>
            <View style={styles.ggCol}>
              <Text style={styles.ggH}>YOU BRING</Text>
              {(bring.length ? bring : ['Just yourself']).map((b, i) => (
                <View key={`br-${i}`} style={styles.ggLi}><View style={styles.ggDot} /><Text style={styles.ggTxt}>{b}</Text></View>
              ))}
            </View>
            <View style={[styles.ggCol, styles.ggColGet]}>
              <Text style={[styles.ggH, { color: ORANGE_HI }]}>YOU GET</Text>
              {(included.length ? included : ['Just show up']).map((g, i) => (
                <View key={`gt-${i}`} style={styles.ggLi}><View style={[styles.ggDot, { backgroundColor: ORANGE }]} /><Text style={styles.ggTxt}>{g}</Text></View>
              ))}
            </View>
          </View>
          {event.bring?.note ? <Text style={[styles.p, { marginTop: 10, fontSize: 13 }]}>{event.bring.note}</Text> : null}
        </View>
      ) : null}

      {/* What's included — inline-editable list (edit mode only). */}
      {edit ? (
        <View style={styles.sec}>
          <SectionLabel onEdit={() => setEditIncluded((v) => !v)}>What's included</SectionLabel>
          <EditableList
            items={edit.included}
            onChangeAt={edit.setIncludedAt}
            onRemoveAt={edit.removeIncludedAt}
            onAdd={edit.addIncluded}
            addLabel="Add an item"
            placeholder="Something included"
            prefix="dot"
            editing={editIncluded}
          />
        </View>
      ) : null}

      {prizes.length ? (
        <View style={styles.sec}>
          <SectionLabel>Prizes</SectionLabel>
          {prizes.map((pz, i) => (
            <View key={`pz-${i}`} style={[styles.prize, i === 0 && styles.prizeFirst]}>
              <Text style={[styles.prizePos, i === 0 && { color: GOLD }]}>{pz.position}</Text>
              <Text style={styles.prizeReward}>{pz.reward}</Text>
            </View>
          ))}
          {c?.judgingCriteria?.length ? <Text style={[styles.p, { marginTop: 12 }]}>Judged on: {c.judgingCriteria.join(' · ')}</Text> : null}
          {c?.competitionFormat ? <Text style={[styles.kvV, { marginTop: 8 }]}>{c.competitionFormat}</Text> : null}
        </View>
      ) : null}

      {edit ? (
        <View style={styles.sec}>
          <SectionLabel onEdit={() => setEditLineup((v) => !v)}>Line-up</SectionLabel>
          <EditableList
            items={edit.lineup.map((l) => l.title)}
            onChangeAt={edit.setLineupTitleAt}
            onRemoveAt={edit.removeLineupAt}
            onAdd={edit.addLineup}
            addLabel="Add to the line-up"
            placeholder="What happens"
            prefix="index"
            itemTextStyle={styles.agTitle}
            editing={editLineup}
          />
        </View>
      ) : lineup.length ? (
        <View style={styles.sec}>
          <SectionLabel>Line-up</SectionLabel>
          {lineup.map((l, i) => (
            <View key={`lu-${i}`} style={styles.ag}>
              <Text style={styles.agT}>{l.when || String(i + 1).padStart(2, '0')}</Text>
              <View style={{ flex: 1 }}>
                <Text style={styles.agTitle}>{l.title}</Text>
                {l.detail ? <Text style={styles.agSub}>{l.detail}</Text> : null}
              </View>
            </View>
          ))}
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  slRow: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 12 },
  sl: { fontFamily: MONO_BOLD, fontSize: 10, letterSpacing: 1.5, textTransform: 'uppercase', color: T3 },
  slAside: { marginLeft: 'auto', fontFamily: MONO, fontSize: 10, color: T3, letterSpacing: 0.6 },
  slPen: { marginLeft: 'auto' },
  slPenAfter: { marginLeft: 10 },
  sec: { paddingHorizontal: PAD, paddingTop: 26 },

  facts: { flexDirection: 'row', paddingHorizontal: PAD, paddingTop: 20 },
  fact: { flex: 1, minWidth: 0, borderRightWidth: 1, borderRightColor: HAIR2, paddingLeft: 0 },
  factLabelRow: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 7 },
  factLabel: { fontFamily: MONO, fontSize: 9.5, letterSpacing: 1.4, textTransform: 'uppercase', color: T3 },
  factVal: { fontFamily: OUTFIT_SEMI, fontSize: 12, color: T0, lineHeight: 18 },
  factUnit: { fontFamily: OUTFIT, fontSize: 12, color: T2 },
  factSub: { fontFamily: OUTFIT, fontSize: 12, color: T2, marginTop: 4 },

  meta: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 8,
    paddingTop: 14,
  },
  metaPill: {
    backgroundColor: '#24242E', // A·Minimal chip — lifts off the #121216 canvas
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaPillText: {
    fontFamily: OUTFIT_MED,
    fontSize: 8,
    color: '#ffffff',
  },

  tags: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 7, paddingHorizontal: PAD, paddingTop: 12, marginTop: 20 },
  tagLabel: { fontFamily: MONO_BOLD, fontSize: 10, letterSpacing: 1, color: T3, marginRight: 2 },
  tag: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, borderWidth: 1, borderColor: HAIR2, backgroundColor: SURFACE },
  tagText: { fontFamily: OUTFIT_MED, fontSize: 10, color: T1 },

  aboutHeadRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 },
  aboutH: { fontFamily: SERIF, fontSize: 20, color: T0, letterSpacing: -0.2 },
  p: { fontFamily: OUTFIT, fontSize: 14.5, lineHeight: 24, color: T1 },

  /* Getting-in (price) — edit mode only: a read-only display that taps through to the
     Pricing & discounts sheet in the host zone. */
  priceTap: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  priceCur: { fontFamily: SERIF, fontSize: 26, color: T0 },
  priceVal: { fontFamily: SERIF, fontSize: 26, color: T0 },
  priceUnit: { fontFamily: OUTFIT, fontSize: 13, color: T2, marginLeft: 2 },
  pricePen: { alignSelf: 'center', marginLeft: 8 },

  /* Gallery rail (E·★): unlabelled full-bleed row of 150×112 tiles, tap → viewer. */
  gallerySec: { paddingHorizontal: PAD, paddingTop: 16 },
  gal: { marginHorizontal: -PAD },
  galInner: { paddingHorizontal: PAD, gap: 8 },
  gt: { width: 150, height: 112, borderRadius: 12, borderWidth: 1, borderColor: HAIR2, backgroundColor: SURFACE, overflow: 'hidden' },
  gtPlay: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  gtPlayChip: { width: 34, height: 34, borderRadius: 17, backgroundColor: 'rgba(0,0,0,0.5)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.3)', alignItems: 'center', justifyContent: 'center' },

  pr: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  avt: { width: 42, height: 42, borderRadius: 21, overflow: 'hidden' },
  avtBig: { width: 50, height: 50, borderRadius: 25, overflow: 'hidden', marginBottom: 6 },
  avtPlain: { backgroundColor: 'transparent', borderWidth: 1, borderColor: T3, borderStyle: 'dashed' },
  avtWrap: { position: 'relative' },
  featPen: { position: 'absolute', top: -5, right: -5, width: 22, height: 22, borderRadius: 11, backgroundColor: BG, borderWidth: 1, borderColor: 'rgba(255,107,53,0.30)', alignItems: 'center', justifyContent: 'center' },
  avtTxt: { fontFamily: OUTFIT_BOLD, fontSize: 14, color: '#fff' },
  avtTxtBig: { fontFamily: OUTFIT_BOLD, fontSize: 15, color: '#fff' },
  pn: { flex: 1, minWidth: 0 },
  pnName: { fontFamily: OUTFIT_SEMI, fontSize: 14.5, color: T0 },
  pnSub: { fontFamily: OUTFIT, fontSize: 12, color: T2, marginTop: 1 },
  followChip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 12, paddingVertical: 7, borderRadius: 8, borderWidth: 1, borderColor: HAIR2, backgroundColor: SURFACE },
  followTxt: { fontFamily: OUTFIT_SEMI, fontSize: 12, color: T0 },

  ppl: { gap: 16, paddingTop: 7, paddingBottom: 2, paddingRight: PAD },
  addFeat: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 7, height: 40, borderWidth: 1, borderStyle: 'dashed', borderColor: HAIR2, borderRadius: 11, marginTop: 4 },
  addFeatTxt: { fontFamily: OUTFIT_SEMI, fontSize: 13, color: ORANGE },
  pcard: { width: 100, alignItems: 'center' },
  pcName: { fontFamily: OUTFIT_SEMI, fontSize: 12.5, color: T0, textAlign: 'center' },
  pcRole: { fontFamily: OUTFIT, fontSize: 10.5, color: T2, textAlign: 'center', marginTop: 2 },
  followChipSm: { flexDirection: 'row', alignItems: 'center', gap: 5, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 8, borderWidth: 1, borderColor: HAIR2, backgroundColor: SURFACE, marginTop: 7 },
  followTxtSm: { fontFamily: OUTFIT_SEMI, fontSize: 10.5, color: T0 },

  ag: { flexDirection: 'row', gap: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: HAIR },
  agT: { fontFamily: MONO_BOLD, fontSize: 11, color: ORANGE, letterSpacing: 0.6, width: 52, paddingTop: 2 },
  agTitle: { fontFamily: OUTFIT_MED, fontSize: 14, color: T0 },
  agSub: { fontFamily: OUTFIT, fontSize: 12, color: T2, marginTop: 2, lineHeight: 17 },

  venueCol: { gap: 12 },
  venue: { flexDirection: 'row', gap: 11, alignItems: 'flex-start', padding: 14, borderWidth: 1, borderColor: HAIR2, borderRadius: 14, backgroundColor: SURFACE },
  vName: { fontFamily: OUTFIT_SEMI, fontSize: 14.5, color: T0 },
  vSub: { fontFamily: OUTFIT, fontSize: 12.5, color: T2, lineHeight: 18, marginTop: 2 },
  dirBtn: { flexDirection: 'row', alignItems: 'center', gap: 5, alignSelf: 'flex-start', paddingHorizontal: 12, paddingVertical: 8, borderWidth: 1, borderColor: 'rgba(255,107,53,0.3)', borderRadius: 8 },
  dirBtnRight: { alignSelf: 'flex-end' },
  whereHead: { alignItems: 'flex-end', marginBottom: 6 },
  dirTxt: { fontFamily: OUTFIT_SEMI, fontSize: 12, color: ORANGE },

  kvV: { fontFamily: OUTFIT, fontSize: 13.5, color: T0, lineHeight: 20 },

  role: { padding: 13, borderRadius: 13, borderWidth: 1, borderColor: HAIR2, backgroundColor: SURFACE, marginBottom: 8 },
  roleHead: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 },
  roleName: { fontFamily: SERIF, fontSize: 20, color: T0 },
  roleTag: { borderWidth: 1, borderColor: HAIR2, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  roleTagTxt: { fontFamily: OUTFIT, fontSize: 11, color: T1 },
  roleDesc: { fontFamily: OUTFIT, fontSize: 13, color: T1, lineHeight: 19, marginTop: 6 },

  prize: { flexDirection: 'row', alignItems: 'baseline', gap: 12, padding: 12, borderRadius: 12, borderWidth: 1, borderColor: HAIR2, backgroundColor: SURFACE, marginBottom: 6 },
  prizeFirst: { borderColor: 'rgba(201,169,97,0.4)', backgroundColor: 'rgba(201,169,97,0.07)' },
  prizePos: { fontFamily: MONO_BOLD, fontSize: 10, letterSpacing: 1, textTransform: 'uppercase', color: T2, width: 34 },
  prizeReward: { fontFamily: SERIF, fontSize: 18, color: T0 },

  film: { flexDirection: 'row', gap: 14, paddingVertical: 11, borderTopWidth: 1, borderTopColor: HAIR },
  filmN: { fontFamily: MONO_BOLD, fontSize: 11, color: T3, paddingTop: 4, width: 24 },
  filmTitle: { fontFamily: SERIF, fontSize: 18, color: T0 },
  filmMeta: { fontFamily: OUTFIT, fontSize: 12, color: T2, marginTop: 1 },

  gg: { flexDirection: 'row', borderWidth: 1, borderColor: HAIR2, borderRadius: 14, overflow: 'hidden' },
  ggCol: { flex: 1, minWidth: 0, padding: 14 },
  ggColGet: { borderLeftWidth: 1, borderLeftColor: HAIR2 },
  ggH: { fontFamily: MONO_BOLD, fontSize: 9.5, letterSpacing: 1, color: T3, marginBottom: 11 },
  ggLi: { flexDirection: 'row', gap: 9, paddingVertical: 5 },
  ggDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: T3, marginTop: 7 },
  ggTxt: { fontFamily: OUTFIT, fontSize: 13.5, color: T0, lineHeight: 19, flex: 1 },
});
