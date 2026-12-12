/**
 * WhereMap — the map-led "Where" card for event detail (attendee view + edit-in-preview).
 *
 * A DETERMINISTIC faux map drawn with react-native-svg: stylised monochrome streets +
 * blocks, identical on web / iOS / Android, needing no map key, coordinates or network.
 * It is decorative — the real information is the venue name + area in the scrim and the
 * Directions deep-link. Two states:
 *   physical → map + orange pin + glow + scrim (name / area) + round Directions
 *   hidden   → map + approx-area glow (NO pin) + "Approx. area" lock tag + scrim; NO Directions
 *
 * Privacy: the faux map never plots a real location, and the hidden state renders no
 * venue name, no exact address and no Directions — so nothing leaks before approval.
 *
 * Online is NOT rendered here — the Where block keeps the existing card for online.
 * Presentational only: plain props + optional `onEdit` / `onDirections`, no store/edit
 * imports, so it lifts onto `main` as one new file + one block swap.
 */
import React from 'react';
import { View, Text, StyleSheet, Pressable } from 'react-native';
import Svg, { Rect, G, Line, Path, Circle, Ellipse, Defs, RadialGradient, Stop } from 'react-native-svg';
import { LinearGradient } from 'expo-linear-gradient';
import { Navigation, Lock, Pencil } from 'lucide-react-native';

const ORANGE = '#FF6B35';
const INK = '#190B05';
const HAIR = 'rgba(255,255,255,0.08)';
const ORANGE_LINE = 'rgba(255,107,53,0.30)';
const T0 = '#F3EFE8';
const T1 = '#C9C4BC';
const T2 = '#8C857B';
const OUTFIT = 'Outfit-Regular';
const OUTFIT_SEMI = 'Outfit-SemiBold';

const VB_W = 382;
const VB_H = 168;

/** The faux map: 6 blocks, a street grid and one diagonal — all deterministic. */
function FauxMap() {
  const h = VB_H;
  return (
    <Svg width="100%" height="100%" viewBox={`0 0 ${VB_W} ${h}`} preserveAspectRatio="xMidYMid slice">
      <Rect width={VB_W} height={h} fill="#0e0e13" />
      <G fill="#17171d">
        <Rect x={16} y={14} width={86} height={Math.round(h * 0.32)} rx={4} />
        <Rect x={122} y={8} width={70} height={Math.round(h * 0.26)} rx={4} />
        <Rect x={210} y={16} width={58} height={Math.round(h * 0.44)} rx={4} />
        <Rect x={286} y={10} width={82} height={Math.round(h * 0.3)} rx={4} />
        <Rect x={28} y={Math.round(h * 0.58)} width={120} height={Math.round(h * 0.34)} rx={4} />
        <Rect x={250} y={Math.round(h * 0.62)} width={116} height={Math.round(h * 0.3)} rx={4} />
      </G>
      <G stroke="rgba(255,255,255,0.055)" strokeWidth={2}>
        <Line x1={112} y1={0} x2={112} y2={h} />
        <Line x1={200} y1={0} x2={200} y2={h} />
        <Line x1={276} y1={0} x2={276} y2={h} />
        <Line x1={0} y1={Math.round(h * 0.5)} x2={VB_W} y2={Math.round(h * 0.5)} />
        <Line x1={0} y1={Math.round(h * 0.86)} x2={VB_W} y2={Math.round(h * 0.86)} />
      </G>
      <Line x1={-10} y1={h} x2={300} y2={-12} stroke="rgba(255,255,255,0.085)" strokeWidth={3} />
    </Svg>
  );
}

/** Orange teardrop pin + a static soft glow (the mockup pulses; we keep it still for
 *  reduced-motion and simplicity). Positioned so its tip sits at the map centre. */
function Pin() {
  return (
    <Svg width={40} height={44} viewBox="0 0 40 44" style={st.pin} pointerEvents="none">
      <Defs>
        <RadialGradient id="wheremap-pin-glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={ORANGE} stopOpacity={0.45} />
          <Stop offset="68%" stopColor={ORANGE} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={20} cy={30} r={17} fill="url(#wheremap-pin-glow)" />
      <G transform="translate(8,1)">
        <Ellipse cx={12} cy={30} rx={5} ry={2} fill="rgba(0,0,0,0.45)" />
        <Path d="M12 1C6.8 1 2.5 5.3 2.5 10.5c0 6.6 9.5 18 9.5 18s9.5-11.4 9.5-18C21.5 5.3 17.2 1 12 1z" fill={ORANGE} stroke="#1a0d06" strokeWidth={1} />
        <Circle cx={12} cy={10.5} r={3.4} fill={INK} />
      </G>
    </Svg>
  );
}

