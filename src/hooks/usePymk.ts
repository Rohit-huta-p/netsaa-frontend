import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { pymkService } from '@/services/pymkService';
import { SEARCH_SERVICE_ENABLED } from '@/lib/constants';

const STALE_HOUR_MS = 60 * 60 * 1000;

export function usePymk(page = 1, pageSize = 10) {
  return useQuery({
    queryKey: ['pymk', page, pageSize],
    queryFn: () => pymkService.list(page, pageSize),
    // pymkService hits search-service (/discover/pymk); gated by the MVP
    // kill-switch so the Network "Discover people" carousel fires no request
    // (and, with no data, the carousel degrades to hidden). Reversible.
    enabled: SEARCH_SERVICE_ENABLED,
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
