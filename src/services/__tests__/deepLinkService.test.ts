/* deepLinkService.navigateToRoute(route) has no params channel — it takes ONE string.
 * That is why the notification tap helper (resolveNotifTarget) hands it a concrete
 * `/gigs/<id>[/applicants]` path instead of a route name. These tests pin the three
 * facts that design relies on: concrete paths pass straight through, route NAMES
 * still collapse to the Gigs board (so the helper really is needed), and a concrete
 * path survives the cold-start auth-hydration queue. */

const mockPush = jest.fn();
const mockAuth: { isHydrated: boolean; accessToken: string | null } = { isHydrated: true, accessToken: 'tok' };

jest.mock('expo-router', () => ({ router: { push: (r: string) => mockPush(r) } }));
jest.mock('@/stores/authStore', () => ({
  __esModule: true,
  default: { getState: () => mockAuth },
}));

import { deepLinkService } from '../deepLinkService';

let warn: jest.SpyInstance;
const warnedUnrecognised = () =>
  warn.mock.calls.some(([msg]) => typeof msg === 'string' && msg.includes('Route pattern not recognized'));

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.isHydrated = true;
  mockAuth.accessToken = 'tok';
  deepLinkService.clearPendingNavigation();
  jest.spyOn(console, 'log').mockImplementation(() => {});
  warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
});
afterEach(() => jest.restoreAllMocks());

describe('navigateToRoute — concrete paths', () => {
  test('/gigs/<id> is pushed as-is and is a recognised pattern', () => {
    deepLinkService.navigateToRoute('/gigs/g1');
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/gigs/g1');
    expect(warnedUnrecognised()).toBe(false);
  });

  test('/gigs/<id>/applicants (the gig-applications bell) is pushed as-is and is a recognised pattern', () => {
    deepLinkService.navigateToRoute('/gigs/g1/applicants');
    expect(mockPush).toHaveBeenCalledWith('/gigs/g1/applicants');
    expect(warnedUnrecognised()).toBe(false);
  });

  test('/gigs/<id>/applicants?focus=<applicationId> (the focused owner bell) is pushed as-is and recognised', () => {
    deepLinkService.navigateToRoute('/gigs/g1/applicants?focus=app7');
    expect(mockPush).toHaveBeenCalledWith('/gigs/g1/applicants?focus=app7');
    expect(warnedUnrecognised()).toBe(false);
  });

  test('control: an unknown sub-path still navigates, but is flagged as unrecognised', () => {
    deepLinkService.navigateToRoute('/gigs/g1/unknown');
    expect(mockPush).toHaveBeenCalledWith('/gigs/g1/unknown');
    expect(warnedUnrecognised()).toBe(true);
  });
});

describe('navigateToRoute — route NAMES (why the tap helper hands over a concrete path)', () => {
  test('gig-details and gig-applications both collapse to the Gigs board — the gigId is dropped', () => {
    deepLinkService.navigateToRoute('gig-details');
    deepLinkService.navigateToRoute('gig-applications');
    expect(mockPush.mock.calls).toEqual([['/(app)/gigs'], ['/(app)/gigs']]);
  });
});

describe('cold start — auth not hydrated yet', () => {
  test('a concrete path is queued, then pushed exactly once after hydration', () => {
    mockAuth.isHydrated = false;
    mockAuth.accessToken = null;
    deepLinkService.navigateToRoute('/gigs/g1/applicants');
    expect(mockPush).not.toHaveBeenCalled();
    expect(deepLinkService.getPendingRoute()).toBe('/gigs/g1/applicants');

    mockAuth.isHydrated = true;
    mockAuth.accessToken = 'tok';
    deepLinkService.processPendingNavigation();
    expect(mockPush).toHaveBeenCalledTimes(1);
    expect(mockPush).toHaveBeenCalledWith('/gigs/g1/applicants');
    expect(deepLinkService.getPendingRoute()).toBeNull();

    deepLinkService.processPendingNavigation();   // nothing left to replay
    expect(mockPush).toHaveBeenCalledTimes(1);
  });

  test('if hydration finds no session, the queued route is dropped and nothing is pushed', () => {
    mockAuth.isHydrated = false;
    deepLinkService.navigateToRoute('/gigs/g1');
    expect(deepLinkService.getPendingRoute()).toBe('/gigs/g1');

    mockAuth.isHydrated = true;
    mockAuth.accessToken = null;
    deepLinkService.processPendingNavigation();
    expect(mockPush).not.toHaveBeenCalled();
    expect(deepLinkService.getPendingRoute()).toBeNull();
  });
});

test('signed out: nothing is pushed and nothing is queued', () => {
  mockAuth.accessToken = null;
  deepLinkService.navigateToRoute('/gigs/g1');
  expect(mockPush).not.toHaveBeenCalled();
  expect(deepLinkService.getPendingRoute()).toBeNull();
});
