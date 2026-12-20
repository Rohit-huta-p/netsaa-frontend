// Deep-link focus (a comment notification tap): the thread reports where the target
// comment is — the sum of onLayout y's down its path — exactly once, and washes the
// comment with a highlight. It has no scroller of its own; the screen scrolls.
import React from 'react';
import { render, fireEvent, within } from '@testing-library/react-native';
import { ReduceMotion, withDelay, withTiming } from 'react-native-reanimated';
import DiscussionThreadView, { type ThreadComment } from '../DiscussionThreadView';

// Same as the global Reanimated mock, but with the two animation helpers wrapped in
// jest.fn so a test can read the config the highlight hands them.
jest.mock('react-native-reanimated', () => {
  const actual = require('react-native-reanimated/mock');
  return { ...actual, withDelay: jest.fn(actual.withDelay), withTiming: jest.fn(actual.withTiming) };
});

const base = {
  loading: false,
  currentUserId: 'u1',
  ownerId: 'prod1',
  inputText: '',
  sending: false,
  replyingTo: null,
  onChangeText: () => {},
  onSend: () => {},
  onStartReply: () => {},
  onCancelReply: () => {},
};

// Threads: c1 { c2, c3 } and c4. c1 is a root, c2/c3 are replies, c4 is a root.
const comments: ThreadComment[] = [
  { _id: 'c1', text: 'Is the track shared?', authorId: 'a1', authorName: 'Neha K.', createdAt: '2026-05-10T10:00:00Z' },
  { _id: 'c2', text: 'Shared when shortlisted.', authorId: 'prod1', authorName: 'Aditi Rao', parentId: 'c1', createdAt: '2026-05-10T11:00:00Z' },
  { _id: 'c3', text: 'Just the mix?', authorId: 'a2', authorName: 'Rohan S.', parentId: 'c1', createdAt: '2026-05-10T12:00:00Z' },
  { _id: 'c4', text: 'Video audition ok?', authorId: 'a3', authorName: 'Meera T.', createdAt: '2026-05-10T13:00:00Z' },
];

const at = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 300, height: 80 } } });

// jest.fn typed loosely: it's only ever called with the sum of layout y's.
const setup = (props: Partial<React.ComponentProps<typeof DiscussionThreadView>> = {}) => {
  const onFocusCommentLayout = jest.fn();
  const utils = render(
    <DiscussionThreadView
      {...base}
      comments={comments}
      focusCommentId="c4"
      onFocusCommentLayout={onFocusCommentLayout}
      {...props}
    />,
  );
  const lay = (testID: string, y: number) => fireEvent(utils.getByTestId(testID), 'layout', at(y));
  return { ...utils, onFocusCommentLayout, lay };
};

