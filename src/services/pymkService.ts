import { API_SEARCH_URL } from '@/lib/constants';
import axios from 'axios';
import { useAuthStore } from '../stores/authStore';

const getDiscoverBaseUrl = () => {
    return API_SEARCH_URL;
};

const DISCOVER_API = axios.create({
    timeout: 15000,
    baseURL: getDiscoverBaseUrl(),
});

DISCOVER_API.interceptors.request.use((config) => {
    const token = useAuthStore.getState().accessToken;
    if (token) {
        config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
});

export const pymkService = {
    /**
     * Fetch People You May Know list.
     * GET /discover/pymk?viewerId=...&page=...&pageSize=...
     * search-service has no auth middleware, so the viewer is identified by the
     * viewerId query param (the Bearer token is attached but not decoded there).
     */
    list: async (page = 1, pageSize = 10) => {
        const viewerId = (useAuthStore.getState().user as any)?._id as string | undefined;
        const { data } = await DISCOVER_API.get('/discover/pymk', {
            params: { viewerId, page, pageSize },
        });
        return data;
    },

    /**
     * Dismiss a PYMK suggestion for the current user.
     * POST /pymk/dismiss { viewerId, artistId }
     */
    dismiss: async (artistId: string) => {
        const viewerId = (useAuthStore.getState().user as any)?._id as string | undefined;
        const { data } = await DISCOVER_API.post('/pymk/dismiss', { viewerId, artistId });
        return data;
    },
};
