// Wiring test: the REAL DiscussionTab (services mocked) feeding the REAL thread
// view. Proves the deep-link props are forwarded and that fetch → render → layout →
// callback actually connects — the unit tests below it each mock the other side.
import React from 'react';
import { render, fireEvent, waitFor } from '@testing-library/react-native';

jest.mock('@/services/socketService', () => ({
  socketService: {
    joinDiscussion: jest.fn(),
    leaveDiscussion: jest.fn(),
    onDiscussionNew: jest.fn(() => jest.fn()),
    onDiscussionPin: jest.fn(() => jest.fn()),
    onDiscussionDelete: jest.fn(() => jest.fn()),
  },
}));
jest.mock('@/services/gigService', () => ({ __esModule: true, default: { getGigDiscussion: jest.fn() } }));
jest.mock('@/services/eventService', () => ({ __esModule: true, default: { getEventDiscussion: jest.fn() } }));
jest.mock('@/components/ui/ConfirmProvider', () => ({ useConfirm: () => jest.fn() }));
jest.mock('@/stores/authStore', () => ({
  __esModule: true,
  default: (sel: any) => sel({ user: { _id: 'u1', displayName: 'Me' } }),
}));

import gigService from '@/services/gigService';
import eventService from '@/services/eventService';
import DiscussionTab from '../DiscussionTab';

const comments = [
  { _id: 'c1', collectionType: 'gig', topicId: 'g1', text: 'Is the track shared?', authorId: 'a1', authorName: 'Neha K.', createdAt: '2026-05-10T10:00:00Z' },
  { _id: 'c2', collectionType: 'gig', topicId: 'g1', text: 'Shared when shortlisted.', authorId: 'prod1', authorName: 'Aditi Rao', parentId: 'c1', createdAt: '2026-05-10T11:00:00Z' },
  { _id: 'c3', collectionType: 'gig', topicId: 'g1', text: 'Just the mix?', authorId: 'a2', authorName: 'Rohan S.', parentId: 'c1', createdAt: '2026-05-10T12:00:00Z' },
];
const at = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 300, height: 80 } } });

beforeEach(() => {
  jest.clearAllMocks();
  (gigService.getGigDiscussion as jest.Mock).mockResolvedValue({ data: comments });
  (eventService.getEventDiscussion as jest.Mock).mockResolvedValue({ data: comments });
});

describe('DiscussionTab — deep-link focus wiring', () => {
  it('threaded: once the fetched comment is laid out, reports its y and washes it', async () => {
    const onFocusCommentLayout = jest.fn();
    const { findByText, getByTestId, queryAllByTestId } = render(
      <DiscussionTab
        id="g1" type="gig" ownerId="prod1" threaded inline
        focusCommentId="c3" onFocusCommentLayout={onFocusCommentLayout}
      />,
    );
    await findByText('Just the mix?');                       // fetched + rendered in its thread
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);
    fireEvent(getByTestId('thread-list'), 'layout', at(90));
    fireEvent(getByTestId('thread-c1'), 'layout', at(30));
    fireEvent(getByTestId('thread-replies-c1'), 'layout', at(60));
    fireEvent(getByTestId('comment-c3'), 'layout', at(50));
    expect(onFocusCommentLayout).toHaveBeenCalledTimes(1);
    expect(onFocusCommentLayout).toHaveBeenCalledWith(90 + 30 + 60 + 50);
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(1);
  });

  it('threaded: an id that was never fetched leaves the discussion showing, untouched', async () => {
    const onFocusCommentLayout = jest.fn();
    const { findByText, queryAllByTestId, getByTestId } = render(
      <DiscussionTab id="g1" type="gig" ownerId="prod1" threaded focusCommentId="gone" onFocusCommentLayout={onFocusCommentLayout} />,
    );
    await findByText('Is the track shared?');
    fireEvent(getByTestId('thread-list'), 'layout', at(90));   // no handler anywhere → no-op
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);
  });

  it('threaded: a failed fetch (e.g. the gig is no longer published → 403) just shows the empty discussion', async () => {
    (gigService.getGigDiscussion as jest.Mock).mockRejectedValue(new Error('403'));
    const spy = jest.spyOn(console, 'error').mockImplementation(() => {});
    const onFocusCommentLayout = jest.fn();
    const { findByText } = render(
      <DiscussionTab id="g1" type="gig" ownerId="prod1" threaded focusCommentId="c3" onFocusCommentLayout={onFocusCommentLayout} />,
    );
    await findByText('No questions yet');
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
    spy.mockRestore();
  });

  it('events (flat UI) ignore the focus props entirely', async () => {
    const onFocusCommentLayout = jest.fn();
    const { findByText, queryAllByTestId, queryByTestId } = render(
      <DiscussionTab id="e1" type="event" focusCommentId="c3" onFocusCommentLayout={onFocusCommentLayout} />,
    );
    await findByText('Just the mix?');
    await waitFor(() => expect(queryByTestId('thread-list')).toBeNull());   // not the threaded view
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
  });
});
