// src/stores/notificationsStore.ts
import { create } from 'zustand';
import { getNotifications, markNotificationAsRead, markAllNotificationsAsRead } from '@/services/api/notificationsApi';

// Notification type definition — mirrors backend INotification
export type Notification = {
    _id: string;
    userId: string;
    actorId?: string | {
        _id: string;
        displayName?: string;
        profileImageUrl?: string;
        artistType?: string;
    };
    type: 'connection' | 'message' | 'gig' | 'event' | 'payment' | 'contract' | 'follow' | 'system' | 'profile';
    subtype: string;
    title: string;
    message: string; // mapped from body on backend
    body?: string;   // raw field name from backend
    entityType?: 'gig' | 'event' | 'conversation' | 'contract';
    entityId?: string;
    data?: {
        route?: string;
        params?: Record<string, any>;
        [key: string]: any;
    };
    isRead: boolean;
    createdAt: string;
    updatedAt: string;
};

/**
 * Shape of the real-time payload the users-service emits over Socket.IO
 * (`notification:new`). It is a PARTIAL notification — note `id` (not `_id`),
 * `body` (not `message`), and no `isRead`/`actorId`/`updatedAt`.
 * See netsa-backend/users-service/src/notifications/notification.worker.ts.
 */
export type NotificationSocketPayload = {
    id: string;
    type: Notification['type'];
    subtype: string;
    title: string;
    body?: string;
    data?: Notification['data'];
    actor?: { _id: string; displayName?: string; profileImageUrl?: string } | null;
    createdAt: string;
};

/** Normalize a socket payload into a store Notification so it renders like a
 *  fetched one. The server now sends `actor`, so the card shows the real
 *  avatar + name-led copy ("{name} wants to connect") live, not the generic
 *  fallback. */
export function normalizeSocketNotification(p: NotificationSocketPayload): Notification {
    return {
        _id: p.id,
        userId: '',
        type: p.type,
        subtype: p.subtype,
        title: p.title,
        message: p.body ?? '',
        body: p.body,
        data: p.data,
        actorId: p.actor ?? undefined,
        isRead: false,
        createdAt: p.createdAt,
        updatedAt: p.createdAt,
    };
}

type NotificationsState = {
    // State
    notifications: Notification[];

    // Pagination state
    page: number;
    hasMore: boolean;
    isLoadingMore: boolean;

    // Actions
    fetchNotifications: () => Promise<void>;
    loadMore: () => Promise<void>; // Load next page for infinite scroll
    markAsRead: (notificationId: string) => Promise<void>;
    markAllAsRead: () => Promise<void>;
    incrementUnread: (notification: Notification) => void; // For socket events
    resetUnread: () => void; // When notification screen opens

    // Connection requests the user has already accepted/declined this session,
    // keyed by connectionId → outcome. Kept OUT of `notifications` on purpose:
    // the server keeps returning the original request row on every fetch, so the
    // card reads this map (not ephemeral component state) to know it's resolved.
    respondedConnections: Record<string, 'accepted' | 'rejected'>;
    markConnectionResponded: (connectionId: string, outcome: 'accepted' | 'rejected') => void;

    // Internal state management
    isLoading: boolean;
    error: string | null;
    reset: () => void; // When the signed-in account changes
};

// Counts resets, so a reply asked for before one is thrown away.
let resetCount = 0;

