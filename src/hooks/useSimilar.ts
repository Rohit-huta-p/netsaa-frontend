import { useQuery } from '@tanstack/react-query';
import { similarService } from '@/services/similarService';
import { SEARCH_SERVICE_ENABLED } from '@/lib/constants';

const STALE_DAY_MS = 24 * 60 * 60 * 1000;

export function useSimilarRail(artistId: string, limit = 6) {
  return useQuery({
    queryKey: ['similar', 'rail', artistId, limit],
    queryFn: () => similarService.rail(artistId, limit),
    enabled: SEARCH_SERVICE_ENABLED && !!artistId,
    staleTime: STALE_DAY_MS,
  });
}

export function useSimilarPage(artistId: string, page: number, pageSize = 20) {
  return useQuery({
    queryKey: ['similar', 'page', artistId, page, pageSize],
    queryFn: () => similarService.page(artistId, page, pageSize),
    enabled: SEARCH_SERVICE_ENABLED && !!artistId,
  });
}
