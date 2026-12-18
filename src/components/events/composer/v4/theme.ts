/** v4 composer theme — the A·Minimal #121216 layered-surface system, matching the
 *  gig create-flow (src/constants/formTokens.ts). A monotonic elevation ladder:
 *  canvas #121216 < chip/recessed #17171C < card/menu/sheet #1C1C23 < input well #212129.
 *  Orange (#FF6B35) is the ONLY accent. (The composer keeps its own tokens rather than
 *  importing formTokens — the two systems share the palette but stay decoupled.) */
export const C = {
  bg: '#121216',      // canvas / page background (furthest back)
  header: '#121216',  // header strip (= canvas, A·Minimal)
  sheet: '#1C1C23',   // bottom sheets (leave sheet) — lifted over the scrim
  card: '#1C1C23',    // section / block cards, floating menus
  card2: '#17171C',   // chips, recessed selects, dropdown-over-field panels
  well: '#212129',    // input wells + image/avatar placeholders (most lifted)
  border: 'rgba(255,255,255,0.08)',
  border2: 'rgba(255,255,255,0.12)',
  t1: '#FFFFFF',
  t2: '#F2F2F5',
  t3: '#E4E4EA',
  t4: '#C9C9D2',
  dim: '#8B8B99',
  dim2: '#6B6B77',
  orange: '#FF6B35',
  orangeSoft: 'rgba(255,107,53,0.16)',
  orangeBorder: 'rgba(255,107,53,0.5)',
  orangeInk: '#FFB08F',
  green: '#86EFAC',
  greenSoft: 'rgba(34,197,94,0.14)',
  amber: '#FCD34D',
  amberSoft: 'rgba(251,191,36,0.08)',
  amberBorder: 'rgba(251,191,36,0.28)',
  info: '#BAE6FD',
  infoSoft: 'rgba(56,189,248,0.07)',
  infoBorder: 'rgba(56,189,248,0.26)',
  red: '#FCA5A5',
} as const;

export const F = {
  label: 'Outfit-Bold',
  labelHeavy: 'Outfit-ExtraBold',
  body: 'Outfit-Regular',
  medium: 'Outfit-Medium',
  semibold: 'Outfit-SemiBold',
  bold: 'Outfit-Bold',
  serif: 'DMSerifDisplay_400Regular',
  mono: 'SpaceMono-Regular',
  monoBold: 'SpaceMono-Bold',
} as const;

export const R = { sm: 8, md: 11, lg: 13, xl: 16, pill: 999 } as const;
export const SP = { xs: 4, sm: 7, md: 11, lg: 15, xl: 18 } as const;
