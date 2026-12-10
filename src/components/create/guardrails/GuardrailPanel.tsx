// netsa-mobile/src/components/create/guardrails/GuardrailPanel.tsx
//
// Step 6 "Ready to publish" readiness checklist (gigform-v2 finalized mockup,
// the `.chk` card). Derives everything from the aggregated guardrail issues:
//   - a seal + summary ("All clear" / "N fixes needed", counts),
//   - blocker rows (hard issues, red) at the top — must-fix,
//   - green "passed" rows for the standing dimensions that cleared,
//   - amber "tip" rows (soft + trust issues) at the bottom.
// Blocker and tip rows keep the jump-to-step affordance via `onIssuePress`.

import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { Check, AlertCircle, AlertTriangle, ChevronRight } from 'lucide-react-native';
import type { GuardrailIssue } from './checks';

export interface GuardrailPanelProps {
  issues: GuardrailIssue[];
  /** Jump to the step owning `field`. Only issues with a `field` are tappable. */
  onIssuePress?: (issue: GuardrailIssue) => void;
}

const GREEN = '#34D399';
const AMBER = '#F59E0B';
const RED = '#EF4444';

export default function GuardrailPanel({ issues, onIssuePress }: GuardrailPanelProps) {
  const blockers = issues.filter((i) => i.severity === 'hard');
  const tips = issues.filter((i) => i.severity !== 'hard'); // soft + trust

  // Standing readiness dimensions — shown as green "passed" rows when no issue
  // touches them (mirrors the mockup's three green rows).
  const passed: string[] = [];
  if (blockers.length === 0) passed.push('No safety or legal flags');
  if (!issues.some((i) => i.field?.startsWith('compensation'))) passed.push('Pay shown upfront');
  if (!issues.some((i) => i.field?.startsWith('description'))) passed.push('Description looks complete');

  const clear = blockers.length === 0;
  const title = clear ? 'All clear' : `${blockers.length} ${blockers.length === 1 ? 'fix' : 'fixes'} needed`;
  const summaryParts = [`${passed.length} ${passed.length === 1 ? 'check' : 'checks'} passed`];
  if (tips.length) summaryParts.push(`${tips.length} ${tips.length === 1 ? 'tip' : 'tips'}`);

  // A blocker/tip row: icon + message, tappable (chevron) when it can jump.
  const issueRow = (issue: GuardrailIssue, tone: 'hard' | 'soft') => {
    const color = tone === 'hard' ? RED : AMBER;
    const Icon = tone === 'hard' ? AlertCircle : AlertTriangle;
    const tappable = !!onIssuePress && !!issue.field;
    const body = (
      <>
        <Icon size={17} color={color} />
        <Text style={[styles.rowLbl, tone === 'soft' && styles.rowLblTip]}>{issue.message}</Text>
        {tappable && <ChevronRight size={16} color={color} />}
      </>
    );
    if (tappable) {
      return (
        <TouchableOpacity
          key={issue.id}
          style={styles.row}
          onPress={() => onIssuePress!(issue)}
          accessibilityRole="button"
          accessibilityLabel={`Fix: ${issue.message}`}
        >
          {body}
        </TouchableOpacity>
      );
    }
    return (
      <View key={issue.id} style={styles.row}>
        {body}
      </View>
    );
  };

  return (
    <View style={styles.card} accessibilityLabel="Readiness checklist">
      <View style={styles.top}>
        <View style={[styles.seal, !clear && styles.sealWarn]}>
          {clear ? <Check size={17} color={GREEN} /> : <AlertCircle size={17} color={RED} />}
        </View>
        <View style={styles.topText}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.sub}>{summaryParts.join(' · ')}</Text>
        </View>
      </View>

      <View style={styles.div} />

      {blockers.map((i) => issueRow(i, 'hard'))}
      {passed.map((label, idx) => (
        <View key={`passed-${idx}`} style={styles.row}>
          <Check size={17} color={GREEN} />
          <Text style={styles.rowLbl}>{label}</Text>
        </View>
      ))}
      {tips.map((i) => issueRow(i, 'soft'))}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: '#1C1C23',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    borderRadius: 16,
    padding: 16,
  },
  top: { flexDirection: 'row', alignItems: 'center', gap: 11 },
  seal: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(52,211,153,0.13)',
  },
  sealWarn: { backgroundColor: 'rgba(239,68,68,0.13)' },
  topText: { flex: 1 },
  title: { fontFamily: 'Outfit-Bold', fontSize: 15.5, color: '#F2F2F4', letterSpacing: -0.2 },
  sub: { fontFamily: 'Outfit-Regular', fontSize: 12, color: '#8B8B99', marginTop: 1 },
  div: { height: 1, backgroundColor: 'rgba(255,255,255,0.08)', marginTop: 13, marginBottom: 3 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 11, paddingVertical: 9 },
  rowLbl: { flex: 1, fontFamily: 'Outfit-Regular', fontSize: 13.5, color: '#C4C4CE', lineHeight: 18 },
  rowLblTip: { color: '#E6C790' },
});
