import * as Notifications from 'expo-notifications';
import { notificationService } from '../notificationService';

/* Push taps. Push isn't delivered end-to-end yet (NOTIFICATIONS_CROSS_SESSION.md
 * Landmine 7), so this is the only verification the handler gets: drive the real
 * `expo-notifications` response listener that `initialize()` registers — and the
 * cold-start `getLastNotificationResponse` path — and assert what reaches
 * deepLinkService. The decision itself is resolveNotifTarget (also unit-tested in
 * notificationsTheme.test.ts); this proves the push path actually uses it. */

const mockNavigate = jest.fn();

jest.mock('../deepLinkService', () => ({
  deepLinkService: { navigateToRoute: (r: string) => mockNavigate(r) },
}));
jest.mock('expo-notifications', () => ({
  setNotificationHandler: jest.fn(),
  setNotificationChannelAsync: jest.fn().mockResolvedValue(undefined),
  getPermissionsAsync: jest.fn().mockResolvedValue({ status: 'denied' }),     // skips the Expo-token branch
  requestPermissionsAsync: jest.fn().mockResolvedValue({ status: 'denied' }),
  getExpoPushTokenAsync: jest.fn(),
  addNotificationReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  addNotificationResponseReceivedListener: jest.fn(() => ({ remove: jest.fn() })),
  getLastNotificationResponse: jest.fn().mockResolvedValue(null),
  scheduleNotificationAsync: jest.fn(),
  AndroidImportance: { MAX: 5, HIGH: 4, DEFAULT: 3 },
}));

const N = Notifications as jest.Mocked<typeof Notifications>;

/** What the OS hands the app when a push is tapped: the push `data` is flat. */
const tapped = (data?: Record<string, unknown>) =>
  ({ notification: { request: { content: { data } } } } as any);

/** Boot the service and return the response listener it registered with expo-notifications. */
async function boot(lastResponse: unknown = null) {
  (N.getLastNotificationResponse as jest.Mock).mockResolvedValue(lastResponse);
  await notificationService.initialize();
  const calls = (N.addNotificationResponseReceivedListener as jest.Mock).mock.calls;
  return calls[calls.length - 1][0] as (r: unknown) => void;
}