export const useNotificationsStore = create<NotificationsState>((set, get) => ({
    // Initial state
    notifications: [],
    respondedConnections: {},
    isLoading: false,
    error: null,

    // Pagination state
    page: 1,
    hasMore: true,
    isLoadingMore: false,

    reset: () => {
        resetCount += 1;
        set({
            notifications: [],
            respondedConnections: {},
            isLoading: false,
            error: null,
            page: 1,
            hasMore: true,
            isLoadingMore: false,
        });
    },

    // Fetch all notifications from the API (first page)
    fetchNotifications: async () => {
        const askedAt = resetCount;
        set({ isLoading: true, error: null, page: 1 });

        try {
            const response = await getNotifications({ page: 1, limit: 20 });
            if (askedAt !== resetCount) return;

            set({
                notifications: response.data,
                hasMore: response.hasMore,
                page: 1,
                isLoading: false
            });

            console.log(`Fetched ${response.data.length} notifications from API`);
        } catch (error: any) {
            const serverMsg = error.response?.data?.msg || error.response?.data?.message || (error.response?.data?.errors && error.response.data.errors[0]?.message);
            console.error('Failed to fetch notifications:', serverMsg || error.message);
            if (askedAt !== resetCount) return;
            set({
                error: serverMsg || error.message || 'Failed to fetch notifications',
                isLoading: false
            });
        }
    },

    // Load more notifications for infinite scroll
    loadMore: async () => {
        const { hasMore, isLoadingMore, page } = get();

        // Don't load if already loading or no more data
        if (isLoadingMore || !hasMore) return;

        const askedAt = resetCount;
        set({ isLoadingMore: true, error: null });

        try {
            const nextPage = page + 1;

            const response = await getNotifications({ page: nextPage, limit: 20 });
            if (askedAt !== resetCount) return;

            set(state => ({
                notifications: [...state.notifications, ...response.data],
                hasMore: response.hasMore,
                page: nextPage,
                isLoadingMore: false
            }));

            console.log(`Loaded ${response.data.length} more notifications (page ${nextPage})`);
        } catch (error: any) {
            const serverMsg = error.response?.data?.msg || error.response?.data?.message || (error.response?.data?.errors && error.response.data.errors[0]?.message);
            console.error('Failed to load more notifications:', serverMsg || error.message);
            if (askedAt !== resetCount) return;
            set({
                error: serverMsg || error.message || 'Failed to load more notifications',
                isLoadingMore: false
            });
        }
    },

    // Mark a single notification as read
    markAsRead: async (notificationId: string) => {
        try {
            // Optimistically update UI
            set(state => ({
                notifications: state.notifications.map(n =>
                    n._id === notificationId ? { ...n, isRead: true } : n
                )
            }));

            // Call API to persist the change
            await markNotificationAsRead(notificationId);

            console.log(`Marked notification ${notificationId} as read`);
        } catch (error: any) {
            const serverMsg = error.response?.data?.msg || error.response?.data?.message || (error.response?.data?.errors && error.response.data.errors[0]?.message);
            console.error('Failed to mark notification as read:', serverMsg || error.message);
            // Revert optimistic update on error
            get().fetchNotifications();
        }
    },

    // Mark all notifications as read
    markAllAsRead: async () => {
        try {
            // Optimistically update UI
            set(state => ({
                notifications: state.notifications.map(n => ({ ...n, isRead: true }))
            }));

            // Call API to persist the change
            await markAllNotificationsAsRead();

            console.log('Marked all notifications as read');
        } catch (error: any) {
            const serverMsg = error.response?.data?.msg || error.response?.data?.message || (error.response?.data?.errors && error.response.data.errors[0]?.message);
            console.error('Failed to mark all notifications as read:', serverMsg || error.message);
            // Revert optimistic update on error
            get().fetchNotifications();
        }
    },

    // Prepend a new notification received in real time via socket.
    // Deduped by _id so a socket insert + a later fetch (or a double emit)
    // can't create a duplicate row. For a connection request, also supersede any
    // prior request card for the same connection (a re-send reuses the connectionId)
    // and clear its stale accepted/declined flag, so a fresh request shows as one
    // clean pending row — not "Request declined" on a brand-new request.
    incrementUnread: (notification: Notification) => {
        set(state => {
            if (state.notifications.some(n => n._id === notification._id)) return state;

            const cid = notification.subtype === 'connection.request'
                ? notification.data?.params?.connectionId
                : undefined;
            if (typeof cid !== 'string') {
                return { notifications: [notification, ...state.notifications] };
            }

            const notifications = [
                notification,
                ...state.notifications.filter(n => n.data?.params?.connectionId !== cid),
            ];
            const { [cid]: _stale, ...respondedConnections } = state.respondedConnections;
            return { notifications, respondedConnections };
        });
    },

    // Reset unread count when notification screen opens
    // This marks all current notifications as read locally and syncs with server
    resetUnread: () => {
        const unreadNotifications = get().notifications.filter(n => !n.isRead);

        if (unreadNotifications.length > 0) {
            // Mark all as read in the UI immediately
            set(state => ({
                notifications: state.notifications.map(n => ({ ...n, isRead: true }))
            }));

            // Sync with server in the background
            get().markAllAsRead();
        }
    },

    // Record that the user accepted/declined a connection request. Lives OUTSIDE
    // `notifications` so a later fetchNotifications (which still returns the
    // original request row) can't resurrect the Accept/Decline buttons.
    markConnectionResponded: (connectionId, outcome) => {
        set(state => ({
            respondedConnections: { ...state.respondedConnections, [connectionId]: outcome },
        }));
    },
}));

export default useNotificationsStore;
