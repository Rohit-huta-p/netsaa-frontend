import React from 'react';
import { fireEvent, render, waitFor, act } from '@testing-library/react-native';
import { Alert, ScrollView, StyleSheet } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';

const mockSampleGig = {
    _id: 'g1', title: 'Sangeet Choreography', status: 'published',
    eventFunction: 'Sangeet', location: { city: 'Pune', venueName: 'JW Marriott' },
    artistTypes: ['Dancer'],
    headcount: 6,
    schedule: { startDate: new Date(Date.now() + 30 * 86_400_000).toISOString() },
    compensation: { structure: 'advance_balance', amount: 50000, subArtistAmount: 15000 },
    requirements: { headcount: 6 },
    createdAt: new Date(Date.now() - 14 * 86_400_000).toISOString(),
    description: '6 dancers · 3-song fusion',
};
const mockSampleApps = [
    { _id: 'a1', artistId: 'u1', status: 'hired', artistSnapshot: { displayName: 'Priya' } },
    { _id: 'a2', artistId: 'u2', status: 'applied', artistSnapshot: { displayName: 'Meera' } },
    { _id: 'a3', artistId: 'u3', status: 'shortlisted', artistSnapshot: { displayName: 'Kavya' } },
];
// Mutable so a test can swap in a bigger applied list (reset in beforeEach).
let mockApps: any[];
const mockSampleContracts = [
    { _id: 'c1', gigId: 'g1', artistId: 'u1', status: 'active', paidAmount: 15000,
      paymentMethod: 'on_platform',
      terms: { amount: 50000, paymentStructure: 'advance_balance', dates: { start: mockSampleGig.schedule.startDate } },
    },
];

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush, back: jest.fn(), canGoBack: () => true, replace: jest.fn() }) }));
jest.mock('@/hooks/useGigs', () => ({
    useGig: () => ({ data: mockSampleGig, isLoading: false, error: null }),
    useUpdateGig: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/hooks/useGigApplications', () => ({
    useGigApplications: () => ({ data: mockApps, isLoading: false, error: null }),
    useUpdateApplicationStatus: () => ({ mutate: jest.fn(), isPending: false }),
}));
jest.mock('@/hooks/usePayments', () => ({
    useUserContracts: () => ({ data: { data: { contracts: mockSampleContracts } }, isLoading: false, error: null }),
    useApplicationTransactions: () => ({ data: [], isLoading: false }),
}));
jest.mock('@/components/gigs/applications/HireConfirmModal', () => ({
    HireConfirmModal: () => null,
}));
const mockCreateConversation = jest.fn();
jest.mock('@/services/conversationService', () => ({
    __esModule: true,
    default: { createConversation: (...a: any[]) => mockCreateConversation(...a) },
}));
// MobileTabBar imports expo-linear-gradient (ESM-only) — stub the hook so
// the bottom-nav offset wiring doesn't drag native bindings into the test.
jest.mock('@/components/MobileTabBar', () => ({
    useMobileTabBarHeight: () => 0,
}));
// Discussion thread mounted on the Hub's Discussion tab. Capture its props so
// the badge wiring (onMessagesChange) and nudge suppression are testable; the
// real component pulls socketService + gigService + lucide.
let discussionProps: any = null;
jest.mock('@/components/common/DiscussionTab', () => ({
    __esModule: true,
    default: (props: any) => { discussionProps = props; return null; },
}));

import { HirerGigHub } from '../HirerGigHub';

const iso = (ms: number) => new Date(ms).toISOString();

