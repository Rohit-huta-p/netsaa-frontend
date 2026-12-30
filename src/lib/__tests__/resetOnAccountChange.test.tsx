import React from 'react';
import { keepPreviousData, QueryClient, QueryClientProvider, QueryObserver, useQuery } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { addRecent, clearRecent, getRecent } from '@/components/search/board/RecentSearches';
import { queryKeys } from '@/constants/queryKeys';
import { useApplications } from '@/hooks/useApplications';
import { useHeroDataHirer } from '@/hooks/useHeroDataHirer';
import { useOrganizer } from '@/hooks/useOrganizer';
import { useUnreadCount } from '@/hooks/useUnreadCount';
import { userKeys, useUser } from '@/hooks/useUser';
import { getNotifications } from '@/services/api/notificationsApi';
import authService from '@/services/authService';
import conversationService from '@/services/conversationService';
import gigService from '@/services/gigService';
import { socketService } from '@/services/socketService';
import { useAuthStore } from '@/stores/authStore';
import { useNotificationsStore } from '@/stores/notificationsStore';
import { usePayoutWizardStore } from '@/stores/payoutWizardStore';

import { resetOnAccountChange } from '../resetOnAccountChange';

jest.mock('@/services/authService', () => ({
  __esModule: true,
  default: { getUserById: jest.fn(), getOrganizer: jest.fn(), getMe: jest.fn() },
}));
jest.mock('@/services/gigService', () => ({ __esModule: true, default: { getUserApplications: jest.fn() } }));
jest.mock('@/services/conversationService', () => ({ __esModule: true, default: { getConversations: jest.fn() } }));
jest.mock('@/services/api/notificationsApi', () => ({
  getNotifications: jest.fn(),
  markNotificationAsRead: jest.fn(),
  markAllNotificationsAsRead: jest.fn(),
}));
jest.mock('@/services/socketService', () => ({ socketService: { disconnect: jest.fn() } }));

const getUserById = authService.getUserById as jest.Mock;
const getOrganizer = authService.getOrganizer as jest.Mock;
const getUserApplications = gigService.getUserApplications as jest.Mock;
const getConversations = conversationService.getConversations as jest.Mock;
const fetchNoticePage = getNotifications as jest.Mock;
const disconnectSocket = socketService.disconnect as jest.Mock;

const signIn = (id: string) =>
  useAuthStore.getState().setAuth({ user: { _id: id, role: 'artist' } as any, accessToken: `token-${id}` });
const signOut = () => useAuthStore.getState().clearAuth();

