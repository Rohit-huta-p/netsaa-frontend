/**
 * EventHostHub — mount + tab-switch behaviour.
 *
 * The hub is composed from useEventHubData (mocked here directly) + a stack of
 * sheets and rows (mocked to null). These tests verify the PR1 reorder + PR2
 * Registrations|Discussion switcher actually mount and toggle — the hub had
 * never been rendered in a test before.
 */
import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';

// expo-image isn't mocked globally (jest-setup covers linear-gradient + safe-area).
jest.mock('expo-image', () => ({ Image: () => null }));

// Heavy children — stub to null so the hub's own chrome is what we exercise.
jest.mock('@/components/events/manage/EventPosterHero', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/manage/AttendeeRow', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/manage/AttendeeDetailSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/manage/EventActionsSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/manage/RequestCard', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/manage/AnnouncementComposer', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/manage/OrganizerCancellationModal', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/manage/WalkupAddSheet', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/events/detail/EventPreviewModal', () => ({ __esModule: true, default: () => null }));
jest.mock('@/features/team/ContactActionSheet', () => ({ ContactActionSheet: () => null }));

// Capture the Discussion thread's props so we can assert the host wiring.
let discussionProps: any = null;
jest.mock('@/components/common/DiscussionTab', () => ({
  __esModule: true,
  default: (props: any) => { discussionProps = props; return null; },
}));

jest.mock('@/hooks/useEvents', () => ({
  usePublishEvent: () => ({ mutate: jest.fn(), isPending: false }),
  useUpdateEvent: () => ({ mutate: jest.fn(), isPending: false }),
  useDeleteEvent: () => ({ mutate: jest.fn(), isPending: false, isError: false }),
}));

jest.mock('@/hooks/useEventAttendeeActions', () => ({
  useEventAttendeeActions: () => ({
    feedback: null, clearFeedback: jest.fn(), busyId: null,
    detailRow: null, openDetail: jest.fn(), closeDetail: jest.fn(),
    contactTarget: null, messageRow: jest.fn(), closeContact: jest.fn(),
    checkInRow: jest.fn(), cancelRefundRow: jest.fn(), markNoShow: jest.fn(),
    promoteRow: jest.fn(), approveRequest: jest.fn(), declineRequest: jest.fn(), promoting: false,
  }),
}));

const baseEvent = {
  _id: 'e1',
  title: 'Kathak Foundations',
  tagline: 'कथक · Saswati Sen',
  about: 'A week with Saswati Sen.',
  topicTags: ['Kathak', 'Classical'],
  media: [],
  registrationMode: 'paid_ticket',
  pricing: { amount: 4500 },
  status: 'live',
  organizerId: { _id: 'org1', name: 'Saswati Sen' },
  location: { kind: 'in_person', venueName: 'Sawai Kala Mandir', city: 'Pune' },
  startsAt: new Date(Date.now() + 21 * 86_400_000).toISOString(),
  endsAt: new Date(Date.now() + 27 * 86_400_000).toISOString(),
  capacity: { total: 24, registeredCount: 0 },
  registration: { door: 'open' },
  discussionCount: 12,
};

// Mutable so a test can flip to the draft state (reset in beforeEach).
let mockData: any;
const liveEmptyData = () => ({
  event: baseEvent,
  roster: undefined,
  payout: undefined,
  goingRows: [], checkedInRows: [], waitlistRows: [], requestRows: [], approvedRows: [],
  counts: { requests: 0, going: 0, waitlist: 0, checkedIn: 0 },
  seatsTotal: 24, seatsTaken: 0, seatsOpen: 24,
  isPaid: true, priceRupees: 4500, earnedNet: 0,
  payoutStatus: 'verified',
  daysLeft: 21, dayOf: false,
  statusPill: { label: 'Live', color: '#22C55E' },
  gated: false, defaultStage: 'going', sticky: { kind: 'announce', label: 'Send an update to your room' },
  isDraft: false, isEmpty: true, canCancel: true, walkupsAllowed: false,
  isLoading: false, error: null,
});

jest.mock('@/hooks/useEventHubData', () => ({
  useEventHubData: () => mockData,
}));

import EventHostHub from '../EventHostHub';

describe('EventHostHub', () => {
  beforeEach(() => {
    discussionProps = null;
    mockData = liveEmptyData();
  });

  it('mounts the live hub: room card, mirror, the two tabs, and the empty state', () => {
    const { getByText } = render(<EventHostHub eventId="e1" />);
    // room card + mirror (always shown, PR1)
    expect(getByText('Seats')).toBeTruthy();
    expect(getByText('Earned')).toBeTruthy();
    expect(getByText('How viewers see it')).toBeTruthy();
    // the PR2 switcher
    expect(getByText('The room & the house')).toBeTruthy();
    expect(getByText('Registrations')).toBeTruthy();
    expect(getByText('Discussion')).toBeTruthy();
    // empty-room state (frame 09)
    expect(getByText("No one’s registered yet")).toBeTruthy();
  });

  it('switching to Discussion mounts the thread (host wiring) and drops the sticky', () => {
    const { getByText, queryByText } = render(<EventHostHub eventId="e1" />);
    // Registrations is default → the announce sticky is shown.
    expect(getByText('Send an update to your room')).toBeTruthy();

    fireEvent.press(getByText('Discussion'));

    // DiscussionTab mounts with the host-direct wiring (not the gated wrapper).
    expect(discussionProps).toBeTruthy();
    expect(discussionProps.type).toBe('event');
    expect(discussionProps.id).toBe('e1');
    expect(discussionProps.inline).toBe(true);
    expect(discussionProps.variant).toBe('glass');
    expect(discussionProps.ownerId).toBe('org1');
    expect(typeof discussionProps.onMessagesChange).toBe('function');

    // Discussion has its own composer → the announce sticky is hidden.
    expect(queryByText('Send an update to your room')).toBeNull();

    // back to Registrations → sticky returns
    fireEvent.press(getByText('Registrations'));
    expect(getByText('Send an update to your room')).toBeTruthy();
  });

  it('renders the draft state without the tabs', () => {
    mockData = { ...liveEmptyData(), isDraft: true };
    const { getByText, queryByText } = render(<EventHostHub eventId="e1" />);
    expect(getByText('Publish event')).toBeTruthy();
    expect(queryByText('The room & the house')).toBeNull();
    expect(queryByText('Discussion')).toBeNull();
  });
});
