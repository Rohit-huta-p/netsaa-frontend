// Executes the mark-read wiring added for unread/seen: on mount the chat is marked read
// and the conversation queries are invalidated (so the list + badge clear on open), and a
// message arriving from the other side while the chat is open is marked read too — but the
// sender's own echo is not. Services + socket are mocked; the real component runs.
import React from 'react';
import { render, waitFor, act } from '@testing-library/react-native';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('@/stores/authStore', () => {
  const state = { user: { _id: 'me' }, accessToken: 't' };
  const hook: any = (sel: any) => (sel ? sel(state) : state);
  hook.getState = () => state;
  return { __esModule: true, useAuthStore: hook };
});
jest.mock('@/services/messageService', () => ({
  __esModule: true,
  default: {
    markAsSeen: jest.fn(() => Promise.resolve()),
    getMessages: jest.fn(() => Promise.resolve([])),
  },
}));
jest.mock('@/services/conversationService', () => ({
  __esModule: true,
  default: {
    getConversationById: jest.fn(() =>
      Promise.resolve({ _id: 'c1', participants: [{ _id: 'me' }, { _id: 'other' }] })),
  },
}));
jest.mock('@/services/socketService', () => {
  const handlers: Record<string, (...a: any[]) => void> = {};
  const fake = {
    on: (ev: string, cb: (...a: any[]) => void) => { handlers[ev] = cb; },
    off: jest.fn(),
    emit: jest.fn(),
    __handlers: handlers,
  };
  return { socketService: { getSocket: () => fake } };
});

import messageService from '@/services/messageService';
import { socketService } from '@/services/socketService';
import { ChatWindow } from '../ChatWindow';

const markAsSeen = messageService.markAsSeen as jest.Mock;

const renderChat = () => {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(qc, 'invalidateQueries');
  const utils = render(
    <QueryClientProvider client={qc}>
      <ChatWindow conversationId="c1" recipient={{ _id: 'other', displayName: 'Other' } as any} />
    </QueryClientProvider>,
  );
  return { ...utils, invalidate };
};

const msg = (over: Record<string, any>) => ({
  _id: 'm' + Math.random(), conversationId: 'c1', text: 'hi',
  seenBy: [], createdAt: new Date().toISOString(), ...over,
});

beforeEach(() => jest.clearAllMocks());

describe('ChatWindow — mark read on open + on incoming', () => {
  it('marks read and invalidates the conversation queries on mount', async () => {
    const { invalidate } = renderChat();
    await waitFor(() => expect(markAsSeen).toHaveBeenCalledWith('c1'));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['conversations'] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['artist', 'conversations'] });
  });

  it('marks read when the other side sends while open, but not for the user\'s own echo', async () => {
    renderChat();
    await waitFor(() => expect(markAsSeen).toHaveBeenCalledTimes(1)); // mount
    const fake: any = (socketService as any).getSocket();

    act(() => fake.__handlers['message:new'](msg({ senderId: 'other', seenBy: ['other'] })));
    await waitFor(() => expect(markAsSeen).toHaveBeenCalledTimes(2)); // + incoming from other

    act(() => fake.__handlers['message:new'](msg({ senderId: 'me', seenBy: ['me'] })));
    await act(async () => { await Promise.resolve(); });
    expect(markAsSeen).toHaveBeenCalledTimes(2); // own echo must NOT re-mark
  });
});
