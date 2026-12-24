import React from 'react';
import { render, fireEvent, act } from '@testing-library/react-native';
import { MessageCircleQuestionMark, MessageCircleReply, Pencil } from 'lucide-react-native';
import { NotificationCard } from '../NotificationCard';
import { SEMANTIC } from '@/constants/notificationsTheme';

const mockMarkAsRead = jest.fn();
const mockNavigate = jest.fn();
const mockAccept = jest.fn().mockResolvedValue({});
const mockReject = jest.fn().mockResolvedValue({});
const mockMarkResponded = jest.fn();

// gesture-handler ships untransformed TurboModule specs — stub Swipeable to render children.
jest.mock('react-native-gesture-handler', () => ({
  Swipeable: ({ children }: any) => children,
}));
jest.mock('@/stores/notificationsStore', () => ({
  useNotificationsStore: () => ({
    markAsRead: mockMarkAsRead,
    respondedConnections: {},
    markConnectionResponded: mockMarkResponded,
  }),
}));
jest.mock('@/services/deepLinkService', () => ({
  deepLinkService: { navigateToRoute: (r: string) => mockNavigate(r) },
}));
jest.mock('@/services/connectionService', () => ({
  __esModule: true,
  default: {
    acceptConnectionRequest: (id: string) => mockAccept(id),
    rejectConnectionRequest: (id: string) => mockReject(id),
  },
}));

const base = {
  _id: 'n1', userId: 'u1', type: 'gig', subtype: 'gig.application.received',
  title: 'Priya Menon applied to your gig', message: 'Kathak lead · Sangam Festival',
  isRead: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
};
const mk = (over: any = {}) => ({ ...base, ...over } as any);

beforeEach(() => jest.clearAllMocks());

test('renders title, body and stamp', () => {
  const { getByText } = render(<NotificationCard notification={mk()} />);
  expect(getByText('Priya Menon applied to your gig')).toBeTruthy();
  expect(getByText('Kathak lead · Sangam Festival')).toBeTruthy();
});

test('unread renders the orange left-rail, read does not', () => {
  const { getByTestId } = render(<NotificationCard notification={mk()} />);
  expect(getByTestId('unread-rail')).toBeTruthy();
  const { queryByTestId } = render(<NotificationCard notification={mk({ isRead: true })} />);
  expect(queryByTestId('unread-rail')).toBeNull();
});

test('hired subtype shows the state eyebrow', () => {
  const { getByText } = render(<NotificationCard notification={mk({ subtype: 'gig.application.hired' })} />);
  expect(getByText('Hired')).toBeTruthy();
});

test('tap marks read and deep-links', () => {
  const { getByTestId } = render(<NotificationCard notification={mk({ data: { route: '/gigs/g1' } })} />);
  fireEvent.press(getByTestId('notif-row'));
  expect(mockMarkAsRead).toHaveBeenCalledWith('n1');
  expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1');
});

test('connection request shows inline actions only with a connectionId', async () => {
  const withId = render(<NotificationCard notification={mk({
    type: 'connection', subtype: 'connection.request', title: 'Meera Nair wants to connect',
    data: { params: { connectionId: 'c1' } },
  })} />);
  // respond() flips `pending` on a trailing microtask — let it settle inside act().
  await act(async () => { fireEvent.press(withId.getByText('Accept')); });
  expect(mockAccept).toHaveBeenCalledWith('c1');
  expect(mockMarkResponded).toHaveBeenCalledWith('c1', 'accepted');

  const withoutId = render(<NotificationCard notification={mk({
    type: 'connection', subtype: 'connection.request', title: 'Meera Nair wants to connect',
  })} />);
  expect(withoutId.queryByText('Accept')).toBeNull();
});

/* ── Gig discussion + edit notifications (BE #81 gig.comment.*, BE #84 gig.updated) ──
 * Rows are shaped like the merged factory output and carry no entityId (like a
 * socket-delivered row): type 'gig', server title/body, route 'gig-details'. */