describe('DiscussionThreadView — deep-link focus', () => {
  it('reports a root comment as list + thread + comment, whatever order the layouts arrive in', () => {
    const { lay, onFocusCommentLayout } = setup({ focusCommentId: 'c4' });
    lay('comment-c4', 16);       // comment first…
    lay('thread-c4', 200);
    expect(onFocusCommentLayout).not.toHaveBeenCalled();   // …list still unknown → wait
    lay('thread-list', 100);     // …list last
    expect(onFocusCommentLayout).toHaveBeenCalledTimes(1);
    expect(onFocusCommentLayout).toHaveBeenCalledWith(100 + 200 + 16);
  });

  it('reports a reply inside its thread: list + thread + replies container + reply', () => {
    const { lay, onFocusCommentLayout } = setup({ focusCommentId: 'c3' });
    lay('thread-list', 100);
    lay('thread-c1', 40);
    lay('comment-c3', 60);
    expect(onFocusCommentLayout).not.toHaveBeenCalled();   // the replies container is part of the path
    lay('thread-replies-c1', 70);
    expect(onFocusCommentLayout).toHaveBeenCalledTimes(1);
    expect(onFocusCommentLayout).toHaveBeenCalledWith(100 + 40 + 70 + 60);
  });

  it('reports once per target — later layout changes never re-aim the scroll', () => {
    const { lay, onFocusCommentLayout } = setup({ focusCommentId: 'c4' });
    lay('thread-list', 100);
    lay('thread-c4', 200);
    lay('comment-c4', 16);
    expect(onFocusCommentLayout).toHaveBeenCalledTimes(1);
    // a live comment arriving shifts things → fresh layout events
    lay('thread-list', 130);
    lay('comment-c4', 40);
    expect(onFocusCommentLayout).toHaveBeenCalledTimes(1);
  });

  it('washes only the target comment, and only once it has been located', () => {
    const { lay, queryAllByTestId, getByTestId } = setup({ focusCommentId: 'c3' });
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);   // nothing before layout
    lay('thread-list', 100); lay('thread-c1', 40); lay('thread-replies-c1', 70); lay('comment-c3', 60);
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(1);
    expect(within(getByTestId('comment-c3')).getByTestId('comment-focus-highlight')).toBeTruthy();
    expect(within(getByTestId('comment-c2')).queryByTestId('comment-focus-highlight')).toBeNull();
    expect(within(getByTestId('comment-c1')).queryByTestId('comment-focus-highlight')).toBeNull();
  });

  it('stays visible under reduced motion: the fade opts out of Reanimated\'s system shortcut', () => {
    // withDelay/withTiming default to ReduceMotion.System, which with the OS setting on SKIPS
    // the hold and jumps straight to "gone" — the wash would never be seen. Opacity-only is
    // allowed under reduced motion, so both calls must say Never.
    (withDelay as jest.Mock).mockClear();
    (withTiming as jest.Mock).mockClear();
    const { lay } = setup({ focusCommentId: 'c4' });
    lay('thread-list', 100); lay('thread-c4', 200); lay('comment-c4', 16);
    expect(withTiming).toHaveBeenCalledWith(0, expect.objectContaining({ reduceMotion: ReduceMotion.Never }));
    expect(withDelay).toHaveBeenCalledWith(expect.any(Number), expect.anything(), ReduceMotion.Never);
    // …and it holds before fading (not an immediate fade-out)
    expect((withDelay as jest.Mock).mock.calls[0][0]).toBeGreaterThanOrEqual(1000);
  });

  it('keeps the highlight after the screen consumes the id (focusCommentId → undefined)', () => {
    const onFocusCommentLayout = jest.fn();
    const props = { ...base, comments, onFocusCommentLayout };
    const { rerender, getByTestId, queryAllByTestId } = render(
      <DiscussionThreadView {...props} focusCommentId="c4" />,
    );
    [['thread-list', 100], ['thread-c4', 200], ['comment-c4', 16]].forEach(([id, y]) =>
      fireEvent(getByTestId(id as string), 'layout', at(y as number)));
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(1);
    // the screen has scrolled and cleared the one-shot id
    rerender(<DiscussionThreadView {...props} focusCommentId={undefined} />);
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(1);
  });

  it('treats an orphaned reply (parent not loaded) as a root, since that is where it renders', () => {
    const orphan: ThreadComment[] = [
      { _id: 'o1', text: 'Reply whose parent is gone', authorId: 'a1', authorName: 'Neha K.', parentId: 'missing', createdAt: '2026-05-10T10:00:00Z' },
    ];
    const { lay, onFocusCommentLayout } = setup({ comments: orphan, focusCommentId: 'o1' });
    lay('thread-list', 50); lay('thread-o1', 10); lay('comment-o1', 5);
    expect(onFocusCommentLayout).toHaveBeenCalledWith(65);   // no replies container in the sum
  });

  it('does nothing when the comment is not in the list — the discussion just shows', () => {
    const { queryAllByTestId, getByText, onFocusCommentLayout, lay } = setup({ focusCommentId: 'nope' });
    expect(getByText('Questions & answers')).toBeTruthy();
    expect(getByText('Video audition ok?')).toBeTruthy();
    // no handlers are attached anywhere, so a stray layout event reports nothing
    lay('thread-list', 100); lay('thread-c4', 200); lay('comment-c4', 16);
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);
  });

  it('does nothing for a removed comment — a "[deleted]" placeholder is not worth a scroll', () => {
    const withDeleted = comments.map((c) =>
      c._id === 'c4' ? { ...c, isDeleted: true, deletedReason: 'self' as const, text: '[deleted]' } : c);
    const { queryAllByTestId, getByText, onFocusCommentLayout, lay } = setup({ comments: withDeleted, focusCommentId: 'c4' });
    expect(getByText('Removed by author')).toBeTruthy();    // still rendered as the placeholder
    lay('thread-list', 100); lay('thread-c4', 200); lay('comment-c4', 16);
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);
  });

  it('does nothing for a removed REPLY either', () => {
    const withDeletedReply = comments.map((c) =>
      c._id === 'c3' ? { ...c, isDeleted: true, deletedReason: 'organizer' as const, text: '[deleted]' } : c);
    const { queryAllByTestId, getByText, onFocusCommentLayout, lay } = setup({ comments: withDeletedReply, focusCommentId: 'c3' });
    expect(getByText('Removed by the producer')).toBeTruthy();
    lay('thread-list', 100); lay('thread-c1', 40); lay('thread-replies-c1', 70); lay('comment-c3', 60);
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);
  });

  it('locates a target that arrives after the first render (a live comment), then reports it', () => {
    const onFocusCommentLayout = jest.fn();
    const props = { ...base, onFocusCommentLayout, focusCommentId: 'c4' };
    const { rerender, getByTestId } = render(
      <DiscussionThreadView {...props} comments={comments.filter((c) => c._id !== 'c4')} />,
    );
    expect(onFocusCommentLayout).not.toHaveBeenCalled();     // not in the list yet → nothing to aim at
    rerender(<DiscussionThreadView {...props} comments={comments} />);   // …and now it is
    fireEvent(getByTestId('thread-list'), 'layout', at(100));
    fireEvent(getByTestId('thread-c4'), 'layout', at(200));
    fireEvent(getByTestId('comment-c4'), 'layout', at(16));
    expect(onFocusCommentLayout).toHaveBeenCalledTimes(1);
    expect(onFocusCommentLayout).toHaveBeenCalledWith(316);
  });

  it('waits while the thread is still loading', () => {
    const { queryByTestId, onFocusCommentLayout } = setup({ loading: true, focusCommentId: 'c4' });
    expect(queryByTestId('thread-list')).toBeNull();
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
  });

  it('is inert without a focusCommentId — no handlers, no wash, no report', () => {
    const { queryAllByTestId, onFocusCommentLayout, lay } = setup({ focusCommentId: undefined });
    lay('thread-list', 100); lay('thread-c4', 200); lay('comment-c4', 16);
    expect(onFocusCommentLayout).not.toHaveBeenCalled();
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(0);
  });

  it('still highlights when the caller passes no callback (nothing to scroll, no crash)', () => {
    const { lay, queryAllByTestId } = setup({ onFocusCommentLayout: undefined, focusCommentId: 'c4' });
    lay('thread-list', 100); lay('thread-c4', 200); lay('comment-c4', 16);
    expect(queryAllByTestId('comment-focus-highlight')).toHaveLength(1);
  });

  it('does not move the owner-triage order: the target is located where it actually renders', () => {
    // Owner view floats unanswered questions up. c4 (unanswered, newest) and c1 (answered by
    // the owner via c2) swap vs. chronological order — the path must follow the rendered tree.
    const { lay, onFocusCommentLayout, getByTestId } = setup({ currentUserId: 'prod1', focusCommentId: 'c4' });
    expect(getByTestId('thread-c4')).toBeTruthy();
    lay('thread-list', 10); lay('thread-c4', 20); lay('comment-c4', 30);
    expect(onFocusCommentLayout).toHaveBeenCalledWith(60);
  });
});
