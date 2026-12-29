import type { QueryClient } from '@tanstack/react-query';

import { queryKeys } from '@/constants/queryKeys';
import { userKeys } from '@/hooks/useUser';
import { useAuthStore } from '@/stores/authStore';

type AuthSnapshot = ReturnType<typeof useAuthStore.getState>;

// The signed-in account's own records sit under fixed keys, shared by every account.
const OWN_RECORD_KEYS = [
  queryKeys.artist.hero(),
  queryKeys.hirer.hero(),
  ['organizer', 'me'], // useOrganizer
];

// Who the app is signed in as, or null when signed out. Some stored user objects
// carry `id` rather than `_id`.
const signedInAs = ({ accessToken, user }: AuthSnapshot): string | null =>
  accessToken ? String(user?._id ?? (user as any)?.id ?? '') : null;

/**
 * A profile response depends on who asked for it, so cached copies must not
 * outlive a sign-in, sign-out or account switch. Saving a profile keeps the same
 * account and leaves the cache alone. Returns the unsubscribe function.
 */
export function resetProfileCacheOnAccountChange(queryClient: QueryClient): () => void {
  return useAuthStore.subscribe((state, previous) => {
    if (signedInAs(state) === signedInAs(previous)) return;
    // Keyed by profile id: an open profile clears at once and loads again.
    queryClient.resetQueries({ queryKey: userKeys.all });
    // Dropped, not reloaded: a reload now could ask for the old id, or ask signed out.
    OWN_RECORD_KEYS.forEach((queryKey) => queryClient.removeQueries({ queryKey }));
  });
}
