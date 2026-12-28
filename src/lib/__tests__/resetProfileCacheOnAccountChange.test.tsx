import React from 'react';
import { QueryClient, QueryClientProvider, QueryObserver } from '@tanstack/react-query';
import { act, renderHook, waitFor } from '@testing-library/react-native';

import { useHeroDataHirer } from '@/hooks/useHeroDataHirer';
import { useOrganizer } from '@/hooks/useOrganizer';
import { userKeys, useUser } from '@/hooks/useUser';
import authService from '@/services/authService';
import { useAuthStore } from '@/stores/authStore';

import { resetProfileCacheOnAccountChange } from '../resetProfileCacheOnAccountChange';

jest.mock('@/services/authService', () => ({
  __esModule: true,
  default: { getUserById: jest.fn(), getOrganizer: jest.fn(), getMe: jest.fn() },
}));

const getUserById = authService.getUserById as jest.Mock;
const getOrganizer = authService.getOrganizer as jest.Mock;

const signIn = (id: string) =>
  useAuthStore.getState().setAuth({ user: { _id: id, role: 'artist' } as any, accessToken: `token-${id}` });
const signOut = () => useAuthStore.getState().clearAuth();

// Stands in for the server: what comes back depends on who is asking.
const answer = async (id: string) => ({ _id: id, askedBy: useAuthStore.getState().accessToken ?? 'guest' });
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

describe('resetProfileCacheOnAccountChange', () => {
  let queryClient: QueryClient;
  let stop: () => void;

  beforeEach(() => {
    signOut();
    getUserById.mockReset().mockImplementation(answer);
    getOrganizer.mockReset().mockImplementation(async () => ({ userId: useAuthStore.getState().user?._id }));
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: Infinity, staleTime: 5 * 60 * 1000 } },
    });
    stop = resetProfileCacheOnAccountChange(queryClient);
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
});
