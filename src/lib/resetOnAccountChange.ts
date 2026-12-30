import type { QueryClient, QueryFilters } from '@tanstack/react-query';

import { clearRecent } from '@/components/search/board/RecentSearches';
import { userKeys } from '@/hooks/useUser';
import { socketService } from '@/services/socketService';
import { useAuthStore } from '@/stores/authStore';
import { useNotificationsStore } from '@/stores/notificationsStore';
import { usePayoutWizardStore } from '@/stores/payoutWizardStore';

type AuthSnapshot = ReturnType<typeof useAuthStore.getState>;

// Who the app is signed in as, or null when signed out. Some stored user objects
// carry `id` rather than `_id`.
const signedInAs = ({ accessToken, user }: AuthSnapshot): string | null =>
  accessToken ? String(user?._id ?? (user as any)?.id ?? '') : null;

// Every query but the profiles. Their keys mostly don't say which account asked.
const ALL_BUT_PROFILES: QueryFilters = {
  predicate: (query) => query.queryKey[0] !== userKeys.all[0],
};

/**
 * What was loaded or typed under one account must not be shown to the next, so a
 * sign-in, sign-out or account switch drops it. Saving a profile keeps the same
 * account and leaves everything alone. Returns the unsubscribe function.
 */
export function resetOnAccountChange(queryClient: QueryClient): () => void {
  return useAuthStore.subscribe((state, previous) => {
    const before = signedInAs(previous);
    if (signedInAs(state) === before) return;

    // Profiles are keyed by profile id: an open profile clears at once and loads again.
    queryClient.resetQueries({ queryKey: userKeys.all });

    // The rest is not asked for again from here: a request made now could use the
    // old id, or go out signed out. reset() first, because removing alone leaves a
    // mounted screen showing what it already has.
    queryClient.getQueryCache().findAll(ALL_BUT_PROFILES).forEach((query) => query.reset());
    queryClient.removeQueries(ALL_BUT_PROFILES);

    useNotificationsStore.getState().reset();
    usePayoutWizardStore.getState().reset();

    // Only when an account leaves: at launch and at sign-in there is none before.
    if (before) {
      // A live socket stays signed in as whoever opened it; the root layout opens a new one.
      socketService.disconnect();
      // Kept on the device, under no account id.
      clearRecent();
    }
  });
}
