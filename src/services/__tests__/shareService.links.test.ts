// Shared links must open on the live site.
import { generateEventShareContent, generateGigShareContent, generateProfileShareContent } from '../shareService';

jest.mock('expo-linking', () => ({}));
jest.mock('expo-sharing', () => ({}));
jest.mock('expo-clipboard', () => ({}));

it.each([
    ['a gig', generateGigShareContent({ _id: 'g1' }), 'https://netsa.app/gigs/g1'],
    ['an event', generateEventShareContent({ _id: 'e1' }), 'https://netsa.app/events/e1'],
    ['a profile', generateProfileShareContent({ _id: 'u1' }), 'https://netsa.app/profile/u1'],
    ['a profile that did not load', generateProfileShareContent(null), 'https://netsa.app'],
])('links to %s on netsa.app', (_what, content, url) => {
    expect(content.url).toBe(url);
});
