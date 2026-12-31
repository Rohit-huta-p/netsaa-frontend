import React from 'react';
import { act, renderHook, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import connectionService from '@/services/connectionService';
import { useConnectionStatus } from '@/features/profile/hooks/useConnectionStatus';
import { useBlock } from '../useBlock';

let mockMe: { _id: string } | null;
jest.mock('@/stores/authStore', () => ({
    useAuthStore: (pick?: (s: any) => any) => (pick ? pick({ user: mockMe }) : { user: mockMe }),
}));

/** What the person answers in the confirm dialog. */
const mockConfirm = jest.fn();
jest.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => mockConfirm }));

jest.mock('@/services/connectionService', () => ({
    __esModule: true,
    default: {
        hasBlocked: jest.fn(),
        blockUserDirect: jest.fn(),
        unblockUser: jest.fn(),
        getConnections: jest.fn(),
        getSentConnectionRequests: jest.fn(),
    },
}));
const service = connectionService as jest.Mocked<typeof connectionService>;

/** Everything rendered through one `show` shares a cache, like the screens of the app. */
const show = () => {
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const wrapper = ({ children }: { children: React.ReactNode }) => (
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
    );
    return <T,>(hook: () => T) => renderHook(hook, { wrapper }).result;
};

beforeEach(() => {
    jest.clearAllMocks();
    mockMe = { _id: 'artist' };
    mockConfirm.mockResolvedValue(true);
    service.hasBlocked.mockResolvedValue(false);
    service.blockUserDirect.mockResolvedValue({});
    service.unblockUser.mockResolvedValue({});
    service.getConnections.mockResolvedValue([]);
    service.getSentConnectionRequests.mockResolvedValue([]);
});

describe('useBlock', () => {
    it('asks first, then blocks by user id and shows it everywhere', async () => {
        const render = show();
        const chat = render(() => useBlock('lead'));
        const profile = render(() => useBlock('lead'));
        await waitFor(() => expect(service.hasBlocked).toHaveBeenCalledWith('lead'));

        await act(() => chat.current.block('Asha'));

        expect(mockConfirm).toHaveBeenCalledWith({
            title: 'Block Asha?',
            body: "They won't be able to connect with or message you.",
            confirmLabel: 'Block',
            destructive: true,
        });
        expect(service.blockUserDirect).toHaveBeenCalledWith('lead');
        await waitFor(() => expect([chat.current.isBlocked, profile.current.isBlocked]).toEqual([true, true]));
    });

    it('unblocks', async () => {
        service.hasBlocked.mockResolvedValue(true);
        const hook = show()(() => useBlock('lead'));
        await waitFor(() => expect(hook.current.isBlocked).toBe(true));

        await act(() => hook.current.unblock('Asha'));

        expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Unblock Asha?', confirmLabel: 'Unblock' }));
        expect(service.unblockUser).toHaveBeenCalledWith('lead');
        await waitFor(() => expect(hook.current.isBlocked).toBe(false));
    });

    it('does nothing when they cancel', async () => {
        mockConfirm.mockResolvedValue(false);
        const hook = show()(() => useBlock('lead'));

        await act(() => hook.current.block('Asha'));

        expect(service.blockUserDirect).not.toHaveBeenCalled();
        expect(hook.current.isBlocked).toBe(false);
    });

    it('says so when the block did not go through', async () => {
        service.blockUserDirect.mockRejectedValue(new Error('Network Error'));
        const hook = show()(() => useBlock('lead'));

        await act(() => hook.current.block('Asha'));

        expect(mockConfirm).toHaveBeenLastCalledWith(expect.objectContaining({ alert: true, title: "Couldn't block Asha" }));
        expect(hook.current.isBlocked).toBe(false);
    });

    it('keeps the block when an older answer arrives after it', async () => {
        let answer: (blocked: boolean) => void = () => undefined;
        service.hasBlocked.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
        const hook = show()(() => useBlock('lead'));

        await act(() => hook.current.block('Asha'));
        await act(async () => {
            answer(false);
            await new Promise((resolve) => setTimeout(resolve, 20)); // let it arrive
        });

        expect(hook.current.isBlocked).toBe(true);
    });

    it.each([
        ['a guest', null, 'lead'],
        ['yourself', { _id: 'artist' }, 'artist'],
        ['a chat that is still loading', { _id: 'artist' }, undefined],
    ])('is not offered for %s', async (_who, me, userId) => {
        mockMe = me;
        const hook = show()(() => useBlock(userId));

        expect(hook.current.canBlock).toBe(false);
        expect(service.hasBlocked).not.toHaveBeenCalled();
    });
});

describe('useConnectionStatus with a block', () => {
    const connection = { _id: 'c1', requesterId: { _id: 'lead' }, recipientId: { _id: 'artist' } };

    it('blocks someone there is no connection with', async () => {
        const hook = show()(() => useConnectionStatus('lead', false));

        await act(() => hook.current.block('Asha'));

        expect(service.blockUserDirect).toHaveBeenCalledWith('lead');
        await waitFor(() => expect(hook.current.isBlocked).toBe(true));
    });

    it('drops the connection on block and finds it again on unblock', async () => {
        service.getConnections.mockResolvedValue([connection]);
        const hook = show()(() => useConnectionStatus('lead', false));
        await waitFor(() => expect(hook.current.connectionStatus).toBe('connected'));

        service.getConnections.mockResolvedValue([]);
        await act(() => hook.current.block('Asha'));
        await waitFor(() => expect(hook.current.connectionStatus).toBe('none'));

        service.getConnections.mockResolvedValue([connection]);
        await act(() => hook.current.unblock('Asha'));
        await waitFor(() => expect(hook.current.connectionStatus).toBe('connected'));
    });
});