const NEW_GIG_SUBTYPES = [
  {
    subtype: 'gig.comment.received', Icon: MessageCircleQuestionMark, accent: SEMANTIC.orange.color,
    title: 'New question on your gig', body: 'Priya Menon asked a question on "Kathak lead"',
    params: { gigId: 'g1', commentId: 'c1' },
    target: '/gigs/g1?tab=discussion&commentId=c1',
  },
  {
    subtype: 'gig.comment.reply', Icon: MessageCircleReply, accent: SEMANTIC.orange.color,
    title: 'New reply', body: 'Priya Menon replied to your comment on "Kathak lead"',
    params: { gigId: 'g1', commentId: 'c1' },
    target: '/gigs/g1?tab=discussion&commentId=c1',
  },
  {
    subtype: 'gig.updated', Icon: Pencil, accent: SEMANTIC.amber.color,
    title: 'Gig Updated', body: '"Kathak lead" was updated (date, pay)',
    params: { gigId: 'g1' },
    target: '/gigs/g1',
  },
];
const gigRow = ({ subtype, title, body, params }: any, over: any = {}) =>
  mk({ subtype, title, message: body, data: { route: 'gig-details', params }, ...over });

describe.each(NEW_GIG_SUBTYPES)('$subtype', (c) => {
  test('renders the stored title + body verbatim (title shown once — no duplicate eyebrow)', () => {
    const { getAllByText, getByText } = render(<NotificationCard notification={gigRow(c)} />);
    expect(getAllByText(c.title)).toHaveLength(1);
    expect(getByText(c.body)).toBeTruthy();
  });

  test('renders its own icon in the subtype accent colour', () => {
    const { UNSAFE_getByType } = render(<NotificationCard notification={gigRow(c)} />);
    expect(UNSAFE_getByType(c.Icon).props.color).toBe(c.accent);
  });

  test('with an actor: avatar initials, and the same icon sits on the badge', () => {
    const actorId = { _id: 'a1', displayName: 'Priya Menon' };
    const { getByText, UNSAFE_getByType } = render(<NotificationCard notification={gigRow(c, { actorId })} />);
    expect(getByText('PM')).toBeTruthy();
    expect(UNSAFE_getByType(c.Icon)).toBeTruthy();
  });

  // Comment bells open the gig on its Discussion, aimed at the new comment; the
  // gig-edited bell opens the gig itself.
  test('tap marks read and opens its target', () => {
    const { getByTestId } = render(<NotificationCard notification={gigRow(c)} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockMarkAsRead).toHaveBeenCalledWith('n1');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith(c.target);
  });
});

