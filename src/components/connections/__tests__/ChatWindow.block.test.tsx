// Blocking and unblocking from a chat, and that a block is always aimed at the person whose
// chat is open: on a wide screen the inbox shows one chat after another in the same place.
import React from 'react';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import connectionService from '@/services/connectionService';
import InboxScreen from '../../../../app/(app)/inbox/index';

const PEOPLE: Record<string, string> = { asha: 'Asha Rao', kabir: 'Kabir Sen' };

let mockChat: string;
jest.mock('expo-router', () => ({
    useRouter: () => ({ push: jest.fn(), setParams: jest.fn() }),
    useLocalSearchParams: () => ({ c: mockChat }),
    Stack: { Screen: () => null },
}));
jest.mock('react-native/Libraries/Utilities/useWindowDimensions', () => ({
    __esModule: true,
    default: () => ({ width: 1280, height: 800, scale: 1, fontScale: 1 }),
}));
jest.mock('@/components/inbox/InboxLauncher', () => ({ __esModule: true, default: () => null }));
jest.mock('@/stores/authStore', () => {
    const state = { user: { _id: 'artist' } };
    const useAuthStore: any = (pick?: (s: any) => any) => (pick ? pick(state) : state);
    useAuthStore.getState = () => state;
    return { useAuthStore };
});
jest.mock('@/services/socketService', () => ({ socketService: { getSocket: () => null } }));
const mockConfirm = jest.fn();
jest.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => mockConfirm }));
jest.mock('@/services/messageService', () => ({
    __esModule: true,
    default: { getMessages: jest.fn().mockResolvedValue([]), markAsSeen: jest.fn().mockResolvedValue(undefined) },
}));
// Chat ids are the ids of the other person.
jest.mock('@/services/conversationService', () => ({
    __esModule: true,
    default: { getConversationById: jest.fn() },
}));
jest.mock('@/services/connectionService', () => ({
    __esModule: true,
    default: { hasBlocked: jest.fn(), blockUserDirect: jest.fn(), unblockUser: jest.fn() },
}));
const service = connectionService as jest.Mocked<typeof connectionService>;

const openInbox = async (chat: string) => {
    mockChat = chat;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
    const tree = () => <QueryClientProvider client={client}><InboxScreen /></QueryClientProvider>;
    const view = render(tree());
    await screen.findByText(PEOPLE[chat]);
    return {
        switchTo: async (next: string) => {
            mockChat = next;
            view.rerender(tree());
            await act(async () => undefined);
        },
    };
};
const composer = () => screen.queryByPlaceholderText('Write a message…');
const block = async () => {
    fireEvent.press(screen.getByLabelText('More'));
    await act(async () => { fireEvent.press(screen.getByText('Block')); });
};

beforeEach(() => {
    jest.clearAllMocks();
    mockConfirm.mockResolvedValue(true);
    service.hasBlocked.mockResolvedValue(false);
    service.blockUserDirect.mockResolvedValue({});
    service.unblockUser.mockResolvedValue({});
    const conversationService = require('@/services/conversationService').default;
    conversationService.getConversationById.mockImplementation(async (id: string) => ({
        _id: id,
        participants: [{ _id: 'artist', displayName: 'Me' }, { _id: id, displayName: PEOPLE[id] }],
    }));
});

describe('blocking from a chat', () => {
    it('asks, blocks the other person, and puts Unblock where the message box was', async () => {
        await openInbox('asha');
        expect(composer()).toBeTruthy();

        await block();

        expect(await screen.findByText('You blocked Asha Rao.')).toBeTruthy();
        expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Block Asha Rao?' }));
        expect(service.blockUserDirect).toHaveBeenCalledWith('asha');
        expect(composer()).toBeNull();
        expect(screen.queryByLabelText('More')).toBeNull();
    });

    it('brings the message box back after unblocking', async () => {
        service.hasBlocked.mockResolvedValue(true);
        await openInbox('asha');
        const unblock = await screen.findByText('Unblock');
        expect(composer()).toBeNull();

        await act(async () => { fireEvent.press(unblock); });

        await waitFor(() => expect(composer()).toBeTruthy());
        expect(service.unblockUser).toHaveBeenCalledWith('asha');
    });

    it('keeps the message box when they cancel', async () => {
        mockConfirm.mockResolvedValue(false);
        await openInbox('asha');

        await block();

        expect(service.blockUserDirect).not.toHaveBeenCalled();
        expect(composer()).toBeTruthy();
    });

    it('blocks the person whose chat is open after switching chats', async () => {
        const inbox = await openInbox('asha');
        await inbox.switchTo('kabir');
        expect(await screen.findByText('Kabir Sen')).toBeTruthy();
        expect(screen.queryByText('Asha Rao')).toBeNull();

        await block();

        expect(await screen.findByText('You blocked Kabir Sen.')).toBeTruthy();
        expect(mockConfirm).toHaveBeenCalledWith(expect.objectContaining({ title: 'Block Kabir Sen?' }));
        expect(service.blockUserDirect).toHaveBeenCalledWith('kabir');
    });
});