// Stands in for the server: what comes back depends on who is asking.
const answer = async (id: string) => ({ _id: id, askedBy: useAuthStore.getState().accessToken ?? 'guest' });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('resetOnAccountChange', () => {
  let queryClient: QueryClient;
  let stop: () => void;

  beforeEach(() => {
    signOut();
    getUserById.mockReset().mockImplementation(answer);
    getOrganizer.mockReset().mockImplementation(async () => ({ userId: useAuthStore.getState().user?._id }));
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 5 * 60 * 1000 } },
    });
    stop = resetOnAccountChange(queryClient);
  });

  afterEach(() => {
    stop();
    queryClient.clear();
  });

  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );

  // Like the profile route: it reads the auth store and fetches by id.
  const openProfile = (id: string) =>
    renderHook(
      () => {
        useAuthStore((s) => s.user);
        return useUser(id);
      },
      { wrapper },
    );

  it('reloads an open profile when someone signs in', async () => {
    const { result } = openProfile('u1');
    await waitFor(() => expect(result.current.data).toMatchObject({ askedBy: 'guest' }));

    act(() => signIn('u1'));

    await waitFor(() => expect(result.current.data).toMatchObject({ askedBy: 'token-u1' }));
  });

  it('fetches again when a profile is reopened after sign-in', async () => {
    const first = openProfile('u1');
    await waitFor(() => expect(first.result.current.data).toBeDefined());
    first.unmount();

    act(() => signIn('u1'));
    const second = openProfile('u1');

    expect(second.result.current.data).toBeUndefined();
    await waitFor(() => expect(second.result.current.data).toMatchObject({ askedBy: 'token-u1' }));
  });

  it('reloads an open profile even when nothing re-renders it', async () => {
    const observer = new QueryObserver(queryClient, {
      queryKey: userKeys.detail('u1'),
      queryFn: () => answer('u1'),
    });
    const unsubscribe = observer.subscribe(() => {});
    await flush();

    signIn('u1');
    await flush();

    expect(observer.getCurrentResult().data).toMatchObject({ askedBy: 'token-u1' });
    unsubscribe();
  });

  it('drops the signed-in copy at sign-out', async () => {
    signIn('u1');
    await queryClient.fetchQuery({ queryKey: userKeys.detail('u1'), queryFn: () => answer('u1') });

    signOut();

    expect(queryClient.getQueryData(userKeys.detail('u1'))).toBeUndefined();
  });

  it('ignores a signed-out request that finishes after sign-in', async () => {
    let finish!: (value: unknown) => void;
    queryClient
      .fetchQuery({
        queryKey: userKeys.detail('u1'),
        queryFn: () => new Promise((resolve) => (finish = resolve)),
      })
      .catch(() => {});

    signIn('u1');
    finish({ askedBy: 'guest' });
    await flush();

    expect(queryClient.getQueryData(userKeys.detail('u1'))).toBeUndefined();
  });

  it('shows the new account on the home screen after switching accounts', async () => {
    signIn('u1');
    const { result } = renderHook(() => useHeroDataHirer(), { wrapper });
    await waitFor(() => expect(result.current.organizer).toMatchObject({ userId: 'u1' }));

    act(() => signIn('u2'));

    await waitFor(() => expect(result.current.user).toMatchObject({ _id: 'u2' }));
    await waitFor(() => expect(result.current.organizer).toMatchObject({ userId: 'u2' }));
  });

  // The company form fills once, from the first record it sees.
  it('never offers the previous account\'s company record to the next one', async () => {
    signIn('u1');
    const first = renderHook(() => useOrganizer(), { wrapper });
    await waitFor(() => expect(first.result.current.organizer).toMatchObject({ userId: 'u1' }));
    first.unmount();

    signOut();
    signIn('u2');
    const second = renderHook(() => useOrganizer(), { wrapper });

    expect(second.result.current.organizer).toBeUndefined();
    await waitFor(() => expect(second.result.current.organizer).toMatchObject({ userId: 'u2' }));
  });

  it('keeps the cache while the same account saves its profile', async () => {
    signIn('u1');
    await queryClient.fetchQuery({ queryKey: userKeys.detail('u1'), queryFn: () => answer('u1') });
    const { user, accessToken, setAuth } = useAuthStore.getState();

    setAuth({ user: { ...(user as any), bio: 'new bio' }, accessToken: accessToken! });
    useAuthStore.setState({ user: { ...(user as any), headline: 'new headline' } });

    expect(queryClient.getQueryData(userKeys.detail('u1'))).toMatchObject({ askedBy: 'token-u1' });
  });

  // Inbox, applications and the rest sit under keys that carry no account id.
  describe('everything else held for the signed-in account', () => {
    const who = () => useAuthStore.getState().user?._id ?? 'guest';
    const applicationsOf = (id: string) => [{ _id: `application-of-${id}` }];
    const inboxOf = (id: string) => [{ _id: `chat-of-${id}`, unreadCount: 1 }];
    const noticesOf = (id: string) => [{ _id: `notice-of-${id}`, isRead: false }];

    beforeEach(() => {
      getUserApplications.mockReset().mockImplementation(async () => applicationsOf(who()));
      getConversations.mockReset().mockImplementation(async () => inboxOf(who()));
      fetchNoticePage.mockReset().mockImplementation(async () => ({ data: noticesOf(who()), hasMore: false }));
      disconnectSocket.mockClear();
      useNotificationsStore.setState({ notifications: [], respondedConnections: {}, isLoading: false });
      usePayoutWizardStore.getState().reset();
    });

    // The inbox launcher's query, the artist home's inbox and the applications list.
    const useAccountLists = () => ({
      inbox: useQuery({ queryKey: ['conversations'], queryFn: conversationService.getConversations }),
      homeInbox: useUnreadCount(),
      applications: useApplications(),
    });

    it('serves the next account its own inbox and applications', async () => {
      signIn('u1');
      const first = renderHook(useAccountLists, { wrapper });
      await waitFor(() => {
        expect(first.result.current.inbox.data).toEqual(inboxOf('u1'));
        expect(first.result.current.homeInbox.threads).toEqual(inboxOf('u1'));
        expect(first.result.current.applications.data).toEqual(applicationsOf('u1'));
      });
      first.unmount();

      signOut();
      signIn('u2');
      const second = renderHook(useAccountLists, { wrapper });

      expect(second.result.current.inbox.data).toBeUndefined();
      expect(second.result.current.homeInbox.threads).toEqual([]);
      expect(second.result.current.applications.data).toBeUndefined();
      await waitFor(() => {
        expect(second.result.current.inbox.data).toEqual(inboxOf('u2'));
        expect(second.result.current.homeInbox.threads).toEqual(inboxOf('u2'));
        expect(second.result.current.applications.data).toEqual(applicationsOf('u2'));
      });
    });

    it('reloads a screen that stays open through a switch, though nothing re-renders it', async () => {
      signIn('u1');
      const rendered: unknown[] = [];
      const { result } = renderHook(
        () => {
          const applications = useApplications();
          rendered.push(applications.data);
          return applications;
        },
        { wrapper },
      );
      await waitFor(() => expect(result.current.data).toEqual(applicationsOf('u1')));
      rendered.length = 0;

      act(() => signIn('u2'));

      await waitFor(() => expect(result.current.data).toEqual(applicationsOf('u2')));
      expect(rendered).not.toContainEqual(applicationsOf('u1'));
    });

    it('holds no list over as a placeholder on a screen that re-renders', async () => {
      signIn('u1');
      const rendered: unknown[] = [];
      const { result } = renderHook(
        () => {
          const userId = useAuthStore((s) => s.user?._id);
          const list = useQuery({
            queryKey: ['list', userId],
            queryFn: () => gigService.getUserApplications(),
            placeholderData: keepPreviousData,
          });
          rendered.push(list.data);
          return list;
        },
        { wrapper },
      );
      await waitFor(() => expect(result.current.data).toEqual(applicationsOf('u1')));
      rendered.length = 0;

      act(() => signIn('u2'));

      await waitFor(() => expect(result.current.data).toEqual(applicationsOf('u2')));
      expect(rendered).not.toContainEqual(applicationsOf('u1'));
    });

    it('sends nothing at sign-out from a screen that waits for a sign-in', async () => {
      signIn('u1');
      // Like the navbar badge.
      const { result } = renderHook(
        () => {
          const signedIn = useAuthStore((s) => !!s.accessToken);
          return useQuery({
            queryKey: ['conversations', 'unread'],
            queryFn: conversationService.getConversations,
            enabled: signedIn,
          });
        },
        { wrapper },
      );
      await waitFor(() => expect(result.current.data).toEqual(inboxOf('u1')));
      getConversations.mockClear();

      act(() => signOut());
      await act(flush);

      expect(result.current.data).toBeUndefined();
      expect(getConversations).not.toHaveBeenCalled();

      act(() => signIn('u2'));

      await waitFor(() => expect(result.current.data).toEqual(inboxOf('u2')));
    });

    it('ignores replies still on their way at a switch', async () => {
      let answerApplications!: (value: unknown) => void;
      let answerNotices!: (value: unknown) => void;
      getUserApplications.mockImplementationOnce(() => new Promise((resolve) => (answerApplications = resolve)));
      fetchNoticePage.mockImplementationOnce(() => new Promise((resolve) => (answerNotices = resolve)));
      signIn('u1');
      const screen = renderHook(() => useApplications(), { wrapper });
      const notices = useNotificationsStore.getState().fetchNotifications();
      screen.unmount();

      signOut();
      signIn('u2');
      answerApplications(applicationsOf('u1'));
      answerNotices({ data: noticesOf('u1'), hasMore: false });
      await notices;
      await flush();

      expect(queryClient.getQueryData(queryKeys.artist.applications())).toBeUndefined();
      expect(useNotificationsStore.getState().notifications).toEqual([]);
      expect(useNotificationsStore.getState().isLoading).toBe(false);
    });

    it('empties the notification list', async () => {
      signIn('u1');
      await useNotificationsStore.getState().fetchNotifications();
      useNotificationsStore.getState().markConnectionResponded('c1', 'accepted');

      signOut();
      signIn('u2');

      expect(useNotificationsStore.getState().notifications).toEqual([]);
      expect(useNotificationsStore.getState().respondedConnections).toEqual({});
    });

    it('empties the payout details typed into the setup form', () => {
      signIn('u1');
      usePayoutWizardStore.getState().patch({ pan: 'ABCDE1234F', vpa: 'u1@upi' });
      usePayoutWizardStore.getState().setStep(3);

      signOut();
      signIn('u2');

      expect(usePayoutWizardStore.getState()).toMatchObject({ step: 1, draft: { pan: '', vpa: '' } });
    });

    // Kept on the device, so it survives a restart: it goes when an account leaves, not when one arrives.
    it('forgets recent searches when an account leaves, not when one arrives', async () => {
      await clearRecent();
      await addRecent('tabla');
      signIn('u1');
      await flush();
      expect(await getRecent()).toEqual(['tabla']);

      signOut();
      await flush();

      expect(await getRecent()).toEqual([]);
    });

    it('closes the live connection when one account replaces another', () => {
      signIn('u1');
      disconnectSocket.mockClear();

      signIn('u2');

      expect(disconnectSocket).toHaveBeenCalledTimes(1);
    });

    it('keeps all of it while the same account saves its profile or gets a new token', async () => {
      signIn('u1');
      await queryClient.fetchQuery({ queryKey: ['conversations'], queryFn: conversationService.getConversations });
      await useNotificationsStore.getState().fetchNotifications();
      usePayoutWizardStore.getState().patch({ pan: 'ABCDE1234F' });
      disconnectSocket.mockClear();
      const { user, setAuth } = useAuthStore.getState();

      setAuth({ user: { ...(user as any), bio: 'new bio' }, accessToken: 'token-u1-after-role-switch' });

      expect(queryClient.getQueryData(['conversations'])).toEqual(inboxOf('u1'));
      expect(useNotificationsStore.getState().notifications).toEqual(noticesOf('u1'));
      expect(usePayoutWizardStore.getState().draft.pan).toBe('ABCDE1234F');
      expect(disconnectSocket).not.toHaveBeenCalled();
    });
  });
});