test.each(['gig.comment.received', 'gig.comment.reply'])(
  '%s with an unusable commentId still opens the Discussion',
  (subtype) => {
    const { getByTestId } = render(<NotificationCard notification={mk({
      subtype, data: { route: 'gig-details', params: { gigId: 'g1', commentId: 'c1&tab=details' } },
    })} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1?tab=discussion');
  },
);

test('a gig-details tap with no gigId falls back to the section route', () => {
  const { getByTestId } = render(<NotificationCard notification={mk({
    subtype: 'gig.comment.reply', data: { route: 'gig-details', params: { commentId: 'c1' } },
  })} />);
  fireEvent.press(getByTestId('notif-row'));
  expect(mockNavigate).toHaveBeenCalledWith('gig-details');
});

test('gig.cancelled keeps its existing link — its gig is hard-deleted, a detail link would 404', () => {
  const { getByTestId } = render(<NotificationCard notification={mk({
    subtype: 'gig.cancelled', data: { route: 'gig-details', params: { gigId: 'g1' } },
  })} />);
  fireEvent.press(getByTestId('notif-row'));
  expect(mockNavigate).toHaveBeenCalledWith('gig-details');
});

/* ── Taps that now open the gig / the owner's applicants ──
 * Rows are shaped like the factory output (route + params, no entityId — like a
 * socket-delivered row). Applicant statuses and the follower bell carry the poster
 * as actor; the owner bell carries the applicant. */
const OPENS_THE_GIG = [
  { subtype: 'gig.application.shortlisted', title: 'Application Shortlisted', body: 'Great news! You\'ve been shortlisted for "Kathak lead"' },
  { subtype: 'gig.application.hired', title: 'Congratulations! You Got the Gig', body: 'You\'ve been hired for "Kathak lead"' },
  { subtype: 'gig.application.rejected', title: 'Application Update', body: 'Your application for "Kathak lead" was not selected this time' },
  { subtype: 'gig.posted.by_followed', title: 'New gig posted', body: 'Sangam Festival just posted a gig: "Kathak lead"' },
];
const withActor = { actorId: { _id: 'a1', displayName: 'Sangam Festival' } };

describe.each(OPENS_THE_GIG)('tap · $subtype', ({ subtype, title, body }) => {
  const row = (over: any = {}) => mk({
    subtype, title, message: body, data: { route: 'gig-details', params: { gigId: 'g1' } }, ...withActor, ...over,
  });

  test('marks read and opens the gig (not the Gigs board)', () => {
    const { getByTestId } = render(<NotificationCard notification={row()} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockMarkAsRead).toHaveBeenCalledWith('n1');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1');
  });

  test('an already-read row still opens the gig, without marking it read again', () => {
    const { getByTestId } = render(<NotificationCard notification={row({ isRead: true })} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockMarkAsRead).not.toHaveBeenCalled();
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1');
  });

  test('without a gigId it falls back to the section route', () => {
    const { getByTestId } = render(<NotificationCard notification={row({ data: { route: 'gig-details', params: {} } })} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockNavigate).toHaveBeenCalledWith('gig-details');
  });
});

describe('tap · gig.application.received (the gig owner)', () => {
  const owner = (over: any = {}) => mk({
    subtype: 'gig.application.received', title: 'New Gig Application',
    message: 'Someone applied to your gig "Kathak lead"',
    actorId: { _id: 'a2', displayName: 'Priya Menon' },
    data: { route: 'gig-applications', params: { gigId: 'g1', applicationId: 'app7' } },
    ...over,
  });

  test('marks read and opens that gig\'s applicants, focused on the applicant', () => {
    const { getByTestId } = render(<NotificationCard notification={owner()} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockMarkAsRead).toHaveBeenCalledWith('n1');
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1/applicants?focus=app7');
  });

  test('an unsafe applicationId drops ?focus but still opens the list', () => {
    const { getByTestId } = render(<NotificationCard notification={owner({
      data: { route: 'gig-applications', params: { gigId: 'g1', applicationId: 'app7&stage=hired' } },
    })} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1/applicants');
  });

  test('without a gigId it falls back to the section route', () => {
    const { getByTestId } = render(<NotificationCard notification={owner({
      data: { route: 'gig-applications', params: { applicationId: 'app7' } },
    })} />);
    fireEvent.press(getByTestId('notif-row'));
    expect(mockNavigate).toHaveBeenCalledWith('gig-applications');
  });
});

test('gig.cancelled stays on the board even with an actor and a safe gigId (its gig no longer exists)', () => {
  const { getByTestId } = render(<NotificationCard notification={mk({
    subtype: 'gig.cancelled', title: 'Gig Cancelled', message: 'The gig "Kathak lead" has been cancelled',
    actorId: { _id: 'a1', displayName: 'Sangam Festival' },
    data: { route: 'gig-details', params: { gigId: 'g1' } },
  })} />);
  fireEvent.press(getByTestId('notif-row'));
  expect(mockMarkAsRead).toHaveBeenCalledWith('n1');
  expect(mockNavigate).toHaveBeenCalledTimes(1);
  expect(mockNavigate).toHaveBeenCalledWith('gig-details');
});

test('a tap on a row with no route marks it read and navigates nowhere', () => {
  const { getByTestId } = render(<NotificationCard notification={mk({ subtype: 'gig.application.hired', data: undefined })} />);
  fireEvent.press(getByTestId('notif-row'));
  expect(mockMarkAsRead).toHaveBeenCalledWith('n1');
  expect(mockNavigate).not.toHaveBeenCalled();
});
