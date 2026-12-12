import { renderHook, waitFor, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { usePymk, useDismissPymk } from '../usePymk';
import React from 'react';

jest.mock('@/services/pymkService', () => ({
  pymkService: {
    list:    jest.fn().mockResolvedValue({ items: [{ _id: 'a' }], total: 1, page: 1, pageSize: 10, strategy: 'graph', computedAt: null }),
    dismiss: jest.fn().mockResolvedValue(undefined),
  },
}));

// usePymk now keys/gates on the signed-in viewer; provide one.
jest.mock('@/stores/authStore', () => {
  const state = { user: { _id: 'me1' }, accessToken: 't' };
  const useAuthStore: any = () => state;
  useAuthStore.getState = () => state;
  return { useAuthStore };
});

// usePymk also gates `enabled` on the SEARCH_SERVICE_ENABLED kill-switch (off by
// default, since pymkService hits search-service). Force it on so this test
// exercises the enabled fetch behaviour.
jest.mock('@/lib/constants', () => ({
  ...jest.requireActual('@/lib/constants'),
  SEARCH_SERVICE_ENABLED: true,
}));

const makeWrapper = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={qc}>{children}</QueryClientProvider>
  );
};

describe('usePymk', () => {
  it('fetches list', async () => {
    const { result } = renderHook(() => usePymk(1, 10), { wrapper: makeWrapper() });
    await waitFor(() => expect(result.current.data?.items).toHaveLength(1));
  });
});

describe('useDismissPymk', () => {
  it('calls dismiss service', async () => {
    const { result } = renderHook(() => useDismissPymk(), { wrapper: makeWrapper() });
    await act(async () => { await result.current.mutateAsync('a1'); });
    const { pymkService } = require('@/services/pymkService');
    expect(pymkService.dismiss).toHaveBeenCalledWith('a1');
  });
});
