// netsa-mobile/src/components/create/pages/__tests__/Page2Commitment.smoke.test.tsx
import React from 'react';
import { render } from '@testing-library/react-native';
import Page2Commitment, { type Page2Value } from '../Page2Commitment';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }), Link: 'Link' }));

// DatePickerInput pulls in the calendar modal (PNG assets Jest can't parse);
// string-mock it — we assert on the InputGroup labels, not picker internals.
jest.mock('@/components/ui/DatePickerInput', () => ({ DatePickerInput: 'DatePickerInput' }));

const baseValue: Page2Value = {
  startDate: '',
  dateMode: 'range',
  city: '',
  state: 'Maharashtra',
  compensationModel: 'fixed',
  compensationStructure: 'fixed',
  negotiable: false,
};

describe('Page2Commitment', () => {
  it('renders the event-dates + deadline fields + the grouped location card (venue / address / city / state)', () => {
    const { getByText, getByPlaceholderText } = render(
      <Page2Commitment artistTypes={[]} value={baseValue} onChange={jest.fn()} />
    );
    // Event dates (start → end) + the Application deadline now live in this step.
    expect(getByText(/Event dates/i)).toBeTruthy();
    expect(getByText(/Application deadline/i)).toBeTruthy();
    expect(getByText(/Location/)).toBeTruthy();
    expect(getByText('Venue')).toBeTruthy();
    expect(getByText('Address')).toBeTruthy();
    expect(getByText('City')).toBeTruthy();
    expect(getByText('State')).toBeTruthy();
    // City free-text well (grouped card).
    expect(getByPlaceholderText(/Pune/)).toBeTruthy();
  });

  it('reveals language preference chips when performer includes Singer', () => {
    const { getByText, queryByText } = render(
      <Page2Commitment artistTypes={['Singer']} value={baseValue} onChange={jest.fn()} />
    );
    expect(getByText(/Language preference/i)).toBeTruthy();
    // Not shown for non-audience-facing types
    const { queryByText: queryByTextNoLang } = render(
      <Page2Commitment artistTypes={['Photographer']} value={baseValue} onChange={jest.fn()} />
    );
    expect(queryByTextNoLang(/Language preference/i)).toBeNull();
  });
});

describe('moving the start date', () => {
  /** Picks each start date in turn and returns the dates the form ends up with. */
  const moveStart = (dates: Pick<Page2Value, 'startDate' | 'endDate'>, ...picks: string[]) => {
    let value: Page2Value = { ...baseValue, ...dates };
    const ui = render(<Page2Commitment artistTypes={[]} value={value} onChange={(v) => { value = v; }} />);
    for (const pick of picks) {
      ui.UNSAFE_getAllByType('DatePickerInput' as any)[0].props.onChange(new Date(`${pick}T12:00:00.000Z`));
      ui.rerender(<Page2Commitment artistTypes={[]} value={value} onChange={(v) => { value = v; }} />);
    }
    return [value.startDate, value.endDate];
  };

  it('keeps a one-day gig one day, moved later or earlier', () => {
    const oneDay = { startDate: '2027-01-10', endDate: '2027-01-10' }; // how a saved one-day gig loads
    expect(moveStart(oneDay, '2027-01-11')).toEqual(['2027-01-11', '2027-01-11']);
    expect(moveStart(oneDay, '2027-01-08')).toEqual(['2027-01-08', '2027-01-08']);
  });

  it('keeps the length of a longer gig', () => {
    expect(moveStart({ startDate: '2027-01-10', endDate: '2027-01-12' }, '2027-01-30')).toEqual(['2027-01-30', '2027-02-01']);
  });

  it('keeps the length when a date is typed in parts (day first, then month)', () => {
    expect(moveStart({ startDate: '2027-01-10', endDate: '2027-01-12' }, '2027-01-05', '2027-02-05')).toEqual(['2027-02-05', '2027-02-07']);
  });

  it('leaves an empty end date empty', () => {
    expect(moveStart({ startDate: '2027-01-10', endDate: '' }, '2027-01-11')).toEqual(['2027-01-11', '']);
  });

  it('repairs a gig saved with its end before its start', () => {
    expect(moveStart({ startDate: '2027-01-12', endDate: '2027-01-10' }, '2027-01-13')).toEqual(['2027-01-13', '2027-01-13']);
  });
});
