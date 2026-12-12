// netsa-mobile/src/components/create/guardrails/__tests__/GuardrailPanel.smoke.test.tsx
import React from 'react';
import { fireEvent, render } from '@testing-library/react-native';
import GuardrailPanel from '../GuardrailPanel';
import type { GuardrailIssue } from '../checks';

describe('GuardrailPanel (readiness checklist)', () => {
  it('shows "All clear" with the caller-supplied passed rows when there are no issues', () => {
    const { getByText } = render(
      <GuardrailPanel
        issues={[]}
        passed={['No safety or legal flags', 'Pay shown upfront', 'Description looks complete']}
      />
    );
    expect(getByText('All clear')).toBeTruthy();
    expect(getByText('No safety or legal flags')).toBeTruthy();
    expect(getByText('3 checks passed')).toBeTruthy();
  });

  it('surfaces blocker + tip messages with a fixes-needed summary', () => {
    const issues: GuardrailIssue[] = [
      { id: 'MODEL_NUDITY_REQUIRED', severity: 'hard', message: 'Nudity required.' },
      { id: 'TBD_PAY', severity: 'soft', message: 'TBD pay discouraged.' },
      { id: 'LOW_PAY_TRANSPARENCY', severity: 'trust', message: 'Low pay transparency.' },
    ];
    const { getByText } = render(
      <GuardrailPanel issues={issues} passed={['Description looks complete']} />
    );
    expect(getByText('1 fix needed')).toBeTruthy();
    expect(getByText('Nudity required.')).toBeTruthy();
    expect(getByText('TBD pay discouraged.')).toBeTruthy();
    expect(getByText('Low pay transparency.')).toBeTruthy();
  });

  it('makes a blocker/tip row tappable to jump to the owning step', () => {
    const onIssuePress = jest.fn();
    const issue: GuardrailIssue = {
      id: 'TBD_PAY',
      severity: 'soft',
      message: 'TBD pay discouraged.',
      field: 'compensation.amount',
    };
    const { getByLabelText } = render(
      <GuardrailPanel issues={[issue]} onIssuePress={onIssuePress} />
    );
    fireEvent.press(getByLabelText('Fix: TBD pay discouraged.'));
    expect(onIssuePress).toHaveBeenCalledWith(expect.objectContaining({ id: 'TBD_PAY' }));
  });
});
