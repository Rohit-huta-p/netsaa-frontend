// Artist-side gig detail honouring the comment deep link:
//   /gigs/<id>?tab=discussion&commentId=<id>
// opens straight on the Discussion tab and — once the thread reports where the
// comment is — scrolls the page's single ScrollView to it. (`tab` used to be declared
// on GigDetails and silently ignored.)
import React from 'react';
import { ScrollView } from 'react-native';
import { render, fireEvent, act, waitFor } from '@testing-library/react-native';

let mockDiscussionProps: any = null;
let mockDiscussionMounts = 0;
jest.mock('@/components/common/DiscussionTab', () => ({
  __esModule: true,
  default: (props: any) => {
    mockDiscussionProps = props;
    const React = require('react');
    React.useEffect(() => { mockDiscussionMounts += 1; }, []);
    return null;
  },
}));

jest.mock('@/hooks/useGigActions', () => ({
  useGigActions: () => ({
    hasApplied: false,
    isSaved: false,
    applyModalVisible: false, setApplyModalVisible: jest.fn(),
    authGateVisible: false, setAuthGateVisible: jest.fn(),
    authGateContext: { contextLabel: '', resourceId: '', returnPath: '' }, authGateActionType: 'apply',
    shareSheetVisible: false, setShareSheetVisible: jest.fn(),
    profileMinGateVisible: false, setProfileMinGateVisible: jest.fn(),
    handleApply: jest.fn(), handleShare: jest.fn(), handleSave: jest.fn(),
    isDeadlinePassed: false,
  }),
}));
jest.mock('../GigApplyModal', () => ({ GigApplyModal: () => null }));
jest.mock('@/components/auth/AuthGateSheet', () => ({ AuthGateSheet: () => null }));
jest.mock('../ProfileMinimumGateSheet', () => ({ ProfileMinimumGateSheet: () => null }));
jest.mock('../../common/ShareBottomSheet', () => ({ ShareBottomSheet: () => null }));
jest.mock('@/stores/pendingAuthActionStore', () => ({
  usePendingAuthActionStore: { getState: () => ({ pendingIntent: null, clearPendingIntent: jest.fn() }) },
}));

import { GigDetails } from '../GigDetails';

const gig = {
  _id: 'g1',
  title: 'Contemporary fusion duo',
  organizerId: 'prod1',
  organizerSnapshot: { displayName: 'Aditi Rao', organizationName: 'Rhythm House Events', rating: 4.9, gigsHosted: 41, isVerified: true },
  location: { city: 'Pune', state: 'MH' },
  artistTypes: ['Dancer'],
  headcount: 2,
  schedule: { startDate: '2026-05-12', endDate: '2026-05-13' },
  compensation: { amount: 18000, currency: 'INR', negotiable: true, model: 'fixed' },
  stats: { applications: 14 },
  applicationDeadline: new Date(Date.now() + 6 * 864e5).toISOString(),
  viewerContext: { saved: false },
};

const scrollTo = () => (ScrollView.prototype as any).scrollTo as jest.Mock;
const at = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 390, height: 600 } } });

describe('GigDetails — comment deep link', () => {
  beforeEach(() => {
    mockDiscussionProps = null;
    mockDiscussionMounts = 0;
    scrollTo().mockClear();
  });

  it('opens on Details by default — Discussion is not even mounted', () => {
    const { getByRole, queryByTestId } = render(<GigDetails gig={gig} />);
    expect(getByRole('tab', { name: 'Details', selected: true })).toBeTruthy();
    expect(mockDiscussionProps).toBeNull();
    expect(queryByTestId('gig-discussion-pane')).toBeNull();
  });

  it('tab="discussion" opens on the Discussion tab and aims the thread at commentId', () => {
    const { getByRole, queryByLabelText } = render(<GigDetails gig={gig} tab="discussion" commentId="c9" />);
    expect(getByRole('tab', { name: 'Discussion', selected: true })).toBeTruthy();
    expect(mockDiscussionProps).toMatchObject({ id: 'g1', type: 'gig', threaded: true, focusCommentId: 'c9' });
    expect(typeof mockDiscussionProps.onFocusCommentLayout).toBe('function');
    // existing behaviour kept: the composer is the contextual action, so Apply hides
    expect(queryByLabelText('Apply now')).toBeNull();
  });

  it('tab="discussion" without a commentId just opens the discussion, nothing to aim at', () => {
    const { getByRole } = render(<GigDetails gig={gig} tab="discussion" />);
    expect(getByRole('tab', { name: 'Discussion', selected: true })).toBeTruthy();
    expect(mockDiscussionProps.focusCommentId).toBeUndefined();
  });

  it.each(['applicants', 'producer', 'bogus', undefined])('tab=%s is ignored — still opens on Details', (tab) => {
    // `applicants` is the organizer-only value ApplicantsInbox links with; owners never reach this screen.
    const { getByRole, getByLabelText } = render(<GigDetails gig={gig} tab={tab as any} commentId="c9" />);
    expect(getByRole('tab', { name: 'Details', selected: true })).toBeTruthy();
    expect(getByLabelText('Apply now')).toBeTruthy();
    expect(mockDiscussionProps).toBeNull();
  });

  it('the create-flow preview stays Details-only even if handed tab="discussion"', () => {
    const { queryAllByRole, queryByLabelText } = render(<GigDetails gig={gig} tab="discussion" commentId="c9" preview />);
    expect(queryAllByRole('tab')).toHaveLength(0);
    expect(queryByLabelText('Apply now')).toBeNull();
    expect(mockDiscussionProps).toBeNull();
  });

  it("scrolls the page to the pane's y + the thread's reported y, once it knows both", async () => {
    const { getByTestId } = render(<GigDetails gig={gig} tab="discussion" commentId="c9" />);
    // the thread reports before the pane has laid out → wait for it
    act(() => mockDiscussionProps.onFocusCommentLayout(120));
    expect(scrollTo()).not.toHaveBeenCalled();
    fireEvent(getByTestId('gig-discussion-pane'), 'layout', at(500));
    await waitFor(() => expect(scrollTo()).toHaveBeenCalledWith({ y: 500 + 120 - 24, animated: true }));
    expect(scrollTo()).toHaveBeenCalledTimes(1);
  });

  it('is one-shot: after the scroll the id is cleared, and returning to the tab never re-aims', async () => {
    const { getByTestId, getByRole } = render(<GigDetails gig={gig} tab="discussion" commentId="c9" />);
    fireEvent(getByTestId('gig-discussion-pane'), 'layout', at(500));
    act(() => mockDiscussionProps.onFocusCommentLayout(120));
    await waitFor(() => expect(scrollTo()).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(mockDiscussionProps.focusCommentId).toBeUndefined());

    fireEvent.press(getByRole('tab', { name: 'Details' }));    // unmounts the discussion
    fireEvent.press(getByRole('tab', { name: 'Discussion' })); // remounts it
    expect(mockDiscussionMounts).toBe(2);
    expect(mockDiscussionProps.focusCommentId).toBeUndefined();
    expect(scrollTo()).toHaveBeenCalledTimes(1);
  });
});