/** Approximate-area glow (hidden address): a soft orange radial + dashed ring, no pin. */
function ApproxGlow() {
  return (
    <Svg width={120} height={120} viewBox="0 0 120 120" style={st.approx} pointerEvents="none">
      <Defs>
        <RadialGradient id="wheremap-approx-glow" cx="50%" cy="50%" r="50%">
          <Stop offset="0%" stopColor={ORANGE} stopOpacity={0.18} />
          <Stop offset="60%" stopColor={ORANGE} stopOpacity={0.05} />
          <Stop offset="72%" stopColor={ORANGE} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Circle cx={60} cy={60} r={60} fill="url(#wheremap-approx-glow)" />
      <Circle cx={60} cy={60} r={59} fill="none" stroke={ORANGE_LINE} strokeWidth={1} strokeDasharray="4 4" />
    </Svg>
  );
}

export default function WhereMap({ venueName, address, city, hideAddress, onEdit, onDirections }: {
  venueName?: string;
  address?: string;
  city?: string;
  hideAddress?: boolean;
  /** Edit-in-preview only: overlays an edit pencil on the map. */
  onEdit?: () => void;
  /** Open directions. Caller passes it only when allowed (physical + has an address);
   *  hidden never shows Directions regardless. */
  onDirections?: () => void;
}) {
  const area = [address, city].filter(Boolean).join(', ');
  return (
    <View style={st.card}>
      <FauxMap />

      {hideAddress ? <ApproxGlow /> : <Pin />}

      {onEdit ? (
        <Pressable onPress={onEdit} hitSlop={8} style={st.pen} accessibilityRole="button" accessibilityLabel="Edit location">
          <Pencil size={13} color={ORANGE} strokeWidth={2} />
        </Pressable>
      ) : null}

      {hideAddress ? (
        <View style={st.tag}>
          <Lock size={11} color={T2} strokeWidth={2} />
          <Text style={st.tagTxt}>Approx. area</Text>
        </View>
      ) : null}

      <LinearGradient
        colors={['transparent', 'rgba(10,10,14,0.55)', 'rgba(10,10,14,0.92)']}
        locations={[0, 0.45, 0.92]}
        style={st.scrim}
      >
        <View style={st.scrimText}>
          <Text style={st.vName} numberOfLines={1}>
            {hideAddress ? (city || 'Area shared on approval') : (venueName || 'Venue TBA')}
          </Text>
          <Text style={st.vSub} numberOfLines={2}>
            {hideAddress ? 'Exact address shared once you’re approved.' : area}
          </Text>
        </View>
        {!hideAddress && onDirections ? (
          <Pressable onPress={onDirections} style={st.dir} accessibilityRole="button" accessibilityLabel="Directions">
            <Navigation size={17} color={INK} strokeWidth={2.2} />
          </Pressable>
        ) : null}
      </LinearGradient>
    </View>
  );
}

const st = StyleSheet.create({
  card: { position: 'relative', width: '100%', aspectRatio: VB_W / VB_H, borderRadius: 16, borderWidth: 1, borderColor: HAIR, overflow: 'hidden', backgroundColor: '#0e0e13' },
  pin: { position: 'absolute', top: '50%', left: '50%', transform: [{ translateX: -20 }, { translateY: -30 }] },
  approx: { position: 'absolute', top: '46%', left: '50%', transform: [{ translateX: -60 }, { translateY: -60 }] },
  pen: { position: 'absolute', top: 10, left: 11, width: 28, height: 28, borderRadius: 8, backgroundColor: 'rgba(10,10,14,0.82)', borderWidth: 1, borderColor: ORANGE_LINE, alignItems: 'center', justifyContent: 'center', zIndex: 2 },
  tag: { position: 'absolute', top: 11, right: 11, flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: 'rgba(10,10,14,0.8)', borderWidth: 1, borderColor: HAIR, borderRadius: 8, paddingHorizontal: 8, paddingVertical: 4 },
  tagTxt: { fontFamily: OUTFIT, fontSize: 10.5, color: T1 },
  scrim: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'flex-end', gap: 10, paddingTop: 34, paddingHorizontal: 14, paddingBottom: 13 },
  scrimText: { flex: 1, minWidth: 0 },
  vName: { fontFamily: OUTFIT_SEMI, fontSize: 15, color: T0 },
  vSub: { fontFamily: OUTFIT, fontSize: 12.5, color: T1, lineHeight: 18, marginTop: 2 },
  dir: { width: 40, height: 40, borderRadius: 20, backgroundColor: ORANGE, alignItems: 'center', justifyContent: 'center', shadowColor: ORANGE, shadowOffset: { width: 0, height: 6 }, shadowOpacity: 0.5, shadowRadius: 9, elevation: 6 },
});