describe('HirerGigHub', () => {
    beforeEach(async () => {
        discussionProps = null;
        mockApps = mockSampleApps;
        mockPush.mockClear();
        await AsyncStorage.clear();
    });

    it('caps the Applied preview at 5 and "See all" pushes the full-list route', async () => {
        mockApps = Array.from({ length: 7 }).map((_, i) => ({
            _id: `ap${i}`, artistId: `u${i}`, status: 'applied',
            appliedAt: '2026-10-10T10:00:00Z',
            artistSnapshot: { displayName: `Applicant ${i}`, primaryCity: 'Pune' },
        }));
        const { getByLabelText } = render(<HirerGigHub gigId="g1" />);
        // 7 applied → the preview caps at 5 + surfaces a "See all 7" row.
        fireEvent.press(getByLabelText('See all 7 applicants'));
        expect(mockPush).toHaveBeenCalledWith('/(app)/gigs/g1/applicants?stage=applied');
        await act(async () => {});
    });

    it('renders the gig header and the three pipeline stage tabs', async () => {
        const { getByText } = render(<HirerGigHub gigId="g1" />);
        expect(getByText('Sangeet Choreography')).toBeTruthy();
        expect(getByText('Applied')).toBeTruthy();
        expect(getByText('Shortlisted')).toBeTruthy();
        expect(getByText('Hired')).toBeTruthy();
        await act(async () => {}); // flush the badge hook's async hydrate
    });

    it('renders the top-level Applicants / Discussion tabs', async () => {
        const { getByText } = render(<HirerGigHub gigId="g1" />);
        expect(getByText('Applicants')).toBeTruthy();
        expect(getByText('Discussion')).toBeTruthy();
        await act(async () => {});
    });

    it('shows Essentials ABOVE the Applicants/Discussion tabs, on both tabs', async () => {
        const { getByText, toJSON } = render(<HirerGigHub gigId="g1" />);
        // Essentials present (When/Where/Pay/Scope/Posted rows + Edit gig link).
        expect(getByText('When')).toBeTruthy();
        expect(getByText('Edit gig')).toBeTruthy();

        // Order: Essentials sits ABOVE the tab selector, so its "When" label
        // renders before the "Applicants" tab label.
        const flat: string[] = [];
        const walk = (n: any) => {
            if (n == null) return;
            if (typeof n === 'string') { flat.push(n); return; }
            if (Array.isArray(n)) { n.forEach(walk); return; }
            if (n.children) walk(n.children);
        };
        walk(toJSON());
        expect(flat.indexOf('When')).toBeGreaterThanOrEqual(0);
        expect(flat.indexOf('When')).toBeLessThan(flat.indexOf('Applicants'));

        // Still shows on the Discussion tab (it's in the overview, above the tabs).
        fireEvent.press(getByText('Discussion'));
        expect(getByText('When')).toBeTruthy();
        await act(async () => {});
    });

    it('defaults to the Applied stage and shows its applicant in the body', async () => {
        const { getByText, queryByText } = render(<HirerGigHub gigId="g1" />);
        // Applied bucket (a2 Meera) is the untriaged flood; the hired (Priya)
        // and shortlisted (Kavya) bodies are behind their own stage tabs.
        expect(getByText('Meera')).toBeTruthy();
        expect(queryByText('Priya')).toBeNull();
        await act(async () => {});
    });

    describe('Message on a hired artist', () => {
        const tapMessage = async (times = 1) => {
            const { getByText, getByLabelText } = render(<HirerGigHub gigId="g1" />);
            fireEvent.press(getByText('Hired'));
            await act(async () => {
                for (let i = 0; i < times; i++) fireEvent.press(getByLabelText('Message Priya'));
            });
        };

        it('opens the chat with them, once, even on a double tap', async () => {
            mockCreateConversation.mockReset().mockResolvedValue({ _id: 'conv1' });
            await tapMessage(2);
            expect(mockCreateConversation).toHaveBeenCalledTimes(1);
            expect(mockCreateConversation).toHaveBeenCalledWith('u1');
            expect(mockPush).toHaveBeenCalledTimes(1);
            expect(mockPush).toHaveBeenCalledWith('/(app)/inbox?c=conv1');
        });

        it('says so when the chat cannot be opened', async () => {
            const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => {});
            mockCreateConversation.mockReset().mockRejectedValue(new Error('offline'));
            await tapMessage();
            expect(alert).toHaveBeenCalledWith('Could not open the chat', expect.any(String));
            expect(mockPush).not.toHaveBeenCalled();
            alert.mockRestore();
        });
    });

    it('switching to the Hired stage reveals the cast', async () => {
        const { getByText, getByLabelText, queryByText } = render(<HirerGigHub gigId="g1" />);
        fireEvent.press(getByLabelText('Hired stage'));
        expect(getByText('Priya')).toBeTruthy();
        expect(queryByText('Meera')).toBeNull();
        await act(async () => {});
    });

    it('wires the Discussion thread: threaded, waiting-nudge hidden, badge feed', async () => {
        render(<HirerGigHub gigId="g1" />);
        await waitFor(() => expect(discussionProps).toBeTruthy());
        expect(discussionProps.threaded).toBe(true);
        expect(discussionProps.hideOwnerWaitingNudge).toBe(true);
        expect(typeof discussionProps.onMessagesChange).toBe('function');
    });

    // ---- Comment deep link: /gigs/<id>?tab=discussion&commentId=<id> -------
    // The owner receives gig.comment.received, so this is the view that tap lands on.
    // The pane is display-toggled, not unmounted — RNTL hides `display: none` from queries
    // by default, so ask for hidden elements explicitly (that IS what these tests assert).
    const pane = (getByTestId: (id: string, opts?: any) => any) =>
        getByTestId('hub-discussion-pane', { includeHiddenElements: true });
    const paneDisplay = (getByTestId: (id: string, opts?: any) => any) =>
        StyleSheet.flatten(pane(getByTestId).props.style).display;
    const scrollTo = () => (ScrollView.prototype as any).scrollTo as jest.Mock;
    const layoutAt = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 390, height: 600 } } });

    it('opens on Discussion and aims the thread at the comment for tab=discussion&commentId', async () => {
        const { getByTestId, getByRole } = render(<HirerGigHub gigId="g1" tab="discussion" commentId="c9" />);
        await waitFor(() => expect(discussionProps).toBeTruthy());
        expect(getByRole('tab', { name: 'Discussion', selected: true })).toBeTruthy();
        expect(paneDisplay(getByTestId)).toBe('flex');
        expect(discussionProps.focusCommentId).toBe('c9');
        expect(typeof discussionProps.onFocusCommentLayout).toBe('function');
        await act(async () => {});
    });

    it('opens on Applicants by default — the Discussion pane stays hidden, nothing to aim at', async () => {
        const { getByTestId, getByRole } = render(<HirerGigHub gigId="g1" />);
        await waitFor(() => expect(discussionProps).toBeTruthy());
        expect(getByRole('tab', { name: 'Applicants', selected: true })).toBeTruthy();
        expect(paneDisplay(getByTestId)).toBe('none');
        expect(discussionProps.focusCommentId).toBeUndefined();
        await act(async () => {});
    });

    it.each(['applicants', 'bogus'])('tab=%s (e.g. the ApplicantsInbox link) still opens on Applicants; a commentId alone does nothing', async (tab) => {
        const { getByTestId, getByRole } = render(<HirerGigHub gigId="g1" tab={tab} commentId="c9" />);
        await waitFor(() => expect(discussionProps).toBeTruthy());
        expect(getByRole('tab', { name: 'Applicants', selected: true })).toBeTruthy();
        expect(paneDisplay(getByTestId)).toBe('none');
        expect(discussionProps.focusCommentId).toBeUndefined();
        await act(async () => {});
    });

    it('scrolls the hub page to the comment: pane y + pane top padding + reported y − margin, once', async () => {
        const { getByTestId } = render(<HirerGigHub gigId="g1" tab="discussion" commentId="c9" />);
        await waitFor(() => expect(discussionProps).toBeTruthy());
        scrollTo().mockClear();
        fireEvent(getByTestId('hub-discussion-pane'), 'layout', layoutAt(700));
        act(() => discussionProps.onFocusCommentLayout(150));
        await waitFor(() => expect(scrollTo()).toHaveBeenCalledWith({ y: 700 + 10 + 150 - 24, animated: true }));
        await waitFor(() => expect(discussionProps.focusCommentId).toBeUndefined());   // one-shot
        expect(scrollTo()).toHaveBeenCalledTimes(1);
    });

    it('drops a report that lands after the owner flipped back to Applicants (pane is hidden)', async () => {
        const { getByTestId, getByRole } = render(<HirerGigHub gigId="g1" tab="discussion" commentId="c9" />);
        await waitFor(() => expect(discussionProps).toBeTruthy());
        fireEvent.press(getByRole('tab', { name: 'Applicants' }));
        scrollTo().mockClear();                         // the tab switch itself scrolls to the top
        fireEvent(pane(getByTestId), 'layout', layoutAt(700));
        act(() => discussionProps.onFocusCommentLayout(150));
        await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
        expect(scrollTo()).not.toHaveBeenCalled();
    });

    it('badges new comments and clears the badge + pipeline on opening Discussion', async () => {
        // Pre-seed the watermark so the baseline is deterministic (comments at or
        // before ms=1000 are "seen"; anything newer badges).
        await AsyncStorage.setItem('hub:discussion:lastSeen:g1', '1000');
        const { getByLabelText, queryByLabelText } = render(<HirerGigHub gigId="g1" />);
        await waitFor(() => expect(discussionProps).toBeTruthy());

        act(() => discussionProps.onMessagesChange([
            { _id: 'm0', authorId: 'u8', createdAt: iso(1000) }, // == baseline, seen
            { _id: 'm1', authorId: 'u9', createdAt: iso(2000) }, // newer → 1 new
        ], false));

        await waitFor(() => expect(getByLabelText('Discussion, 1 new')).toBeTruthy());

        // Open Discussion → badge clears and the Applicants pipeline is hidden.
        fireEvent.press(getByLabelText('Discussion, 1 new'));
        await waitFor(() => expect(queryByLabelText('Discussion, 1 new')).toBeNull());
        expect(queryByLabelText('Applied stage')).toBeNull();
    });

    // ---- Inline applicant search (under the stage tabs) --------------------

    const makeApplied = (n: number, name = (i: number) => `Person ${i}`) =>
        Array.from({ length: n }).map((_, i) => ({
            _id: `ap${i}`, artistId: `ua${i}`, status: 'applied',
            appliedAt: iso(1_700_000_000_000 - i * 86_400_000), // newest-first by index
            artistSnapshot: { displayName: name(i), primaryCity: 'Pune' },
        }));

    it('shows the inline search once Applied exceeds the preview, and filters by name', async () => {
        mockApps = makeApplied(7);
        mockApps[1].artistSnapshot.displayName = 'Rajesh Kumar';
        const { getByTestId, getByText, queryByText } = render(<HirerGigHub gigId="g1" />);
        const field = getByTestId('hub-applicant-search');
        expect(field).toBeTruthy();
        fireEvent.changeText(field, 'rajesh'); // case-insensitive substring
        expect(getByText('Rajesh Kumar')).toBeTruthy();
        expect(queryByText('Person 0')).toBeNull(); // non-match dropped
        await act(async () => {});
    });

    it('search reaches a match that was beyond the 5-card preview (cap lifted)', async () => {
        mockApps = makeApplied(7);
        mockApps[6].artistSnapshot.displayName = 'Zara Sheikh'; // oldest → position 7, capped out
        const { getByTestId, getByText, queryByText } = render(<HirerGigHub gigId="g1" />);
        expect(queryByText('Zara Sheikh')).toBeNull(); // hidden behind the 5-cap
        fireEvent.changeText(getByTestId('hub-applicant-search'), 'zara');
        expect(getByText('Zara Sheikh')).toBeTruthy(); // surfaced by search
        await act(async () => {});
    });

    it('renders more than 5 matches at once while searching', async () => {
        mockApps = makeApplied(7, (i) => `Verma ${i}`);
        const { getByTestId, getByText, queryByText } = render(<HirerGigHub gigId="g1" />);
        expect(queryByText('Verma 6')).toBeNull(); // capped out before search
        fireEvent.changeText(getByTestId('hub-applicant-search'), 'verma');
        expect(getByText('Verma 5')).toBeTruthy();
        expect(getByText('Verma 6')).toBeTruthy(); // all 7 (< SEARCH_CAP) now render
        await act(async () => {});
    });

    it('shows an empty state when nothing matches the search', async () => {
        mockApps = makeApplied(7, (i) => `Nimisha ${i}`);
        const { getByTestId, getByText } = render(<HirerGigHub gigId="g1" />);
        fireEvent.changeText(getByTestId('hub-applicant-search'), 'zzzznomatch');
        expect(getByText('No applicants match "zzzznomatch".')).toBeTruthy();
        await act(async () => {});
    });

    it('clears the search when the active stage changes', async () => {
        const applied = makeApplied(7, (i) => `App ${i}`);
        const shortlisted = Array.from({ length: 7 }).map((_, i) => ({
            _id: `sl${i}`, artistId: `us${i}`, status: 'shortlisted',
            appliedAt: iso(1_700_000_000_000 - i * 86_400_000),
            artistSnapshot: { displayName: `Short ${i}`, primaryCity: 'Pune' },
        }));
        mockApps = [...applied, ...shortlisted];
        const { getByTestId, getByText, getByLabelText, queryByText } = render(<HirerGigHub gigId="g1" />);
        // On Applied (7 → field shows), type a query that matches nothing there.
        fireEvent.changeText(getByTestId('hub-applicant-search'), 'zzzznomatch');
        expect(getByText('No applicants match "zzzznomatch".')).toBeTruthy();
        // Any stage change clears the query — the effect keys on activeStage, so
        // it covers programmatic jumps (e.g. Fill-slot) too, not only tab taps.
        fireEvent.press(getByLabelText('Shortlisted stage'));
        expect(getByTestId('hub-applicant-search').props.value).toBe('');
        expect(queryByText(/No applicants match/)).toBeNull();
        expect(getByText('Short 0')).toBeTruthy();
        await act(async () => {});
    });
});
