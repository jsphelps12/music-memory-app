/**
 * The arrival (2026-12): a moment saved in capture lands lit in the Journal.
 * Its row slides down into place and fades in, its cover light starts at the
 * playing strength and settles to a row's, and the save's success haptic
 * fires as it lands rather than as capture closes.
 *
 * Who fires the haptic: capture hands the moment over (expectArrival in
 * lib/timelineRefresh.ts) only when the Journal is the screen it closes to;
 * the Journal claims it on focus. Anything unclaimed after ARRIVAL_CLAIM_MS
 * gets its haptic from capture's fallback, so every save has exactly one.
 */

/** Wait before the row moves, so it lands with capture out of the way. */
export const ARRIVAL_DELAY_MS = 150;
/** The slide and fade into place. */
export const ARRIVAL_SLIDE_MS = 320;
/** How far above its place the row starts (pt). */
export const ARRIVAL_RISE = 12;
/** How long the light stays at the playing strength once the row is in. */
export const ARRIVAL_HOLD_MS = ARRIVAL_DELAY_MS + ARRIVAL_SLIDE_MS;
/** How long the light takes to settle to a row's. */
export const ARRIVAL_SETTLE_MS = 1600;
/** When the row stops being the arriving one (everything above, done). */
export const ARRIVAL_DONE_MS = ARRIVAL_HOLD_MS + ARRIVAL_SETTLE_MS + 200;
/** How long capture waits for the Journal to claim the arrival. */
export const ARRIVAL_CLAIM_MS = 1000;
/** Scrolled at most this far (pt), the top of the list is still in view. */
export const ARRIVAL_NEAR_TOP = 160;
/** The new row must land among the first few, where it's on screen. */
export const ARRIVAL_MAX_INDEX = 2;

/**
 * Whether the arriving row should animate: only where it can be seen, the
 * Journal's list (not the calendar or the Shared pane) at or near the top,
 * with the moment landing among its first rows. Otherwise it's simply there
 * (the haptic still fires).
 */
export function shouldAnimateArrival(opts: {
  /** The moment's position in the list, -1 if it isn't in it. */
  index: number;
  scrollY: number;
  listShowing: boolean;
}): boolean {
  return (
    opts.listShowing &&
    opts.index >= 0 &&
    opts.index <= ARRIVAL_MAX_INDEX &&
    opts.scrollY <= ARRIVAL_NEAR_TOP
  );
}

/** The bits of a navigator's state this reads (React Navigation's shape). */
export type NavStateLike = {
  index?: number;
  routes: ReadonlyArray<{ name: string; state?: NavStateLike }>;
};

/**
 * Whether capture closes back to the Journal: the screen under it in the root
 * stack is the tabs, showing the Journal ("index"). Tabs that haven't kept a
 * state of their own are on their first tab, the Journal.
 */
export function journalIsBeneath(
  state: NavStateLike | null | undefined,
  captureRoute = "create"
): boolean {
  const routes = state?.routes;
  if (!routes?.length) return false;
  let at = -1;
  for (let i = routes.length - 1; i >= 0; i--) {
    if (routes[i].name === captureRoute) {
      at = i;
      break;
    }
  }
  if (at <= 0) return false;
  const below = routes[at - 1];
  if (below.name !== "(tabs)") return false;
  const tabs = below.state;
  if (!tabs?.routes?.length) return true;
  return tabs.routes[tabs.index ?? 0]?.name === "index";
}
