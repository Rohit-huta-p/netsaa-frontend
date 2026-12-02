import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import gigService from '../services/gigService';
import { Gig } from '../types/gig';
import { useRouter } from 'expo-router';
import { FilterState } from '../types/filters';
import {
    artistValues,
    payValue,
    cityValues,
    isRemote,
    expValues,
    sortValue,
    emptyGigFilters,
} from '../components/gigs/discovery/gigFilterOptions';

/**
 * Gig search request interface
 */
export interface GigSearchRequest {
    q?: string;
    filters?: FilterState;
    page?: number;
    pageSize?: number;
}

// Keys
export const gigKeys = {
    all: ['gigs'] as const,
    lists: () => [...gigKeys.all, 'list'] as const,
    list: (params?: Record<string, any>) => [...gigKeys.lists(), params] as const,
    details: () => [...gigKeys.all, 'detail'] as const,
    detail: (id: string) => [...gigKeys.details(), id] as const,
    organizer: (organizerId: string) => [...gigKeys.all, 'organizer', organizerId] as const,
};

/**
 * Map the board's query + FilterState to the gigs-service GET /gigs query params.
 * Mirrors the events board (useEventsList): multi-selects become CSV, and empty
 * facets drop out (axios omits `undefined`), so a bare mount sends just paging.
 */
const buildGigListParams = (q: string, filters?: FilterState) => {
    const f = filters ?? emptyGigFilters();
    const crafts = artistValues(f);
    const cities = cityValues(f);
    const exps = expValues(f);
    const pay = Number(payValue(f));
    const sort = sortValue(f);
    return {
        q: q.trim() || undefined,
        artistType: crafts.length ? crafts.join(',') : undefined,
        city: cities.length ? cities.join(',') : undefined,
        remote: isRemote(f) ? true : undefined,
        minPay: pay > 0 ? pay : undefined,
        experience: exps.length ? exps.join(',') : undefined,
        sort: sort !== 'relevance' ? sort : undefined,
    };
};

/**
 * Hook for fetching gigs.
 *
 * Always hits gigs-service GET /gigs (basic Mongo), passing `q` + the board
 * filters as query params — the same single-path model as the events board
 * (useEventsList). The Atlas search-service is no longer used here; the global
 * /search screen still uses it via useSearchQueries.
 *
 * @param request - Search request with q, filters, page, pageSize
 */
export const useGigs = (request?: GigSearchRequest) => {
    const { q = '', filters, page = 1, pageSize = 20 } = request || {};
    const params = { ...buildGigListParams(q, filters), page, pageSize };

    return useQuery({
        queryKey: gigKeys.list(params),
        queryFn: async () => {
            const res = await gigService.getAllGigs(params);
            return res.data.gigs;
        },
        // Keep previous data while fetching new results
        placeholderData: (previousData) => previousData,
    });
};

export const useOrganizerGigs = (organizerId: string) => {
    return useQuery({
        queryKey: gigKeys.organizer(organizerId),
        // Backend resolves the organizer from req.user._id now; organizerId is retained
        // as the cache key + enabled gate so the hook signature stays stable.
        queryFn: () => gigService.getOrganizerGigs().then(res => res.data.gigs), // Normalized response
        enabled: !!organizerId,
    });
};

export const useGig = (id: string) => {
    return useQuery({
        queryKey: gigKeys.detail(id),
        queryFn: () => gigService.getGigById(id).then(res => res.data),
        enabled: !!id,
    });
};

// Mutations
export const useCreateGig = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (data: Partial<Gig>) => gigService.createGig(data).then(res => res.data),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: gigKeys.lists() });
        },
    });
};

export const useApplyToGig = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (variables: { id: string; payload: { coverNote: string; portfolioLinks?: string[] } }) =>
            gigService.applyToGig(variables.id, variables.payload),
        onSuccess: (data, variables) => {
            queryClient.invalidateQueries({ queryKey: gigKeys.detail(variables.id) });
        },
    });
};

export const useUpdateGig = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (variables: { id: string; payload: Partial<Gig> }) =>
            gigService.updateGig(variables.id, variables.payload),
        onSuccess: (data, variables) => {
            queryClient.invalidateQueries({ queryKey: gigKeys.detail(variables.id) });
            queryClient.invalidateQueries({ queryKey: gigKeys.lists() });
        },
    });
};

export const useDeleteGig = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: (id: string) => gigService.deleteGig(id),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: gigKeys.lists() });
        },
    });
};
