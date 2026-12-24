import React from 'react';
import { render, act, waitFor } from '@testing-library/react-native';

/* The ?focus deep-link (owner's "someone applied" bell): the screen scrolls to the
 * applicant and opens their profile, exactly once, and gives up gracefully if they
 * never show up. Here we mock useGigApplicantActions to spy openProfileModal (the
 * modal-open call), and leaf UI is stubbed to null. The venue-city SKIP itself is
 * covered in GigApplicantsAllScreen.test.tsx via the real rows + filter chip.
 * jest.mock factories may only reference `mock`-prefixed vars. */

const mockOpenProfile = jest.fn();
let mockHub: any;

const resetHub = (appliedApplicants: any[]) => {
  mockHub = {
    gig: { _id: 'g1', title: 'Gala', organizerId: 'owner1', location: { city: 'Pune' }, artistTypes: ['Actor'] },
    appliedApplicants,
    shortlistedApplicants: [],
    teamRows: [],
    applications: appliedApplicants,
    pendingApplicants: appliedApplicants,
    stageCounts: { applied: appliedApplicants.length, shortlisted: 0, hired: 0 },
    kpis: { slotsTotal: 1 },
    isLoading: false,
    isRefetching: false,
    error: null,
    refetch: jest.fn().mockResolvedValue(undefined),
  };
};

const applicant = (id: string, city: string, name: string) => ({
  _id: id, status: 'applied', artistId: `artist-${id}`, appliedAt: '2026-10-01T10:00:00Z',
  artistSnapshot: { displayName: name, primaryCity: city, specialities: ['Theatre'] },
});

jest.mock('../hooks/useGigHubData', () => ({ useGigHubData: () => mockHub }));
jest.mock('../hooks/useGigApplicantActions', () => ({
  useGigApplicantActions: () => ({
    profileModal: null, pulseId: null, hireTarget: null, contactTarget: null, removeTarget: null,
    setHireTarget: jest.fn(), setContactTarget: jest.fn(), setRemoveTarget: jest.fn(), closeProfileModal: jest.fn(),
    findApplication: jest.fn(), openProfileModal: (...a: any[]) => mockOpenProfile(...a), openFullProfile: jest.fn(),
    handleQuickHire: jest.fn(), handleQuickReject: jest.fn(), handleUndoPass: jest.fn(), handleQuickShortlist: jest.fn(),
    handleMessageApplicant: jest.fn(), handleShareApplicant: jest.fn(), handleRemoveHire: jest.fn(), confirmRemoveHire: jest.fn(),
  }),
}));
jest.mock('@/stores/authStore', () => ({ __esModule: true, default: (sel: any) => sel({ user: { _id: 'owner1' } }) }));
jest.mock('expo-router', () => ({
  useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn(), push: jest.fn() }),
  Redirect: () => null,
}));
// Leaf UI → null stubs (we assert behaviour via the openProfileModal spy, not DOM).
jest.mock('../components/HubStageTabs', () => ({ HubStageTabs: () => null }));
jest.mock('../components/HubApplicantRow', () => ({ HubApplicantRow: () => null }));
jest.mock('../components/HubTeamSection', () => ({ HubTeamSection: () => null }));
jest.mock('../components/ApplicantFilterSheet', () => ({ ApplicantFilterSheet: () => null }));
jest.mock('../components/HubApplicantSearch', () => ({ HubApplicantSearch: () => null }));
jest.mock('../components/GigApplicantActionModals', () => ({ GigApplicantActionModals: () => null }));
jest.mock('../components/ApplicantFilterBar', () => ({ ApplicantFilterBar: () => null, nextSort: (s: string) => s }));

import { GigApplicantsAllScreen } from '../GigApplicantsAllScreen';

beforeEach(() => { jest.clearAllMocks(); });

const PUNE = applicant('pune1', 'Pune', 'Local Artist');
const FOCUS = applicant('focus1', 'Mumbai', 'Out Of Towner'); // elsewhere — must not be city-filtered out

