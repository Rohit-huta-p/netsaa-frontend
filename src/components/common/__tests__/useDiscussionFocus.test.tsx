// The screen-side half of the comment deep link: add the pane's offset to the
// thread's reported y, scroll once, and hand the one-shot back (focusCommentId →
// undefined) so a remounted thread never re-aims.
import { renderHook, act, waitFor } from '@testing-library/react-native';
import { AccessibilityInfo } from 'react-native';
import { useDiscussionFocus, FOCUS_TOP_MARGIN } from '../useDiscussionFocus';

const layout = (y: number) => ({ nativeEvent: { layout: { x: 0, y, width: 300, height: 600 } } }) as any;
const makeRef = () => ({ current: { scrollTo: jest.fn() } as any });

describe('useDiscussionFocus', () => {
  beforeEach(() => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(false);
  });

  it('exposes the id to focus until it has been consumed', () => {
    const { result } = renderHook(() => useDiscussionFocus(makeRef(), { commentId: 'c9' }));
    expect(result.current.focusCommentId).toBe('c9');
  });

  it('has nothing to focus without a commentId', () => {
    const { result } = renderHook(() => useDiscussionFocus(makeRef(), {}));
    expect(result.current.focusCommentId).toBeUndefined();
  });

  it('scrolls to pane y + comment y − margin, then consumes the id', async () => {
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9' }));
    act(() => result.current.onPaneLayout(layout(400)));
    expect(ref.current.scrollTo).not.toHaveBeenCalled();     // comment position still unknown
    act(() => result.current.onFocusCommentLayout(120));
    await waitFor(() => expect(ref.current.scrollTo).toHaveBeenCalledTimes(1));
    expect(ref.current.scrollTo).toHaveBeenCalledWith({ y: 400 + 120 - FOCUS_TOP_MARGIN, animated: true });
    expect(result.current.focusCommentId).toBeUndefined();   // one-shot
  });

  it('does not rely on layout order: the comment may be reported before the pane lays out', async () => {
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9' }));
    act(() => result.current.onFocusCommentLayout(120));
    expect(ref.current.scrollTo).not.toHaveBeenCalled();     // pane offset still unknown
    act(() => result.current.onPaneLayout(layout(400)));
    await waitFor(() => expect(ref.current.scrollTo).toHaveBeenCalledWith({ y: 496, animated: true }));
  });

  it("adds the pane's own top padding (the thread starts below it)", async () => {
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9', paneTopPadding: 10 }));
    act(() => result.current.onPaneLayout(layout(400)));
    act(() => result.current.onFocusCommentLayout(120));
    await waitFor(() => expect(ref.current.scrollTo).toHaveBeenCalledWith({ y: 400 + 10 + 120 - FOCUS_TOP_MARGIN, animated: true }));
  });

  it('never scrolls above the top', async () => {
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9' }));
    act(() => result.current.onPaneLayout(layout(0)));
    act(() => result.current.onFocusCommentLayout(5));        // 5 − 24 < 0
    await waitFor(() => expect(ref.current.scrollTo).toHaveBeenCalledWith({ y: 0, animated: true }));
  });

  it('later pane layouts (a live comment growing the page) never scroll again', async () => {
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9' }));
    act(() => result.current.onPaneLayout(layout(400)));
    act(() => result.current.onFocusCommentLayout(120));
    await waitFor(() => expect(ref.current.scrollTo).toHaveBeenCalledTimes(1));
    act(() => result.current.onPaneLayout(layout(420)));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(ref.current.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('jumps instead of animating when the user prefers reduced motion', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9' }));
    act(() => result.current.onPaneLayout(layout(400)));
    act(() => result.current.onFocusCommentLayout(120));
    await waitFor(() => expect(ref.current.scrollTo).toHaveBeenCalledWith({ y: 496, animated: false }));
  });

  it('ignores a report while the pane is not on screen (hub flipped back to Applicants)', async () => {
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9', enabled: false }));
    act(() => result.current.onPaneLayout(layout(400)));
    act(() => result.current.onFocusCommentLayout(120));
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(ref.current.scrollTo).not.toHaveBeenCalled();
    expect(result.current.focusCommentId).toBe('c9');        // not consumed — nothing was shown
  });

  it('survives the ScrollView going away before the frame fires', async () => {
    const ref = makeRef();
    const { result } = renderHook(() => useDiscussionFocus(ref, { commentId: 'c9' }));
    act(() => result.current.onPaneLayout(layout(400)));
    act(() => result.current.onFocusCommentLayout(120));
    ref.current = null;                                      // unmounted before requestAnimationFrame ran
    await act(async () => { await new Promise((r) => setTimeout(r, 30)); });
    expect(result.current.focusCommentId).toBeUndefined();   // no throw, still consumed
  });
});
