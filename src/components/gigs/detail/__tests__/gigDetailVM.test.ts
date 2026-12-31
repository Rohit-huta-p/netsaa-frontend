// Core mapping logic for the A·Minimal gig detail — locks the audit fixes:
// slots from headcount, schedule range + specific dates, real verified, and
// pay framed as a plain fact (no take-home / fee math).

import { buildGigDetailVM } from '../gigDetailVM';

const base = {
  _id: 'g1',
  title: 'Contemporary fusion duo',
  organizerSnapshot: { displayName: 'Aditi Rao', organizationName: 'Rhythm House Events', rating: 4.9, gigsHosted: 41, avgReplyMinutes: 120, isVerified: true },
  location: { city: 'Pune', state: 'MH', venueName: 'The Westin' },
  artistTypes: ['Dancer'],
  headcount: 2,
  schedule: { startDate: '2026-05-12', endDate: '2026-05-13', dateMode: 'range' },
  compensation: { amount: 18000, currency: 'INR', negotiable: true, model: 'fixed', perks: ['Travel', 'Meals'] },
  stats: { applications: 14 },
  applicationDeadline: null,
  viewerContext: { saved: true },
};

describe('buildGigDetailVM', () => {
  it('maps a fixed-pay range-date duo gig', () => {
    const vm = buildGigDetailVM(base);
    expect(vm.title).toBe('Contemporary fusion duo');
    expect(vm.producerLine).toBe('Rhythm House Events · Pune, MH');
    expect(vm.saved).toBe(true);
    expect(vm.appliedCount).toBe(14);

    // pay = a fact, no take-home
    expect(vm.pay).toEqual({ amount: '₹18,000', unit: 'per performer', negotiable: true, tbd: false });
    expect(vm.facts[0]).toEqual({ k: 'Pay', v: '₹18,000', sub: 'per performer' });

    // slots from headcount
    expect(vm.facts[3]).toEqual({ k: 'Slots', v: '2', sub: 'a duo' });

    // date range (not start-only)
    expect(vm.facts[1].k).toBe('When');
    expect(vm.facts[1].sub).toBe('12 May–13 May');

    // real producer stats
    expect(vm.producer).toMatchObject({ ratingLabel: '4.9', gigsHosted: 41, replyLabel: '~2h', isVerified: true });

    // nothing in the VM exposes fee / take-home math
    expect(JSON.stringify(vm)).not.toMatch(/88%|take-?home|15,840/i);
  });

  it('formats a pay range', () => {
    const vm = buildGigDetailVM({ ...base, compensation: { minAmount: 15000, maxAmount: 20000, currency: 'INR', model: 'fixed' } });
    expect(vm.pay.amount).toBe('₹15,000–20,000');
    expect(vm.pay.tbd).toBe(false);
  });

  it('falls back to "To be discussed" with no amount', () => {
    const vm = buildGigDetailVM({ ...base, compensation: { currency: 'INR', model: 'fixed' } });
    expect(vm.pay.tbd).toBe(true);
    expect(vm.facts[0]).toEqual({ k: 'Pay', v: 'TBD' });
  });

  it('renders specific dates (dateMode = dates)', () => {
    const vm = buildGigDetailVM({ ...base, schedule: { dateMode: 'dates', dates: ['2026-04-11', '2026-04-05', '2026-04-10'] } });
    expect(vm.facts[1].v).toBe('3 dates');
    expect(vm.facts[1].sub).toContain('+1'); // first two shown, +1 more
    expect(vm.facts[1].sub).toContain('05 Apr'.replace('05', '5')); // "5 Apr"
  });

  it('slots fall back to maxApplications, then Open', () => {
    expect(buildGigDetailVM({ ...base, headcount: undefined, maxApplications: 5 }).facts[3]).toEqual({ k: 'Slots', v: '5', sub: '5 performers' });
    expect(buildGigDetailVM({ ...base, headcount: undefined, maxApplications: undefined }).facts[3]).toEqual({ k: 'Slots', v: 'Open' });
  });

  it('gates verified + rating on real data', () => {
    const vm = buildGigDetailVM({ ...base, organizerSnapshot: { displayName: 'X', rating: 0, isVerified: false } });
    expect(vm.producer.isVerified).toBe(false);
    expect(vm.producer.ratingLabel).toBeNull();
    expect(vm.producer.gigsHosted).toBeNull();
  });

  it('computes a deadline label', () => {
    // Pin the clock to an instant that is mid-day on the 19th in UTC, IST and US
    // Pacific alike, so the per-viewer-local day math is deterministic in CI.
    jest.useFakeTimers().setSystemTime(new Date('2026-11-19T13:00:00.000Z'));
    const label = (iso: string) =>
      buildGigDetailVM({ ...base, applicationDeadline: iso }).deadlineLabel;
    expect(label('2026-11-25T12:00:00.000Z')).toBe('Closes in 6 days');
    expect(label('2026-11-16T12:00:00.000Z')).toBe('Closed');
    // A deadline earlier *today* is still open through the end of the day.
    expect(label('2026-11-19T12:00:00.000Z')).toBe('Closes today');
    jest.useRealTimers();
  });
});

describe('what a model gig tells the artist', () => {
  const model = (modelDetails?: object, artistTypes = ['Model']) => buildGigDetailVM({ ...base, artistTypes, modelDetails }).shoot;

  it('leads with the nudity level, what it means, and that the gig is 18+', () => {
    const rows = model({ nudityLevel: 'Partial', shootType: 'Editorial', wardrobeNotes: ' Own shoes ', usageRights: ['Print', 'Social'], releaseRequired: true });
    expect(rows[0]).toEqual({ k: 'Nudity', v: 'Partial · 18+ only', sub: 'Exposed skin beyond swimwear but covering primary areas.' });
    expect(rows.slice(1)).toEqual([
      { k: 'Shoot type', v: 'Editorial' },
      { k: 'Wardrobe', v: 'Own shoes' },
      { k: 'Usage rights', v: 'Print, Social' },
      { k: 'Model release', v: 'Required' },
    ]);
  });

  it('does not call a gig with no nudity 18+', () => {
    expect(model({ nudityLevel: 'None' })[0].v).toBe('None');
  });

  it('says so when the level was never given, instead of hiding the row', () => {
    expect(model()).toEqual([{ k: 'Nudity', v: 'Not stated', sub: 'Ask in Discussion before you apply.' }]);
  });

  it('stays empty for other gigs, unless one carries a level that makes it 18+', () => {
    expect(model({}, ['Dancer'])).toEqual([]);
    expect(model({ nudityLevel: 'None' }, ['Dancer'])).toEqual([]);
    expect(model({ nudityLevel: 'Nude' }, ['Dancer'])[0].v).toBe('Nude · 18+ only');
  });
});
