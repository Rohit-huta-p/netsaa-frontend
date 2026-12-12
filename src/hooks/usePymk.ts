import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pymkService } from '@/services/pymkService';
import { useAuthStore } from '@/stores/authStore';
import { SEARCH_SERVICE_ENABLED } from '@/lib/constants';

const STALE_HOUR_MS = 60 * 60 * 1000;

export function usePymk(page = 1, pageSize = 10) {
  // Key on the viewer so switching accounts doesn't serve the previous user's
  // cached suggestions (staleTime is 1h), and skip the fetch when logged out.
  const { user } = useAuthStore();
  const meId = (user as any)?._id as string | undefined;
  return useQuery({
    queryKey: ['pymk', meId, page, pageSize],
    queryFn: () => pymkService.list(page, pageSize),
    // pymkService hits search-service (/discover/pymk); gated by the MVP
    // kill-switch so the Network "Discover people" carousel fires no request
    // (and, with no data, the carousel degrades to hidden). Reversible. Also
    // needs a signed-in viewer (the endpoint is keyed by viewerId).
    enabled: SEARCH_SERVICE_ENABLED && !!meId,
    staleTime: STALE_HOUR_MS,
  });
}

export function useDismissPymk() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (artistId: string) => pymkService.dismiss(artistId),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pymk'] }),
  });
}
