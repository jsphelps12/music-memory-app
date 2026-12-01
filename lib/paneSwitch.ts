// What the Yours / Shared pager (components/PaneSwitcher) is actually
// showing, read from its scroll events rather than from its selection: the
// native pager can take a selection without scrolling to it, and the two then
// disagree until the next swipe.

/** How close to a page boundary a scroll offset counts as resting on it. */
const REST_EPSILON = 0.01;

/**
 * The page fully on screen for one `onPageScroll` event (`position` is the
 * page at the left edge, `offset` the fraction scrolled past it), or null
 * while the pager sits between two pages.
 */
export function restingPage(position: number, offset: number): number | null {
  if (!Number.isFinite(position) || !Number.isFinite(offset)) return null;
  if (Math.abs(offset) < REST_EPSILON) return Math.round(position);
  if (Math.abs(1 - offset) < REST_EPSILON) return Math.round(position) + 1;
  return null;
}

/**
 * After a label tap has had time to scroll: whether the pager has to be
 * nudged onto the tapped page. Only when its scroll events are known to
 * arrive (`scrollSeen`), so a pager that never reports can't be "corrected"
 * away from where a tap did take it.
 */
export function needsResync(resting: number, target: number, scrollSeen: boolean): boolean {
  return scrollSeen && resting !== target;
}
