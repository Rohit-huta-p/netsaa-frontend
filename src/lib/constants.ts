import Constants from 'expo-constants';
import { Platform } from 'react-native';

// ── Backend host resolution ──────────────────────────────────────────────────
// Dev talks to the local backend on the dev machine. The machine's IP is
// discovered automatically from Metro (expo-constants `hostUri`), so local dev —
// web AND native (incl. `expo start --lan` on a device) — just works on any
// network, with no IP to maintain. Production builds (and the
// EXPO_PUBLIC_USE_PROD_API escape hatch) use the deployed URLs.

/** The dev machine's host/IP (discovered from Metro), or null if unknown. */
function devHost(): string | null {
    // Explicit override wins — e.g. the backend runs on a different machine
    // than Metro. Normally leave this unset and let auto-detect do its job.
    if (process.env.EXPO_PUBLIC_DEV_IP) return process.env.EXPO_PUBLIC_DEV_IP;

    // Web: the browser already loaded from the right host.
    if (Platform.OS === 'web' && typeof window !== 'undefined') {
        return window.location.hostname || null;
    }

    // Native: Metro serves the bundle from the dev machine, so its IP is the
    // manifest host (e.g. "172.20.10.11:8081"). This follows your IP automatically
    // because Metro re-advertises it every time the app connects — change Wi-Fi or
    // hotspot and a reload is all it takes.
    const expo: any = Constants;
    const hostUri =
        expo.expoConfig?.hostUri ??
        expo.expoGoConfig?.debuggerHost ??
        expo.manifest?.debuggerHost ??
        null;
    if (!hostUri) return null;
    // Strip any scheme / path / port → bare host or IP.
    const host = String(hostUri).replace(/^[a-z]+:\/\//i, '').split('/')[0].split(':')[0].trim();
    return host || null;
}

// Set EXPO_PUBLIC_USE_PROD_API=1 to hit the deployed (prod) APIs even in a dev build.
const USE_PROD_API =
    process.env.EXPO_PUBLIC_USE_PROD_API === '1' ||
    process.env.EXPO_PUBLIC_USE_PROD_API === 'true';

function url(prod: string, localPath: string): string {
    if (__DEV__ && !USE_PROD_API) {
        const host = devHost();
        if (host) return `http://${host}${localPath}`;
    }
    return prod;
}

// Includes /api suffix — use for axios baseURL on users-service routes
export const API_URL = url('https://netsaa-backend.onrender.com/api', ':5001/api');

// No /api suffix — use for socket.io connection
export const SOCKET_URL = url('https://netsaa-backend.onrender.com', ':5001');

export const API_GIGS_URL = url('https://netsaa-gigs-service.onrender.com/v1', ':5002/v1');
export const API_EVENTS_URL = url('https://netsaa-events-service.onrender.com', ':5010');
export const API_SEARCH_URL = url('https://netsaa-search-service.onrender.com', ':5003');

/**
 * Master kill-switch for every surface that talks to the search-service
 * (API_SEARCH_URL / netsaa-search-service). MVP: OFF — the service is being
 * turned off to cut hosting cost, so the app must make ZERO network calls to it.
 *
 * When false, these four features are hidden (components kept, not deleted, so
 * the whole thing is reversible by flipping this flag):
 *   1. Global /search screen (useSearchPeople/Gigs/Events) + its Navbar entries
 *   2. Navbar typeahead/preview dropdown (useSearchPreview / useSearchTypeahead)
 *   3. PYMK rails that hit search-service — the Network "Discover people"
 *      carousel (usePymk → pymkService /discover/pymk). NB the search-board
 *      PymkRail uses connectionService.getPYMK → users-service, NOT this service.
 *   4. Similar artists rail + see-all page (useSimilar → /discover/similar)
 *   (plus the event composer's "Featuring" people-pick, which shares
 *    useSearchPeople — the plain-name + invite fallback still works.)
 *
 * The guarantee lives at the React Query layer: every search-service hook ANDs
 * its `enabled` with this flag, so no request can fire regardless of UI. The
 * entry-point UI is hidden on top so there are no dead affordances.
 *
 * Flip on per build with EXPO_PUBLIC_SEARCH_SERVICE_ENABLED=1 (and bring the
 * search-service back up) to restore all of the above. Mirrors the
 * EVENT_WAITLIST_ENABLED / EVENT_EDIT_IN_PREVIEW park patterns above/below.
 */
export const SEARCH_SERVICE_ENABLED =
  process.env.EXPO_PUBLIC_SEARCH_SERVICE_ENABLED === '1' ||
  process.env.EXPO_PUBLIC_SEARCH_SERVICE_ENABLED === 'true';
// NOTE: media-service's Render public URL is netsaa-backend-yvy9, NOT netsaa-media-service
// (that host has no service behind it). Don't "correct" this back without checking Render.
export const API_MEDIA_URL = url('https://netsaa-backend-yvy9.onrender.com/v1', ':5004/v1');

/**
 * Master kill-switch for the event-waitlist concept (MVP: OFF), mirroring the INVITES_ENABLED
 * park pattern. When false, no surface offers a waitlist: the register "Event is full" CTA
 * reads "Sold out" (no join), the host hub + See-all drop the Waitlist tab/group/Promote, and
 * the home "Seat open · confirm" pill never appears. The code is kept, not deleted — flip this
 * to true (and set EVENTS_WAITLIST_ENABLED=1 on events-service) to bring the feature back.
 */
export const EVENT_WAITLIST_ENABLED = false;

/**
 * "Edit in Preview" — host edits an event in place on its own Artists-view page
 * (EventDetailViewer in `edit` mode) instead of the composer wizard. Ships OFF; the
 * old `/events/:id/edit` → ComposerV4 wizard stays the working fallback. Flip on per
 * build with EXPO_PUBLIC_EVENT_EDIT_IN_PREVIEW=1 (mirrors the EXPO_PUBLIC_USE_PROD_API
 * env pattern above). First slice = inline text (title/tagline/About/price + the
 * What's-included and Day-by-day lists); host-only zone + focused sheets land later.
 */
export const EVENT_EDIT_IN_PREVIEW =
  process.env.EXPO_PUBLIC_EVENT_EDIT_IN_PREVIEW === '1' ||
  process.env.EXPO_PUBLIC_EVENT_EDIT_IN_PREVIEW === 'true';

/**
 * Landing hero V2 — swaps the web landing's opening hero (app/index.web.tsx) for the
 * "NETSA · Every gig, every event — one tap." hero (ported from the stage-landing mockup):
 * big Playfair wordmark, gold-accent tagline, two ghost CTAs with vertical-ticker words +
 * peach chips, on the dark-red textured backdrop. Ships OFF — the current
 * "THE STAGE IS REVOLUTIONIZED" hero stays the default. Flip on per build with
 * EXPO_PUBLIC_LANDING_HERO_V2=1, or preview live without a rebuild via the `?hero=v2`
 * query param (`?hero=v1` forces the old hero). Web-only; native skips the landing.
 */
export const LANDING_HERO_V2 =
  process.env.EXPO_PUBLIC_LANDING_HERO_V2 === '1' ||
  process.env.EXPO_PUBLIC_LANDING_HERO_V2 === 'true';

/**
 * Guided sign-up: sign-up asks one question at a time in a bottom sheet
 * (src/components/auth/guided/). Ships OFF until you turn it on: EXPO_PUBLIC_GUIDED_SIGNUP=1.
 */
export const GUIDED_SIGNUP_ENABLED =
  process.env.EXPO_PUBLIC_GUIDED_SIGNUP === '1' ||
  process.env.EXPO_PUBLIC_GUIDED_SIGNUP === 'true';
