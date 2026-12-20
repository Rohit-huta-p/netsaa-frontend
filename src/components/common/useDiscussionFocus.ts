// src/components/common/useDiscussionFocus.ts
//
// Screen-side half of "open the Discussion AT a specific comment" (a notification
// tap → /gigs/<id>?tab=discussion&commentId=<id>).
//
// DiscussionTab / DiscussionThreadView render inside the SCREEN's own ScrollView,
// so they can't scroll anything — they can only report where the comment is, in px
// from the top of the thread (`onFocusCommentLayout`). This hook adds the pane's
// own offset inside the scroll content and does the scrolling. onLayout order isn't
// guaranteed, so it waits until both numbers are known.
//
// It also owns the one-shot: once the scroll is issued `focusCommentId` goes
// undefined, so a thread that remounts later (switching tabs and back) is never
// scrolled or highlighted a second time. The id is read once, at mount — deep links
// open a fresh screen, they don't re-aim a mounted one.

import { useCallback, useRef, useState, type RefObject } from 'react';
import { AccessibilityInfo, type LayoutChangeEvent, type ScrollView } from 'react-native';

/** Breathing room kept above the comment once scrolled to (px). */
export const FOCUS_TOP_MARGIN = 24;

type Options = {
  /** The comment to bring into view. Undefined → the hook does nothing. */
  commentId?: string;
  /** False while the pane isn't on screen (the hub keeps Discussion mounted but
   *  hidden): a comment reported then is ignored rather than scrolled to. */
  enabled?: boolean;
  /** Padding above the discussion inside the pane View — its `onLayout` y is the
   *  pane's border-box top, the thread starts below this. */
  paneTopPadding?: number;
};

export function useDiscussionFocus(
  scrollRef: RefObject<ScrollView | null>,
  { commentId, enabled = true, paneTopPadding = 0 }: Options,
) {
  const [focusCommentId, setFocusCommentId] = useState<string | undefined>(commentId);
  const paneY = useRef<number | null>(null);
  const commentY = useRef<number | null>(null);

  const scrollWhenReady = useCallback(() => {
    if (paneY.current == null || commentY.current == null) return;
    const y = Math.max(0, paneY.current + paneTopPadding + commentY.current - FOCUS_TOP_MARGIN);
    commentY.current = null;
    setFocusCommentId(undefined);
    // One frame later so the ScrollView has taken in the content that just laid out
    // (scrollTo clamps to the old content height otherwise). Reduced motion → jump.
    requestAnimationFrame(async () => {
      const reduceMotion = await Promise.resolve(AccessibilityInfo.isReduceMotionEnabled()).catch(() => false);
      scrollRef.current?.scrollTo({ y, animated: !reduceMotion });
    });
  }, [paneTopPadding, scrollRef]);

  /** Attach to the View that wraps the discussion (a direct child of the ScrollView). */
  const onPaneLayout = useCallback((e: LayoutChangeEvent) => {
    paneY.current = e.nativeEvent.layout.y;
    scrollWhenReady();
  }, [scrollWhenReady]);

  /** Pass to DiscussionTab's `onFocusCommentLayout`. */
  const onFocusCommentLayout = useCallback((y: number) => {
    if (!enabled) return;
    commentY.current = y;
    scrollWhenReady();
  }, [enabled, scrollWhenReady]);

  return { focusCommentId, onPaneLayout, onFocusCommentLayout };
}

export default useDiscussionFocus;
