// Canonical Creative Lead org-type taxonomy — the single source of truth.
// Values are what the backend stores; labels and examples are display-only.
// Venue / Brand / Corporate are CLIENT types, deliberately excluded.
export const CL_ORG_TYPES = [
    { value: 'individual',           label: 'Solo professional', examples: 'Choreographer, casting director, organiser' },
    { value: 'production_company',   label: 'Company',           examples: 'Event company, production house, agency' },
    { value: 'performing_arts_group',label: 'Arts group',        examples: 'Dance crew, theatre troupe, band' },
    { value: 'academy',              label: 'Academy',           examples: 'Dance school, acting studio, institute' },
] as const;

export type CLOrgTypeValue = (typeof CL_ORG_TYPES)[number]['value'];

/**
 * Stored organizerTypeCategory values the CL pickers don't offer. The backend enum
 * retains them; they are mapped forward here so a stored doc still shows a CL label
 * and preselects the right option.
 */
export const LEGACY_ORG_TYPE_MAP: Record<string, CLOrgTypeValue> = {
    agency:              'production_company', // still a live Client type, never rewrite it for clients
    college:             'academy',
    institution:         'academy',
    registered_business: 'production_company',
    corporate:           'production_company',
    brand:               'production_company',
    company:             'production_company',
    venue:               'production_company', // 'venue' is really a Client type; closest CL fallback for legacy data
};

/** Fold a stored value (canonical or legacy) to a canonical CL type; '' if unmappable. */
export function normalizeOrgType(value: string | undefined): CLOrgTypeValue | '' {
    if (!value) return '';
    if (CL_ORG_TYPES.some(t => t.value === value)) return value as CLOrgTypeValue;
    return LEGACY_ORG_TYPE_MAP[value] ?? '';
}

export function orgTypeLabel(value: string | undefined): string {
    const norm = normalizeOrgType(value);
    if (norm) return CL_ORG_TYPES.find(t => t.value === norm)!.label;
    return value ?? ''; // unknown/foreign value — show raw (rare)
}
