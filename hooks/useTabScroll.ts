import { createContext, useContext, useEffect } from "react";
import { useAnimatedScrollHandler, useSharedValue, type SharedValue } from "react-native-reanimated";

/**
 * The collapsing header of a tab (components/TabScreen): how far each pane's
 * list is scrolled, and how much room the header takes above it. Each pane's
 * list reports into `scrolls[pane]`; the header follows the pane on screen.
 */
export interface TabScreenScroll {
  scrolls: SharedValue<number[]>;
  /** The header's height: every pane's content starts this far down. */
  top: number;
  /** The pane on screen, so only its list answers a tap on the clock. */
  pane: number;
}

export const TabScreenContext = createContext<TabScreenScroll | null>(null);

/** Which pane of a PaneSwitcher this is (0 outside one). */
export const TabPaneContext = createContext(0);

/**
 * For a scrolling list inside a TabScreen pane: an `onScroll` for an
 * Animated list (scrollEventThrottle 16) and the `top` to pad its content by,
 * so the big title sits above the first row and scrolls away with it.
 *
 * `active` false: a list that's mounted but not the one showing (the
 * Journal's calendar behind its list) doesn't move the header; turning it
 * back on hands the header its own offset. Outside a TabScreen (the same list
 * on its own screen) it reports nothing and `top` is 0. `mirror` gets the
 * list's offset too, for a host that wants to know where it is.
 */
export function useTabScroll(active = true, mirror?: SharedValue<number>) {
  const ctx = useContext(TabScreenContext);
  const pane = useContext(TabPaneContext);
  const scrolls = ctx?.scrolls;
  const offset = useSharedValue(0);
  const on = useSharedValue(active);

  useEffect(() => {
    on.set(active);
    if (!active || !scrolls) return;
    const y = offset.get();
    scrolls.modify((all) => {
      "worklet";
      const next = all.slice();
      next[pane] = y;
      return next;
    });
  }, [active, scrolls, pane, offset, on]);

  const onScroll = useAnimatedScrollHandler({
    onScroll: (e) => {
      const y = e.contentOffset.y;
      offset.set(y);
      mirror?.set(y);
      if (!scrolls || !on.get()) return;
      scrolls.modify((all) => {
        "worklet";
        const next = all.slice();
        next[pane] = y;
        return next;
      });
    },
  });

  return { onScroll, top: ctx?.top ?? 0, offset, onScreen: (ctx?.pane ?? 0) === pane };
}
