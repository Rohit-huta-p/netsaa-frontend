// netsa-mobile/src/components/create/pages/Page5SafetyReview.tsx
//
// Page 5 of the GigForm v2 flow. Runs hard + soft + trust checks on the
// in-progress form state (memoized), passes the result list to
// GuardrailPanel, and shows an artist-side preview via GigDetails with
// the transformed payload. Publish is disabled while any hard issue is
// unresolved; draft save is always allowed.
//
// Phase 4D — adds a hirer-facing contract preview card between safety
// checks and the artist-side preview. Uses the Phase 4B-Lite primitives
// (`buildFromGig` + `useContractPdf`) so the hirer sees the same PDF
// artists will see at apply time.

import React, { useMemo } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, ActivityIndicator } from 'react-native';
import { ArrowRight } from 'lucide-react-native';
import GuardrailPanel from '../guardrails/GuardrailPanel';
import {
  runHardChecks,
  runSoftChecks,
  runTrustSignals,
  type CheckableFormState,
  type GuardrailIssue,
} from '../guardrails/checks';
import { GigDetails } from '@/components/gigs/GigDetails';

// Map a check's `field` dot-path to the 1-indexed step that owns it, so a
// tapped "Required fix" jumps straight to the right step.
function fieldToPage(field?: string): number {
  if (!field) return 1;
  if (/^(title|artistTypes|eventFunction|headcount)/.test(field)) return 1; // The gig
  if (/^(schedule|location)/.test(field)) return 2; // When & where
  if (/^compensation/.test(field)) return 4; // Compensation
  if (/^(description|applicationDeadline|termsAndConditions|perks|responsibilities)/.test(field)) {
    return 5; // Describe & terms
  }
  return 3; // Who fits (modelDetails, ageRange, heightRequirements, …)
}
// CONTRACTS-DISABLED: Phase 4D contract preview imports retained below for fast revert.
// import { FileText } from 'lucide-react-native';
// import { useContractPdf } from '@/features/contract-pdf/hooks/useContractPdf';
// import { buildFromGig } from '@/features/contract-pdf/utils/buildContractData';

export interface Page5Props {
  formState: CheckableFormState;
  previewGig: any; // transformed payload matching the Gig shape consumed by GigDetails
  isLoading: boolean;
  onDraft: () => void;
  onPublish: () => void;
  /**
   * Phase 4D — hirer's display name passed in from GigFormV2 (sourced from
   * authStore). Surfaced inside the generated contract PDF so the hirer
   * sees their own name on the parties block before publishing.
   */
  hirerName?: string;
  /** Jump to a step (1-indexed) when the hirer taps a required fix. */
  onNavigateToPage?: (page: number) => void;
}