beforeEach(() => {
  jest.clearAllMocks();
  // the service is chatty — keep the test output readable
  jest.spyOn(console, 'log').mockImplementation(() => {});
  jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => {
  notificationService.cleanup(); // resets isInitialized so every test boots fresh
  jest.restoreAllMocks();
});

describe('push tap → deep link', () => {
  const gig = (subtype: string | undefined, extra: Record<string, unknown> = {}) => ({
    route: 'gig-details', params: { gigId: 'g1' }, notificationId: 'n1', ...(subtype ? { subtype } : {}), ...extra,
  });

  test.each([
    ['gig.application.shortlisted'],
    ['gig.application.hired'],
    ['gig.application.rejected'],
    ['gig.posted.by_followed'],
    ['gig.updated'],
  ])('%s with a subtype opens the gig (not the Gigs board)', async (subtype) => {
    const onTap = await boot();
    onTap(tapped(gig(subtype)));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1');
  });

  test('`params` serialized as a JSON string (FCM-style) resolves the same', async () => {
    const onTap = await boot();
    onTap(tapped(gig('gig.application.hired', { params: JSON.stringify({ gigId: 'g1' }) })));
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1');
  });

  test('the owner bell opens that gig\'s applicants, focused — with or without a subtype', async () => {
    const onTap = await boot();
    const params = { gigId: 'g1', applicationId: 'a1' };
    onTap(tapped({ route: 'gig-applications', params, subtype: 'gig.application.received' }));
    onTap(tapped({ route: 'gig-applications', params }));                        // today's push payload: no subtype
    onTap(tapped({ route: 'gig-applications', params: JSON.stringify(params) }));
    onTap(tapped({ route: 'gig-applications', params: { gigId: 'g1' } }));       // no applicationId → plain list
    expect(mockNavigate.mock.calls).toEqual([
      ['/gigs/g1/applicants?focus=a1'], ['/gigs/g1/applicants?focus=a1'], ['/gigs/g1/applicants?focus=a1'],
      ['/gigs/g1/applicants'],
    ]);
  });

  test('gig.cancelled stays on the board — its gig is hard-deleted, a detail link would 404', async () => {
    const onTap = await boot();
    onTap(tapped(gig('gig.cancelled')));
    onTap(tapped(gig('gig.cancelled', { params: JSON.stringify({ gigId: 'g1' }) })));
    expect(mockNavigate.mock.calls).toEqual([['gig-details'], ['gig-details']]);
  });

  test('a gig-details push with NO subtype (the payload contract today) fails closed to the board', async () => {
    const onTap = await boot();
    onTap(tapped(gig(undefined)));
    expect(mockNavigate).toHaveBeenCalledWith('gig-details');
  });

  test('a non-string subtype is ignored (fails closed)', async () => {
    const onTap = await boot();
    onTap(tapped(gig(undefined, { subtype: 42 })));
    onTap(tapped(gig(undefined, { subtype: { a: 1 } })));
    expect(mockNavigate.mock.calls).toEqual([['gig-details'], ['gig-details']]);
  });

  test('a missing / unsafe gigId or malformed params falls back to the route', async () => {
    const onTap = await boot();
    onTap(tapped(gig('gig.application.hired', { params: {} })));
    onTap(tapped(gig('gig.application.hired', { params: { gigId: '../x' } })));
    onTap(tapped(gig('gig.application.hired', { params: '{not json' })));
    onTap(tapped({ route: 'gig-details', subtype: 'gig.application.hired' }));   // no params key at all
    expect(mockNavigate.mock.calls).toEqual([['gig-details'], ['gig-details'], ['gig-details'], ['gig-details']]);
  });

  test('every other route is passed through untouched', async () => {
    const onTap = await boot();
    onTap(tapped({ route: 'chat', params: { conversationId: 'c1' }, subtype: 'message.new' }));
    onTap(tapped({ route: 'connections', subtype: 'connection.request' }));
    onTap(tapped({ route: 'event-details', params: { eventId: 'e1' }, subtype: 'event.updated' }));
    onTap(tapped({ route: '/gigs/g9' }));                                         // already a path
    expect(mockNavigate.mock.calls).toEqual([['chat'], ['connections'], ['event-details'], ['/gigs/g9']]);
  });

  test('no route (or no data at all) lands on the notifications screen', async () => {
    const onTap = await boot();
    onTap(tapped({ params: { gigId: 'g1' }, subtype: 'gig.application.hired' }));
    onTap(tapped(undefined));
    expect(mockNavigate.mock.calls).toEqual([['/notifications'], ['/notifications']]);
  });
});

describe('cold start (app launched by tapping a push)', () => {
  test('uses the same decision — the hired push opens the gig', async () => {
    await boot(tapped({ route: 'gig-details', params: { gigId: 'g1' }, subtype: 'gig.application.hired' }));
    expect(mockNavigate).toHaveBeenCalledTimes(1);
    expect(mockNavigate).toHaveBeenCalledWith('/gigs/g1');
  });

  test('a cancelled-gig push still lands on the board', async () => {
    await boot(tapped({ route: 'gig-details', params: { gigId: 'g1' }, subtype: 'gig.cancelled' }));
    expect(mockNavigate).toHaveBeenCalledWith('gig-details');
  });

  test('no launching notification → no navigation', async () => {
    await boot(null);
    expect(mockNavigate).not.toHaveBeenCalled();
  });
});

test('a foreground-delivered push does not navigate by itself', async () => {
  await boot();
  const calls = (N.addNotificationReceivedListener as jest.Mock).mock.calls;
  const onReceived = calls[calls.length - 1][0] as (n: unknown) => void;
  onReceived({ request: { content: { title: 't', body: 'b', data: { route: 'gig-details', params: { gigId: 'g1' } } } } });
  expect(mockNavigate).not.toHaveBeenCalled();
});
