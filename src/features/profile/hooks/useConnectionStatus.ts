import { useState, useEffect, useCallback } from 'react';
import { Alert } from 'react-native';
import { useAuthStore } from '@/stores/authStore';
import { useBlock } from '@/hooks/useBlock';
import connectionService from '@/services/connectionService';
import type { ConnectionContext } from '@/types/connection';
import { interpretConnectionError } from '@/utils/connectionErrors';

type ConnectionState = 'none' | 'pending' | 'connected' | 'following';

type UseConnectionStatusReturn = {
    connectionStatus: ConnectionState;
    isConnectionLoading: boolean;
    /** For 'none' — opens compose sheet. For 'pending'/'connected' — opens action menu dropdown. */
    handleConnect: () => void;
    /** Sends new request (called from compose sheet). */
    sendRequest: (message?: string, context?: ConnectionContext) => Promise<void>;
    /** Remove an accepted connection. */
    removeConnection: () => Promise<void>;
    /** Withdraw a pending outgoing request. */
    withdrawRequest: () => Promise<void>;
    /** You block this person. */
    isBlocked: boolean;
    /** False for guests and on your own page. */
    canBlock: boolean;
    /** Asks first, then blocks. Works without a connection. */
    block: (name: string) => Promise<void>;
    /** Asks first, then unblocks. */
    unblock: (name: string) => Promise<void>;
    /** Blocks without asking, for a screen that has its own question. */
    blockUser: () => Promise<void>;
    showRequestSheet: boolean;
    setShowRequestSheet: (v: boolean) => void;
    showActionMenu: boolean;
    setShowActionMenu: (v: boolean) => void;
};

export const useConnectionStatus = (
    profileId: string | undefined,
    isOwner: boolean
): UseConnectionStatusReturn => {
    const { user } = useAuthStore();
    const [connectionStatus, setConnectionStatus] = useState<ConnectionState>('none');
    const [isConnectionLoading, setIsConnectionLoading] = useState(false);
    const [connectionId, setConnectionId] = useState<string | null>(null);
    const [showRequestSheet, setShowRequestSheet] = useState(false);
    const [showActionMenu, setShowActionMenu] = useState(false);
    const { isBlocked, canBlock, busy: isBlockBusy, block, unblock, setBlocked } = useBlock(isOwner ? undefined : profileId);

    const handleConnect = useCallback(() => {
        if (!profileId) return;
        if (connectionStatus === 'none') {
            setShowRequestSheet(true);
        } else {
            // connected or pending — open action menu
            setShowActionMenu(true);
        }
    }, [profileId, connectionStatus]);

    const refreshStatus = useCallback(async () => {
        if (isOwner || !profileId || !user) return;
        try {
            const connections = await connectionService.getConnections();
            const existing = connections.find(
                (c: any) => c.requesterId?._id === profileId || c.recipientId?._id === profileId
            );
            if (existing) {
                setConnectionStatus('connected');
                setConnectionId(existing._id);
                return;
            }
            const sent = await connectionService.getSentConnectionRequests();
            const pending = sent.find(
                (r: any) => r.recipientId?._id === profileId || r.recipientId === profileId
            );
            setConnectionStatus(pending ? 'pending' : 'none');
            setConnectionId(pending?._id ?? null);
        } catch (err) {
            console.error('[useConnectionStatus] Failed to check status:', err);
        }
    }, [profileId, isOwner, user]);

    // A block ends the connection or request, and unblocking can bring a connection back.
    useEffect(() => {
        if (isBlocked) {
            setConnectionStatus('none');
            setConnectionId(null);
        } else {
            refreshStatus();
        }
    }, [isBlocked, refreshStatus]);

    const sendRequest = useCallback(async (message?: string, context?: ConnectionContext) => {
        if (!profileId || isConnectionLoading) return;
        try {
            setIsConnectionLoading(true);
            const result = await connectionService.sendConnectionRequest(profileId, message, context);
            setConnectionStatus('pending');
            setConnectionId(result.data?._id || result._id || null);
            setShowRequestSheet(false);
        } catch (err: any) {
            const info = interpretConnectionError(err);

            // 'already exists' → swallow, refresh to sync state
            if (info.swallow) {
                await refreshStatus();
                setShowRequestSheet(false);
                return;
            }

            // Close the sheet so the alert isn't stacked over a modal on iOS
            setShowRequestSheet(false);
            Alert.alert(info.title, info.message);
            console.warn('[useConnectionStatus] sendRequest rejected:', err?.response?.data?.code || err?.message);
        } finally {
            setIsConnectionLoading(false);
        }
    }, [profileId, isConnectionLoading, refreshStatus]);

    const removeConnection = useCallback(async () => {
        if (!connectionId || isConnectionLoading) return;
        try {
            setIsConnectionLoading(true);
            await connectionService.removeConnection(connectionId);
            setConnectionStatus('none');
            setConnectionId(null);
            setShowActionMenu(false);
        } catch (err) {
            console.error('[useConnectionStatus] Failed to remove:', err);
            throw err;
        } finally {
            setIsConnectionLoading(false);
        }
    }, [connectionId, isConnectionLoading]);

    const withdrawRequest = useCallback(async () => {
        if (!connectionId || isConnectionLoading) return;
        try {
            setIsConnectionLoading(true);
            // Use /withdraw (records withdrawnAt for cooldown) instead of DELETE
            await connectionService.withdrawConnectionRequest(connectionId);
            setConnectionStatus('none');
            setConnectionId(null);
            setShowActionMenu(false);
        } catch (err) {
            console.error('[useConnectionStatus] Failed to withdraw:', err);
            throw err;
        } finally {
            setIsConnectionLoading(false);
        }
    }, [connectionId, isConnectionLoading]);

    return {
        connectionStatus, isConnectionLoading: isConnectionLoading || isBlockBusy, handleConnect, sendRequest,
        removeConnection, withdrawRequest,
        isBlocked, canBlock, block, unblock, blockUser: () => setBlocked(true),
        showRequestSheet, setShowRequestSheet,
        showActionMenu, setShowActionMenu,
    };
};
