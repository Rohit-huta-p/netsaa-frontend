import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import gigService from '../services/gigService';
import { queryKeys } from '../constants/queryKeys';

export const useGigApplications = (gigId: string) => {
    return useQuery({
        queryKey: ['gigApplications', gigId],
        queryFn: () => gigService.getGigApplications(gigId),
        enabled: !!gigId,
    });
};

export const useUpdateApplicationStatus = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({
            applicationId,
            status,
            paymentMethod,
        }: {
            applicationId: string;
            status: string;
            // Optional — passed when transitioning to 'hired' so the
            // hirer's payment-route intent is persisted alongside the
            // status flip. Backend accepts on_platform | off_platform.
            paymentMethod?: 'on_platform' | 'off_platform';
        }) => gigService.updateApplicationStatus(applicationId, status, paymentMethod),
        onSuccess: (_, variables) => {
            // A status change (shortlist / hire / reject / remove-hire) also flips
            // the gig itself on the backend (hire → auto-close when filled;
            // remove-hire → reopen a closed gig) and moves the applicant between
            // the status-filtered inbox buckets. Invalidating only
            // ['gigApplications'] left the owner-hub gig-status pill + applicant
            // counts stale for up to the query staleTime. Also invalidate the
            // applicants inbox, the organizer gig list, and gig detail so the hub
            // and detail reflect the new state immediately (Gig-QA blocker #8).
            queryClient.invalidateQueries({ queryKey: ['gigApplications'] });
            queryClient.invalidateQueries({ queryKey: queryKeys.hirer.applicants() });
            queryClient.invalidateQueries({ queryKey: queryKeys.hirer.postedGigs() });
            queryClient.invalidateQueries({ queryKey: ['gigs', 'detail'] });
        },
    });
};

export const useApplyToGig = () => {
    const queryClient = useQueryClient();

    return useMutation({
        mutationFn: ({ gigId, payload }: { gigId: string; payload: { coverNote: string; portfolioLinks?: string[]; proposedRate?: number; termsAcknowledged?: boolean; contractTier?: string; source?: string } }) =>
            gigService.applyToGig(gigId, payload),
        onSuccess: (_, variables) => {
            // Invalidate queries to refresh data if needed (e.g., if we show "Applied" status on gig details)
            // Fix: Must match useGigs keys -> ['gigs', 'detail', id]
            queryClient.invalidateQueries({ queryKey: ['gigs', 'detail', variables.gigId] });
            queryClient.invalidateQueries({ queryKey: ['gigApplications', variables.gigId] });
        },
    });
};

// Hook to get a specific application for profile context card
export const useApplicationContext = (gigId: string, applicationId: string) => {
    return useQuery({
        queryKey: ['applicationContext', gigId, applicationId],
        queryFn: async () => {
            // Fetch all applications for the gig and find the specific one
            const applications = await gigService.getGigApplications(gigId);
            return applications?.find((app: any) => app._id === applicationId) || null;
        },
        enabled: !!gigId && !!applicationId,
    });
};
