// Block and Unblock on the profile of someone you are not connected to, on every page a
// profile can open as. The connection hooks are the real ones; only the network is faked.
import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import connectionService from '@/services/connectionService';
import { CreativeLeadProfile } from '../CreativeLeadProfile';
import { ProfileScreen } from '../ProfileScreen';
import { SpotlightProfile } from '../SpotlightProfile';

let mockMe: { _id: string } | null;
jest.mock('@/stores/authStore', () => {
    const state = () => ({ user: mockMe, accessToken: 't', setAuth: jest.fn() });
    const useAuthStore: any = (pick?: (s: any) => any) => (pick ? pick(state()) : state());
    useAuthStore.getState = state;
    return { useAuthStore };
});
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

const mockPerson = { _id: 'asha', displayName: 'Asha Rao' };
jest.mock('@/hooks/useUser', () => ({
    useUser: () => ({ data: mockPerson, isLoading: false, error: null }),
    userKeys: { detail: (id: string) => ['user', id] },
}));
jest.mock('@/hooks/useConnectionMeta', () => ({
    useMutualConnections: () => ({}),
    useConnectionDegree: () => ({}),
    useConnectionCount: () => ({}),
    useMyConnectionsCount: () => ({}),
}));
jest.mock('@/hooks/useFollow', () => ({ useFollow: () => ({ isFollowing: false, followerCount: 0, toggle: jest.fn(), busy: false }) }));
jest.mock('@/hooks/useOrganizer', () => ({ useOrganizer: () => ({}) }));
jest.mock('@/hooks/useEventsByOrganizer', () => ({ useEventsByOrganizer: () => ({}) }));
jest.mock('@/hooks/useOrganizerGigsPublic', () => ({ useOrganizerGigsPublic: () => ({}) }));
jest.mock('@/hooks/useGigs', () => ({ useOrganizerGigs: () => ({}) }));
jest.mock('@/hooks/useSimilar', () => ({ useSimilarRail: () => ({}) }));
jest.mock('@/stores/notificationsStore', () => ({ useNotificationsStore: () => ({ notifications: [], fetchNotifications: jest.fn() }) }));
jest.mock('@/services/conversationService', () => ({ __esModule: true, default: {} }));
jest.mock('@/services/authService', () => ({ __esModule: true, default: {} }));
jest.mock('@/components/MobileTabBar', () => ({ useMobileTabBarHeight: () => 64 }));
jest.mock('@/components/profile/MediaViewer', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/profile/AvatarViewer', () => ({ __esModule: true, default: () => null }));
jest.mock('@/components/profile/SimilarRail', () => ({ SimilarRail: () => null }));
jest.mock('@/components/media/NetsaVideoPlayer', () => ({ __esModule: true, default: () => null, parseAspectRatio: () => undefined }));
jest.mock('@/features/profile/components/ProfileEditModal', () => ({ ProfileEditModal: () => null }));
jest.mock('expo-router', () => ({
    useRouter: () => ({ push: jest.fn(), back: jest.fn() }),
    router: { push: jest.fn(), back: jest.fn() },
    usePathname: () => '/',
    Stack: { Screen: () => null },
}));

beforeEach(() => {
    jest.clearAllMocks();
    mockMe = { _id: 'me' };
    mockConfirm.mockResolvedValue(true);
    service.hasBlocked.mockResolvedValue(false);
    service.blockUserDirect.mockResolvedValue({});
    service.unblockUser.mockResolvedValue({});
    service.getConnections.mockResolvedValue([]);
    service.getSentConnectionRequests.mockResolvedValue([]);
});

describe.each([
    ['an artist', SpotlightProfile],
    ['a lead', CreativeLeadProfile],
    ['anyone else', ProfileScreen],
])('the profile of %s', (_who, Profile) => {
    const open = async () => {
        const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
        render(<QueryClientProvider client={client}><Profile userId="asha" isOwner={false} /></QueryClientProvider>);
        await act(async () => undefined);
    };
    const block = async () => {
        fireEvent.press(screen.getByLabelText('More'));
        await act(async () => { fireEvent.press(screen.getByText('Block')); });
    };

    it('can be blocked without a connection, and then offers Unblock instead of Connect', async () => {
        await open();
        expect(screen.getByText('Connect')).toBeTruthy();

        await block();

        expect(await screen.findByText('Unblock')).toBeTruthy();
        expect(screen.queryByText('Connect')).toBeNull();
        expect(mockConfirm).toHaveBeenCalledWith({
            title: 'Block Asha Rao?',
            body: "They won't be able to connect with or message you.",
            confirmLabel: 'Block',
            destructive: true,
        });
        expect(service.blockUserDirect).toHaveBeenCalledWith('asha');
    });

    it('can be blocked while a request is waiting', async () => {
        service.getSentConnectionRequests.mockResolvedValue([{ _id: 'r1', recipientId: { _id: 'asha' } }]);
        await open();
        await screen.findByText(/^(Pending|Requested)$/);

        await block();

        expect(await screen.findByText('Unblock')).toBeTruthy();
        expect(service.blockUserDirect).toHaveBeenCalledWith('asha');
    });

    it('can be unblocked', async () => {
        service.hasBlocked.mockResolvedValue(true);
        await open();

        const unblock = await screen.findByText('Unblock');
        expect(screen.queryByText('Connect')).toBeNull();
        await act(async () => { fireEvent.press(unblock); });

        expect(await screen.findByText('Connect')).toBeTruthy();
        expect(service.unblockUser).toHaveBeenCalledWith('asha');
    });

    it('does not offer Block to a guest', async () => {
        mockMe = null;
        await open();

        expect(screen.getByText('Connect')).toBeTruthy();
        expect(screen.queryByLabelText('More')).toBeNull();
        expect(service.hasBlocked).not.toHaveBeenCalled();
    });
});
