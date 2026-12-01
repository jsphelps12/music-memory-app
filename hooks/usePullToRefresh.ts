import { useCallback, useRef, useState } from "react";

/**
 * Pull-to-refresh state for one list: `refreshing` is true only from the
 * user's pull until `refresh()` settles. Give each RefreshControl its own.
 *
 * Why not `isFetching && !isLoading`: that is also true for background
 * refetches (focus, invalidation after a save, leaving a pane), and those can
 * land while the list is off screen: the other Yours / Shared pane, a tab
 * that isn't showing, a screen under a pushed one. A RefreshControl told to
 * refresh off screen begins with the default (ink) tint and never gives its
 * room back when it ends, so a spinner or a ~60pt gap stays stuck above the
 * list. A pull only ever happens on the list in front of you.
 */
export function usePullToRefresh(refresh: () => Promise<unknown>) {
  const [refreshing, setRefreshing] = useState(false);
  const busy = useRef(false);

  const onRefresh = useCallback(async () => {
    if (busy.current) return;
    busy.current = true;
    setRefreshing(true);
    try {
      await refresh();
    } catch {
      // The query's own error state says what went wrong.
    } finally {
      busy.current = false;
      setRefreshing(false);
    }
  }, [refresh]);

  return { refreshing, onRefresh };
}