export default function Page5SafetyReview({
  formState,
  previewGig,
  isLoading,
  onDraft,
  onPublish,
  hirerName,
  onNavigateToPage,
}: Page5Props) {
  const { issues, hardCount, passed } = useMemo(() => {
    const all = [
      ...runHardChecks(formState),
      ...runSoftChecks(formState),
      ...runTrustSignals(formState),
    ];

    // Green "passed" rows are derived from the ACTUAL form state, not from the
    // absence of an issue field — so we never claim a dimension cleared when it
    // hasn't (e.g. "Pay shown upfront" must not show while pay is TBD).
    const SAFETY_IDS = new Set([
      'MODEL_NUDITY_REQUIRED',
      'UNPAID_NUDITY',
      'UNDERAGE_ADULT',
      'PRIVATE_VENUE',
    ]);
    const amt = (v: unknown) => {
      const n = parseFloat(String(v ?? ''));
      return Number.isFinite(n) ? n : 0;
    };
    const comp = formState.compensation;
    const payShown =
      comp?.structure !== 'tbd' && (amt(comp?.amount) > 0 || amt(comp?.minAmount) > 0);
    const descOk = !!formState.description && formState.description.trim().length > 0;

    const passedRows: string[] = [];
    if (!all.some((i) => SAFETY_IDS.has(i.id))) passedRows.push('No safety or legal flags');
    if (payShown) passedRows.push('Pay shown upfront');
    if (descOk) passedRows.push('Description looks complete');

    return {
      issues: all,
      hardCount: all.filter((i) => i.severity === 'hard').length,
      passed: passedRows,
    };
  }, [formState]);

  const canPublish = hardCount === 0;

  const handleIssuePress = onNavigateToPage
    ? (issue: GuardrailIssue) => onNavigateToPage(fieldToPage(issue.field))
    : undefined;

  // CONTRACTS-DISABLED: Phase 4D PDF generation hook + derived values
  // retained below (commented) for fast revert.
  /*
  const pdf = useContractPdf();
  const amount = previewGig?.compensation?.amount ?? 0;
  const isAdvance = previewGig?.paymentStructure === 'advance_balance';
  const cancellationWindow = previewGig?.cancellationPolicy ?? '48h';
  const forfeitPct = previewGig?.cancellationForfeitPct ?? 100;
  const clausesCount = (previewGig?.customClauses ?? []).length;
  const negotiable = !!previewGig?.compensation?.negotiable;

  const handleViewContractPdf = async () => {
    try {
      const data = buildFromGig(previewGig ?? {}, {
        hirerName: hirerName && hirerName.trim() ? hirerName : 'You (the hirer)',
        artistName: 'Artist (TBD at hire time)',
      });
      await pdf.generateAndShare(data);
    } catch (err: any) {
      Alert.alert('Could not generate contract', err?.message ?? 'Try again.');
    }
  };
  */

  return (
    <View style={styles.container}>
      {/* Preview first — the artist-side view of the gig. */}
      <Text style={styles.sectionLabel}>Preview · what artists see</Text>
      <View style={styles.previewFrame}>
        <GigDetails gig={previewGig} preview />
      </View>

      {/* Readiness checklist — seal + passed rows + blocker/tip rows. */}
      <Text style={styles.sectionLabel}>Ready to publish</Text>
      <GuardrailPanel issues={issues} passed={passed} onIssuePress={handleIssuePress} />

      {/* CONTRACTS-DISABLED: Phase 4D contract preview hidden until the
          contract artifact is restored. Block + handler retained below
          (commented) for fast revert. */}
      {/*
      <Text style={styles.sectionLabel}>Contract preview</Text>
      <View style={styles.contractCard}>
        <View style={styles.contractHeader}>
          <FileText size={16} color="#FF6B35" />
          <Text style={styles.contractTitle}>What artists will sign</Text>
        </View>
        <Text style={styles.contractSubtitle}>
          When an artist applies, they see this same contract. Open the full PDF to review before publishing.
        </Text>

        <View style={styles.contractGrid}>
          <View style={styles.contractCell}>
            <Text style={styles.contractCellLabel}>Pay</Text>
            <Text style={styles.contractCellValue}>
              ₹{amount.toLocaleString('en-IN')}
            </Text>
            <Text style={styles.contractCellSub}>
              {isAdvance ? '30/70 advance' : 'Full upfront'}
            </Text>
          </View>
          <View style={styles.contractCell}>
            <Text style={styles.contractCellLabel}>Cancellation</Text>
            <Text style={styles.contractCellValue}>{cancellationWindow}</Text>
            <Text style={styles.contractCellSub}>
              {forfeitPct}% forfeit if within
            </Text>
          </View>
          <View style={styles.contractCell}>
            <Text style={styles.contractCellLabel}>Clauses</Text>
            <Text style={styles.contractCellValue}>
              {clausesCount === 0 ? 'None' : `${clausesCount} added`}
            </Text>
          </View>
          <View style={styles.contractCell}>
            <Text style={styles.contractCellLabel}>Negotiable</Text>
            <Text style={styles.contractCellValue}>
              {negotiable ? 'Yes' : 'No'}
            </Text>
          </View>
        </View>

        <TouchableOpacity
          onPress={handleViewContractPdf}
          disabled={pdf.isGenerating}
          accessibilityRole="button"
          accessibilityLabel="View full contract as PDF"
          style={styles.contractPdfBtn}
        >
          {pdf.isGenerating ? (
            <ActivityIndicator size="small" color="#FF6B35" />
          ) : (
            <FileText size={14} color="#FF6B35" />
          )}
          <Text style={styles.contractPdfBtnText}>
            {pdf.isGenerating ? 'Generating…' : 'View full contract PDF'}
          </Text>
        </TouchableOpacity>
      </View>
      */}

      {/* Footer — Publish hero on top, Save-draft link beneath (column). */}
      <View style={styles.footerPub}>
        <TouchableOpacity
          style={[styles.pubBtn, !canPublish && styles.pubBtnDisabled]}
          onPress={canPublish ? onPublish : undefined}
          disabled={!canPublish || isLoading}
          accessibilityRole="button"
          accessibilityLabel="Publish"
          accessibilityState={{ disabled: !canPublish || isLoading }}
        >
          {isLoading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <>
              <Text style={styles.pubLabel}>Publish gig</Text>
              <ArrowRight size={17} color="#FFFFFF" />
            </>
          )}
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.draftLinkBtn}
          onPress={onDraft}
          disabled={isLoading}
          accessibilityRole="button"
          accessibilityLabel="Save draft"
        >
          <Text style={styles.draftLink}>Save as draft</Text>
        </TouchableOpacity>
      </View>
      {!canPublish && (
        <Text style={styles.blockText}>Resolve required fixes above before publishing.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  sectionLabel: {
    fontFamily: 'Outfit-SemiBold',
    fontSize: 12,
    color: '#A1A1AA',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginTop: 8,
  },
  previewFrame: {
    backgroundColor: '#0A0A0E', // deliberate darker artist-preview frame (mockup .previewCard)
    borderRadius: 16,
    padding: 0,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    overflow: 'hidden',
    minHeight: 300,
  },
  // Phase 4D — Contract preview card. Mirrors the GigApplyModal Phase 4C
  // card (rounded dark surface, orange accent, dashed PDF button) so both
  // sides of the contract-first loop feel like the same artifact.
  contractCard: {
    backgroundColor: '#0F0F16',
    borderWidth: 1,
    borderColor: '#1F1F23',
    borderRadius: 16,
    padding: 16,
  },
  contractHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  contractTitle: {
    color: '#F3EFE8',
    fontFamily: 'DMSerifDisplay_400Regular',
    fontSize: 18,
    letterSpacing: -0.2,
  },
  contractSubtitle: {
    color: '#B8B1A6',
    fontSize: 12,
    lineHeight: 18,
    marginBottom: 14,
  },
  contractGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginBottom: 14,
  },
  contractCell: {
    width: '50%',
    paddingVertical: 8,
  },
  contractCellLabel: {
    color: '#6B6878',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 1.5,
    textTransform: 'uppercase',
  },
  contractCellValue: {
    color: '#F3EFE8',
    fontSize: 14,
    fontWeight: '700',
    marginTop: 4,
  },
  contractCellSub: {
    color: '#6B6878',
    fontSize: 11,
    marginTop: 2,
  },
  contractPdfBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(255,107,53,0.40)',
    backgroundColor: 'rgba(255,107,53,0.06)',
  },
  contractPdfBtnText: {
    color: '#FF6B35',
    fontSize: 13,
    fontWeight: '700',
  },
  // Step 6 footer — Publish hero + Save-draft link, stacked (mockup .footerPub).
  footerPub: { marginTop: 18 },
  pubBtn: {
    height: 52,
    borderRadius: 14,
    backgroundColor: '#FF6B35',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
    shadowColor: '#FF6B35',
    shadowOpacity: 0.22,
    shadowRadius: 20,
    shadowOffset: { width: 0, height: 6 },
    elevation: 6,
  },
  pubBtnDisabled: { backgroundColor: '#52525B', opacity: 0.6, shadowOpacity: 0, elevation: 0 },
  pubLabel: { fontFamily: 'Outfit-Black', fontSize: 15, color: '#FFFFFF', letterSpacing: 0.3 },
  draftLinkBtn: { paddingVertical: 13, alignItems: 'center' },
  draftLink: { fontFamily: 'Outfit-SemiBold', fontSize: 13.5, color: '#B6B6C0' },
  blockText: {
    fontFamily: 'Outfit-Regular',
    fontSize: 12,
    color: '#F59E0B',
    textAlign: 'center',
    marginTop: -4,
  },
});