test('opens the focused applicant\'s profile over the list, exactly once', async () => {
  resetHub([PUNE, FOCUS]);
  render(<GigApplicantsAllScreen gigId="g1" focusApplicationId="focus1" />);
  await act(async () => {});

  await waitFor(() => expect(mockOpenProfile).toHaveBeenCalledWith(expect.any(Array), 'focus1'));
  expect(mockOpenProfile).toHaveBeenCalledTimes(1);
  // the frozen list it opened over actually contains the focused applicant
  expect(mockOpenProfile.mock.calls[0][0].some((a: any) => a._id === 'focus1')).toBe(true);
});

test('does not auto-open anything when there is no ?focus', async () => {
  resetHub([PUNE, FOCUS]);
  render(<GigApplicantsAllScreen gigId="g1" />);
  await act(async () => {});
  expect(mockOpenProfile).not.toHaveBeenCalled();
});

test('stale cache → the applicant arrives on the mount refetch, and the modal opens exactly once', async () => {
  // A cache that predates the just-applied artist; the mount refetch lands them.
  resetHub([PUNE]);
  mockHub.refetch = jest.fn(() => { mockHub.appliedApplicants = [PUNE, FOCUS]; return Promise.resolve(); });

  const { rerender } = render(<GigApplicantsAllScreen gigId="g1" focusApplicationId="focus1" />);
  await act(async () => {});
  rerender(<GigApplicantsAllScreen gigId="g1" focusApplicationId="focus1" />);
  await act(async () => {});

  await waitFor(() => expect(mockOpenProfile).toHaveBeenCalledWith(expect.any(Array), 'focus1'));
  expect(mockOpenProfile).toHaveBeenCalledTimes(1);
});

test('a focused applicant who never appears (withdrawn / already moved stage) is a no-op, no crash', async () => {
  resetHub([PUNE]); // focus1 never present; refetch brings nothing new
  render(<GigApplicantsAllScreen gigId="g1" focusApplicationId="focus1" />);
  await act(async () => {});
  await act(async () => {}); // let the refetch settle and the give-up latch
  expect(mockOpenProfile).not.toHaveBeenCalled();
});

test('onScrollToIndexFailed retries are capped — it cannot loop on an unmeasured row', async () => {
  // RN calls onScrollToIndexFailed WITHOUT scrolling when the target row isn't
  // measured yet (it doesn't throw), so an unbounded retry would re-fire forever.
  // Fire it repeatedly and assert the nudge stops after the 3rd call.
  const { FlatList } = require('react-native');
  resetHub([PUNE, FOCUS]);
  const { UNSAFE_getByType } = render(<GigApplicantsAllScreen gigId="g1" focusApplicationId="focus1" />);
  await act(async () => {});

  const list: any = UNSAFE_getByType(FlatList).instance;
  // Stub the imperative scroll methods so the handler counts without touching a
  // null native ref, and so the deferred scrollToIndex retry is a no-op here.
  list.scrollToOffset = jest.fn();
  list.scrollToIndex = jest.fn();
  const onFail = UNSAFE_getByType(FlatList).props.onScrollToIndexFailed as (i: any) => void;
  const info = { index: 40, averageItemLength: 100, highestMeasuredFrameIndex: 5 };

  // Fire it well past the cap, then fire it again: the nudge must STOP (converge),
  // never re-fire forever, and stay within the cap. (The mount scroll may already
  // have used one retry, so assert convergence + bound, not an exact count.)
  for (let i = 0; i < 10; i++) onFail(info);
  const settled = list.scrollToOffset.mock.calls.length;
  for (let i = 0; i < 5; i++) onFail(info);
  expect(list.scrollToOffset).toHaveBeenCalledTimes(settled); // no further nudges → it stopped
  expect(settled).toBeLessThanOrEqual(3);                      // and never exceeded the cap
});
