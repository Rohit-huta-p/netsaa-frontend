// Route-level: /gigs/[id] must hand the notification deep link
// (?tab=discussion&commentId=<id>) to WHICHEVER view renders. The owner's HirerGigHub
// is the one that matters most — it is the recipient of gig.comment.received — and the
// route used to give it only `gigId`. Lives under src/ (not app/) so expo-router never
// mistakes it for a route.
import React from 'react';
import { render } from '@testing-library/react-native';

let mockParams: Record<string, any> = {};
let mockUser: any = null;
let mockGig: any = null;
let mockHubProps: any = null;
let mockDetailsProps: any = null;

jest.mock('expo-router', () => ({
  useLocalSearchParams: () => mockParams,
  Stack: { Screen: () => null },
}));
jest.mock('@/hooks/useGigs', () => ({
  useGig: () => ({ data: mockGig, isLoading: false, error: null }),
}));
jest.mock('@/stores/authStore', () => ({
  __esModule: true,
  default: (sel: any) => sel({ user: mockUser }),
}));
jest.mock('@/components/ui/LoadingAnimation', () => ({ LoadingAnimation: () => null }));
jest.mock('@/components/gigs/GigDetails', () => ({
  GigDetails: (p: any) => { mockDetailsProps = p; return null; },
}));
jest.mock('@/features/hirer-hub/HirerGigHub', () => ({
  HirerGigHub: (p: any) => { mockHubProps = p; return null; },
}));

import GigDetailsPage from '../../../../app/(app)/gigs/[id]';

const OWNER = { _id: 'prod1', role: 'creative_lead' };
const ARTIST = { _id: 'u2', role: 'artist' };

beforeEach(() => {
  mockParams = {};
  mockUser = OWNER;
  mockGig = { _id: 'g1', title: 'Sangeet Choreography', organizerId: 'prod1' };
  mockHubProps = null;
  mockDetailsProps = null;
});

describe('gig route — comment deep link', () => {
  it('owner: HirerGigHub receives tab + commentId (it used to get only gigId)', () => {
    mockParams = { id: 'g1', tab: 'discussion', commentId: 'c9' };
    render(<GigDetailsPage />);
    expect(mockDetailsProps).toBeNull();
    expect(mockHubProps).toEqual({ gigId: 'g1', tab: 'discussion', commentId: 'c9' });
  });

  it('owner with a populated organizerId object is still routed to the hub with the link', () => {
    mockGig = { ...mockGig, organizerId: { _id: 'prod1', displayName: 'Aditi Rao' } };
    mockParams = { id: 'g1', tab: 'discussion', commentId: 'c9' };
    render(<GigDetailsPage />);
    expect(mockHubProps).toEqual({ gigId: 'g1', tab: 'discussion', commentId: 'c9' });
  });

  it('artist: GigDetails receives tab + commentId', () => {
    mockUser = ARTIST;
    mockParams = { id: 'g1', tab: 'discussion', commentId: 'c9' };
    render(<GigDetailsPage />);
    expect(mockHubProps).toBeNull();
    expect(mockDetailsProps).toMatchObject({ gig: mockGig, tab: 'discussion', commentId: 'c9' });
  });

  it('normalises array-valued search params (expo-router may hand back string[])', () => {
    mockParams = { id: ['g1'], tab: ['discussion'], commentId: ['c9', 'c10'] };
    render(<GigDetailsPage />);
    expect(mockHubProps).toEqual({ gigId: 'g1', tab: 'discussion', commentId: 'c9' });
  });

  it('without the params both stay undefined (a plain /gigs/<id> tap is unchanged)', () => {
    mockParams = { id: 'g1' };
    render(<GigDetailsPage />);
    expect(mockHubProps).toEqual({ gigId: 'g1', tab: undefined, commentId: undefined });
    mockHubProps = null;
    mockUser = ARTIST;
    render(<GigDetailsPage />);
    expect(mockDetailsProps).toMatchObject({ tab: undefined, commentId: undefined });
  });

  it('keeps passing ?tab=applicants (ApplicantsInbox) through untouched — the hub ignores it', () => {
    mockParams = { id: 'g1', tab: 'applicants' };
    render(<GigDetailsPage />);
    expect(mockHubProps).toEqual({ gigId: 'g1', tab: 'applicants', commentId: undefined });
  });
});
