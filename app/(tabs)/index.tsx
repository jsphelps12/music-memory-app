import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { usePostHog } from "posthog-react-native";
import {
  AccessibilityInfo,
  Alert,
  View,
  Text,
  SectionList,
  type SectionListRenderItemInfo,
  TouchableOpacity,
  RefreshControl,
  StyleSheet,
  ActivityIndicator,
  type ViewInstance,
  type ListViewToken,
} from "react-native";
import * as Haptics from "expo-haptics";
import Animated, {
  FadeIn,
  FadeOut,
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
} from "react-native-reanimated";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import { useRouter } from "expo-router";
import { useFocusEffect, useIsFocused, useNavigation } from "expo-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayerActions } from "@/contexts/PlayerContext";
import { supabase } from "@/lib/supabase";
import { mapRowToMoment } from "@/lib/moments";
import { claimArrival, consumeListNotice, consumeTimelineStale, planFocusFetch } from "@/lib/timelineRefresh";
import {
  ARRIVAL_CLAIM_MS,
  ARRIVAL_DELAY_MS,
  ARRIVAL_DONE_MS,
  ARRIVAL_SLIDE_MS,
  shouldAnimateArrival,
} from "@/lib/momentArrival";
import { shouldRefreshOnResume, useOnForeground, useOnReconnect } from "@/lib/appFocus";
import {
  consumePrefetchPromise,
  consumePrefetchNetworkPromise,
  discardTimelinePrefetch,
  getTimelineCacheGeneration,
  writeTimelineCache,
  applyTimelineChanges,
  mergeFirstPage,
  appendPage,
  lastLoadedPage,
  TIMELINE_PAGE_SIZE,
} from "@/lib/timelinePrefetch";
import { MOMENT_CARD_COLUMNS } from "@/lib/momentColumns";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { NO_DATE_TITLE, groupMomentsByMonth, headerMonth, monthKeyOf, monthKeysOf, monthLabel } from "@/lib/monthGroups";
import { sequenceFromList, setMomentSequence } from "@/lib/momentSequence";
import { fetchUnviewedSharedCount } from "@/lib/momentShares";
import { MOODS } from "@/constants/Moods";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { SkeletonTimelineCard } from "@/components/Skeleton";
import { ErrorState } from "@/components/ErrorState";
import { ErrorBanner } from "@/components/ErrorBanner";
import { friendlyError } from "@/lib/errors";
import { MomentCard, type CardMenuAction } from "@/components/MomentCard";
import { MomentShareHost } from "@/components/MomentShareHost";
import { MomentAlbumSheet } from "@/components/MomentAlbumSheet";
import { SelectionAlbumSheet } from "@/components/SelectionAlbumSheet";
import { Button } from "@/components/Button";
import { confirmSheet } from "@/components/ConfirmSheet";
import { deleteMoments } from "@/lib/deleteMoments";
import { deleteMomentsConfirm, stopSongOfDeletedMoment } from "@/lib/momentActions";
import {
  albumAddNotice,
  bulkDeleteFailedTitle,
  pruneSelection,
  selectionTitle,
  toggleSelected,
} from "@/lib/momentSelection";
import { invalidateMomentCaches } from "@/lib/cacheInvalidation";
import { TabAction, TabScreen, TabScreenInset, TabScrollView, TabSectionList } from "@/components/TabScreen";
import { MonthPickerSheet } from "@/components/MonthPickerSheet";
import { DayPeekSheet } from "@/components/DayPeekSheet";
import { Icon } from "@/components/Icon";
import { CalendarView, type CalendarMoment } from "@/components/CalendarView";
import { EmptyState } from "@/components/EmptyState";
import { setJournalSelecting } from "@/lib/journalSelecting";
import { SharedWithYouList, useSharedWithMe } from "@/components/SharedWithYouList";
import { useFriends } from "@/hooks/useFriends";
import { Avatar } from "@/components/Avatar";
import { IconButton } from "@/components/IconButton";
import { MomentActionMenu, nativeMenuAction, type MenuAnchor, type MomentMenuItem } from "@/components/MomentActionMenu";
import { MenuButton } from "@/modules/context-menu";
import { DailyCheckInOffer } from "@/components/DailyCheckInOffer";
import { LastWeekRow } from "@/components/LastWeekRow";
import { useLastWeek } from "@/hooks/useLastWeek";
import { useMemoryWidget } from "@/hooks/useMemoryWidget";
import { lastWeekRowState } from "@/lib/lastWeek";
import { useOutbox } from "@/hooks/useOutbox";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { OutboxCard } from "@/components/OutboxCard";
import { removeOutboxItem, retryOutboxItem, type OutboxItem } from "@/lib/outbox";
import { subscribeOutboxSaved } from "@/lib/outboxSaved";
import { Album, Moment, MomentCardData } from "@/types";

const REFETCH_COOLDOWN_MS = 30_000;
// Reconnects can flap in a weak signal; a refresh within this window is enough.
const RECONNECT_COOLDOWN_MS = 10_000;
// One automatic retry when the launch network fetch fails after a cache paint.
const NETWORK_RETRY_MS = 5_000;
// Unread-shares count is a badge-style query — 60s staleTime per the convention.
const SHARED_BADGE_STALE_MS = 60_000;
// How long a brief notice ("Added 3 moments to …") stays up.
const NOTICE_MS = 2_500;
const EMPTY_SELECTION: ReadonlySet<string> = new Set();

/**
 * Every moment, just the columns the calendar draws, in timeline order (so a
 * day's tile is the same moment the list shows first). Paged: one response
 * stops at 1000 rows. Null on failure.
 */
async function fetchCalendarRows(userId: string): Promise<CalendarMoment[] | null> {
  try {
    const rows = await fetchAllRows<any>((from, to) =>
      supabase
        .from("moments")
        .select("id, moment_date, song_artwork_url, song_title, song_artist")
        .eq("user_id", userId)
        .order("moment_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(from, to)
    );
    return rows.map((r): CalendarMoment => ({
      id: r.id,
      momentDate: r.moment_date ?? null,
      songArtworkUrl: r.song_artwork_url ?? "",
      songTitle: r.song_title ?? "",
      songArtist: r.song_artist ?? "",
    }));
  } catch {
    return null;
  }
}

// Throws when the target isn't laid out yet; the calendar tap then just
// lands on the list where it was.
function scrollToMoment(list: SectionList, sectionIndex: number, itemIndex: number) {
  try {
    list.scrollToLocation({ sectionIndex, itemIndex, viewPosition: 0.3, animated: false });
  } catch {}
}

const MONTH_VIEWABILITY = { itemVisiblePercentThreshold: 10, minimumViewTime: 0 };
// A month picked in the header lands just below the label under the clock.
const MONTH_JUMP_OFFSET = 36;

// A month's heading to the top, just under the label; a no-op if the list
// isn't there (the failure handler retries one that isn't measured yet).
function scrollToMonth(list: SectionList | null, sectionIndex: number) {
  if (!list) return;
  try {
    list.scrollToLocation({ sectionIndex, itemIndex: 0, viewPosition: 0, viewOffset: MONTH_JUMP_OFFSET, animated: true });
  } catch {}
}

export default function TimelineScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  // The Home Screen widget's week of moments, from the whole library.
  useMemoryWidget();
  // One Journal offer at a time: the check-in offer waits while Last week's
  // access ask is up (or still loading). Shares LastWeekRow's query.
  const { data: lastWeek, isPending: lastWeekPending } = useLastWeek({ passive: true });
  const lastWeekAsking =
    (lastWeekPending && !!user) ||
    (!!lastWeek &&
      lastWeekRowState({
        week: lastWeek.week,
        access: lastWeek.access,
        askDismissed: lastWeek.askDismissed,
        dismissedWeek: lastWeek.dismissedWeek,
        hasContent: lastWeek.hasContent,
      }) === "ask");
  // Keyed on the id, not the user object: a token refresh replaces the object,
  // and that used to re-run the focus effect and refetch mid-scroll.
  const userId = user?.id;
  const userIdRef = useRef(userId);
  const theme = useTheme();
  const posthog = usePostHog();

  const styles = useMemo(() => createStyles(theme), [theme]);
  const [moments, setMoments] = useState<Moment[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [error, setError] = useState("");
  const [bannerError, setBannerError] = useState("");
  const lastFetchTime = useRef(0);
  // Set when the list on screen came from the disk cache and the network leg
  // failed. lastFetchTime is set by then (it also means "first load done"), so
  // without this the cooldown blocked the next focus/foreground refresh.
  const needsRefreshRef = useRef(false);
  const retryTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pageRef = useRef(0);
  // Blocks load-more while a refresh is resetting pageRef, so the two can't
  // interleave and leave pageRef describing something other than what's rendered.
  const refreshInFlightRef = useRef(false);
  // Latest rendered list and hasMore, for merging a refreshed first page into
  // it outside a state updater.
  const momentsRef = useRef<Moment[]>(moments);
  const hasMoreRef = useRef(hasMore);

  // Snapshot of the loaded timeline (every page) so the calendar can derive data without another query
  const timelineSnapshotRef = useRef<{ moments: Moment[]; hasMore: boolean } | null>(null);

  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [calendarLoading, setCalendarLoading] = useState(true);
  const [calendarMoments, setCalendarMoments] = useState<CalendarMoment[]>([]);
  const calendarFetchedRef = useRef<null | boolean>(null);
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);
  // The moment just saved in capture, landing at the top (lib/momentArrival.ts).
  const [arrivingId, setArrivingId] = useState<string | null>(null);
  // How far the list is scrolled, for whether a landing row would be seen.
  const listOffset = useSharedValue(0);

  // Select mode (list view only): taps tick cards, a bar offers Add to album
  // and Delete for all of them.
  const [selecting, setSelecting] = useState(false);
  // The tab bar hides the floating capture button while selecting.
  useEffect(() => {
    setJournalSelecting(selecting);
  }, [selecting]);
  useEffect(() => () => setJournalSelecting(false), []);
  const [selected, setSelected] = useState<ReadonlySet<string>>(EMPTY_SELECTION);
  const [bulkAlbumVisible, setBulkAlbumVisible] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [notice, setNotice] = useState("");
  // The card menu's sheets, one instance for the whole list. The moment
  // outlives `visible` so a sheet keeps its content while it slides away.
  const [shareMoment, setShareMoment] = useState<MomentCardData | null>(null);
  const [shareVisible, setShareVisible] = useState(false);
  const [albumMomentId, setAlbumMomentId] = useState<string | null>(null);
  const [albumVisible, setAlbumVisible] = useState(false);
  const queryClient = useQueryClient();
  const player = usePlayerActions();

  // Journal = Yours | Shared (2026-11-20). Shared is "Shared with you", the
  // moments friends sent; its label carries a dot while any are unread,
  // driven by the cheap unread count, which the list invalidates once it has
  // marked them seen.
  const { data: unviewedCount = 0, refetch: refetchUnviewed, dataUpdatedAt: unviewedUpdatedAt } = useQuery({
    queryKey: ["sharedUnviewed", user?.id],
    queryFn: () => fetchUnviewedSharedCount(user!.id),
    staleTime: SHARED_BADGE_STALE_MS,
    enabled: !!user,
  });
  // No friends and nothing ever shared: only Yours, no switch. Decided on
  // loaded data only, so while either is loading the switch stays as last
  // known (cached), or hidden, rather than flashing in and out.
  const { data: friends } = useFriends();
  const { data: sharedItems } = useSharedWithMe();
  const showShared = (friends?.length ?? 0) > 0 || (sharedItems?.length ?? 0) > 0;
  const [pane, setPane] = useState<"yours" | "shared">("yours");
  // A hidden switch puts the pager back on Yours (PaneSwitcher); follow it.
  if (!showShared && pane !== "yours") setPane("yours");
  const isFocused = useIsFocused();
  // Read through a ref: as a focus-effect dependency it re-ran the effect on
  // every badge update, which during a cold start fired a second
  // fetchMoments(true) before the first had finished.
  const unviewedUpdatedAtRef = useRef(unviewedUpdatedAt);

  const viewModeRef = useRef(viewMode);
  const paneRef = useRef(pane);

  // Latest values for the async callbacks below. Synced in a layout effect,
  // not during render (the React Compiler skips components that touch refs in
  // render); it runs in the same commit, before any other effect or callback.
  useLayoutEffect(() => {
    userIdRef.current = userId;
    momentsRef.current = moments;
    hasMoreRef.current = hasMore;
    unviewedUpdatedAtRef.current = unviewedUpdatedAt;
    viewModeRef.current = viewMode;
    paneRef.current = pane;
  }, [userId, moments, hasMore, unviewedUpdatedAt, viewMode, pane]);

  // Clear data on user change (sign out / sign in as different user)
  useEffect(() => {
    setMoments([]);
    momentsRef.current = [];
    pageRef.current = 0;
    setCalendarMoments([]);
    calendarFetchedRef.current = null;
    lastFetchTime.current = 0;
    needsRefreshRef.current = false;
    timelineSnapshotRef.current = null;
    return () => {
      if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
      retryTimerRef.current = null;
    };
  }, [userId]);

  const sectionListRef = useRef<SectionList>(null);

  const listOpacity = useSharedValue(1);
  const calendarOpacity = useSharedValue(0);
  const listAnimStyle = useAnimatedStyle(() => ({ opacity: listOpacity.get() }));
  const calendarAnimStyle = useAnimatedStyle(() => ({ opacity: calendarOpacity.get() }));

  // `silent`: a refresh of a calendar already on screen, without the spinner.
  const fetchCalendarMoments = useCallback(async (silent = false) => {
    if (!userId) return;
    if (!silent) setCalendarLoading(true);

    const snapshot = timelineSnapshotRef.current;
    if (snapshot && !snapshot.hasMore) {
      setCalendarMoments(snapshot.moments);
      calendarFetchedRef.current = true;
      setCalendarLoading(false);
      return;
    }

    const rows = await fetchCalendarRows(userId);
    if (userIdRef.current !== userId) return;
    if (rows) {
      setCalendarMoments(rows);
      calendarFetchedRef.current = true;
    } else {
      calendarFetchedRef.current = false;
    }
    setCalendarLoading(false);
  }, [userId]);

  const exitSelect = useCallback(() => {
    setSelecting(false);
    setSelected(EMPTY_SELECTION);
  }, []);

  // Both views stay mounted; this only crossfades them. Fading to the view
  // already shown is a no-op, so callers needn't check first. Select mode is
  // the list's alone, so the calendar ends it.
  const showView = useCallback((mode: "list" | "calendar") => {
    listOpacity.set(withTiming(mode === "list" ? 1 : 0, { duration: 200 }));
    calendarOpacity.set(withTiming(mode === "calendar" ? 1 : 0, { duration: 200 }));
    setViewMode(mode);
    if (mode !== "list") exitSelect();
  }, [listOpacity, calendarOpacity, exitSelect]);

  // Opening the calendar loads it if the list changed since it last did.
  useEffect(() => {
    if (viewMode === "calendar" && calendarFetchedRef.current !== true) fetchCalendarMoments();
  }, [viewMode, fetchCalendarMoments]);

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch().onEnd((e) => {
        "worklet";
        if (e.scale < 0.75) {
          runOnJS(showView)("list");
        } else if (e.scale > 1.3) {
          runOnJS(showView)("calendar");
        }
      }),
    [showView]
  );

  const navigation = useNavigation();

  useEffect(() => {
    return navigation.addListener("tabPress" as any, () => {
      if (viewMode === "calendar") showView("list");
      // Tapping Journal again (already on it) goes back to the top, where the title is.
      else if (navigation.isFocused()) sectionListRef.current?.getScrollResponder()?.scrollTo({ y: 0, animated: true });
    });
  }, [navigation, viewMode, showView]);

  const handleDayPress = useCallback((momentId: string) => {
    showView("list");
    setPendingScrollId(momentId);
  }, [showView]);

  // Long-press a calendar day: peek at it (DayPeekSheet); a row opens the
  // moment once the sheet has gone.
  const [peekDay, setPeekDay] = useState<CalendarMoment[] | null>(null);
  const openAfterPeekRef = useRef<string | null>(null);
  const handleDayLongPress = useCallback((dayMoments: CalendarMoment[]) => {
    posthog?.capture("calendar_day_peeked", { count: dayMoments.length });
    setPeekDay(dayMoments);
  }, [posthog]);
  const openFromPeek = useCallback((momentId: string) => {
    openAfterPeekRef.current = momentId;
    setPeekDay(null);
  }, []);
  const afterPeek = useCallback(() => {
    const id = openAfterPeekRef.current;
    openAfterPeekRef.current = null;
    if (id) router.push({ pathname: "/moment/[id]", params: { id } });
  }, [router]);

  const handleYearPress = useCallback((year: number) => {
    posthog?.capture("year_colour_opened", { from: "calendar" });
    router.push(`/year-colour/${year}` as any);
  }, [posthog, router]);

  // The month at the top of each view, for the label under the clock.
  const [visibleMonth, setVisibleMonth] = useState<string | null>(null);
  const [calendarMonth, setCalendarMonth] = useState<string | null>(null);
  const onViewableMonths = useCallback(({ viewableItems }: { viewableItems: ListViewToken[] }) => {
    const first = viewableItems.find((v) => v.section);
    const title = (first?.section as { title?: string } | undefined)?.title;
    if (title) setVisibleMonth(title);
  }, []);

  // The view button's menu, the three ways to see Yours: List and Calendar
  // are in-place views (both stay mounted), Map is its own screen. The native
  // UIMenu (MenuButton), or MomentActionMenu on a binary without it; a row
  // runs once the menu has closed either way.
  const chooseView = (view: "list" | "calendar" | "map") => {
    posthog?.capture("journal_view_changed", { view });
    if (view === "map") router.push("/moments-map" as any);
    else showView(view);
  };
  const viewMenuItems: MomentMenuItem[] = [
    { key: "list", label: "List", icon: "list-outline", onPress: () => chooseView("list") },
    { key: "calendar", label: "Calendar", icon: "calendar-outline", onPress: () => chooseView("calendar") },
    { key: "map", label: "Map", icon: "map-outline", onPress: () => chooseView("map") },
  ];
  const viewIcon = viewMode === "list" ? "reorder-two-outline" : "calendar-outline";
  const [viewMenuAnchor, setViewMenuAnchor] = useState<MenuAnchor | null>(null);
  const viewButtonRef = useRef<ViewInstance>(null);
  // The JS fallback, anchored under the button.
  const openViewMenu = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    viewButtonRef.current?.measureInWindow((x, y, width, height) => {
      setViewMenuAnchor({ x, y, width, height });
    });
  };

  // Moving to Shared ends select mode (selecting is Yours' alone; swiping is
  // off meanwhile, but the label can still be tapped).
  const handlePaneChange = useCallback((key: string, via: "tap" | "swipe") => {
    const next = key === "shared" ? "shared" : "yours";
    setPane(next);
    posthog?.capture("pane_switched", { tab: "journal", pane: next, via });
    if (next === "shared") {
      exitSelect();
      posthog?.capture("shared_with_me_opened", { unviewed_count: unviewedCount, from: "journal_pane" });
    }
  }, [exitSelect, posthog, unviewedCount]);

  // Each month's title is formatted once (lib/monthGroups.ts), not per moment.
  const sections = useMemo(() => groupMomentsByMonth(moments), [moments]);


  useEffect(() => {
    if (!pendingScrollId || sections.length === 0) return;
    const sectionIndex = sections.findIndex((s) => s.data.some((m) => m.id === pendingScrollId));
    if (sectionIndex < 0) return;
    const itemIndex = sections[sectionIndex].data.findIndex((m) => m.id === pendingScrollId);
    setPendingScrollId(null);
    setTimeout(() => {
      const list = sectionListRef.current;
      if (list) scrollToMoment(list, sectionIndex, itemIndex);
    }, 100);
  }, [pendingScrollId, sections]);

  // Sets the rendered list and keeps the snapshot (used by the calendar and
  // the focus-time prepend/delete) in step with it, every page included.
  // The calendar derives from that snapshot (or its own query), so any change
  // here makes it out of date: it refetches on its next open, or now if it's
  // the visible view. It used to keep its first snapshot until a pull.
  const applyList = useCallback((list: Moment[], nextHasMore: boolean) => {
    momentsRef.current = list;
    timelineSnapshotRef.current = { moments: list, hasMore: nextHasMore };
    setMoments(list);
    setHasMore(nextHasMore);
    calendarFetchedRef.current = null;
    if (viewModeRef.current === "calendar") fetchCalendarMoments(true);
  }, [fetchCalendarMoments]);

  // Tap the month under the clock: pick a month to jump to (MonthPickerSheet).
  const [monthPickerOpen, setMonthPickerOpen] = useState(false);
  const [pendingMonth, setPendingMonth] = useState<string | null>(null);
  // Every month with a moment comes from the calendar's rows (the whole
  // library); until they're in, null (a spinner), or the loaded list's if
  // they couldn't be read.
  const pickerMonths =
    calendarMoments.length > 0
      ? monthKeysOf(calendarMoments)
      : calendarLoading
        ? null
        : monthKeysOf(moments);
  const visibleMonthKey = monthKeyOf(sections.find((s) => s.title === visibleMonth)?.data[0]?.momentDate);
  const openMonthPicker = () => {
    Haptics.selectionAsync();
    if (calendarFetchedRef.current !== true) void fetchCalendarMoments();
    setMonthPickerOpen(true);
  };

  // Loads the list down through `key`'s month in one go (everything dated on
  // or after its first day), so a month far below what's paged in can be
  // jumped to. Paging carries on from there.
  const loadThroughMonth = useCallback(
    (key: string): Promise<boolean> => {
      if (!userId || refreshInFlightRef.current) return Promise.resolve(false);
      const loaded = momentsRef.current.length;
      setLoadingMore(true);
      return fetchAllRows<any>((from, to) =>
        supabase
          .from("moments")
          .select(MOMENT_CARD_COLUMNS)
          .eq("user_id", userId)
          .gte("moment_date", `${key}-01`)
          .order("moment_date", { ascending: false, nullsFirst: false })
          .order("created_at", { ascending: false })
          .order("id", { ascending: false })
          .range(loaded + from, loaded + to)
      )
        .then((rows) => {
          if (userIdRef.current !== userId) return false;
          const next = appendPage(momentsRef.current, rows.map(mapRowToMoment));
          pageRef.current = lastLoadedPage(next.length);
          applyList(next, true);
          return true;
        })
        .catch((e: unknown) => {
          setBannerError(friendlyError(e));
          return false;
        })
        .finally(() => setLoadingMore(false));
    },
    [userId, applyList]
  );

  const jumpToMonth = (key: string) => {
    setMonthPickerOpen(false);
    posthog?.capture("journal_month_jumped");
    const loaded = momentsRef.current.some((m) => monthKeyOf(m.momentDate) === key);
    if (loaded || !hasMoreRef.current) {
      setPendingMonth(key);
      return;
    }
    void loadThroughMonth(key).then((ok) => {
      if (ok) setPendingMonth(key);
    });
  };

  // A jump that lands beyond what the list has measured: scroll near it by
  // the average row, then try again once those rows are laid out.
  const lastJumpRef = useRef<{ sectionIndex: number } | null>(null);
  const handleScrollToIndexFailed = useCallback((info: { index: number; averageItemLength: number }) => {
    sectionListRef.current?.getScrollResponder()?.scrollTo({ y: info.averageItemLength * info.index, animated: false });
    const jump = lastJumpRef.current;
    lastJumpRef.current = null;
    if (!jump) return;
    setTimeout(() => {
      scrollToMonth(sectionListRef.current, jump.sectionIndex);
    }, 150);
  }, []);

  useEffect(() => {
    if (!pendingMonth) return;
    const sectionIndex = sections.findIndex((s) => s.title === monthLabel(pendingMonth));
    if (sectionIndex < 0) return;
    setPendingMonth(null);
    lastJumpRef.current = { sectionIndex };
    setTimeout(() => {
      scrollToMonth(sectionListRef.current, sectionIndex);
    }, 100);
  }, [pendingMonth, sections]);

  // The first page to disk, so the next launch paints what's on screen now.
  // `generation` is from when the data was fetched; see writeTimelineCache.
  const persistFirstPage = useCallback(
    (list: Moment[], generation?: number) => {
      if (!userId || userIdRef.current !== userId) return;
      writeTimelineCache(userId, list, generation);
    },
    [userId]
  );

  const mergeFresh = useCallback((fresh: Moment[]) => {
    const merged = mergeFirstPage(momentsRef.current, fresh, hasMoreRef.current);
    pageRef.current = lastLoadedPage(merged.moments.length);
    applyList(merged.moments, merged.hasMore);
  }, [applyList]);

  // The launch retry calls the latest fetchMoments through this; declared
  // before the callbacks that read it so the compiler knows it's a ref.
  const fetchMomentsRef = useRef<(showLoading: boolean) => Promise<void>>(() => Promise.resolve());

  const fetchMomentsInner = useCallback(
    async (showLoading: boolean, append = false, skipPrefetch = false) => {
      if (!userId) return;
      if (!append) {
        pageRef.current = 0;
        refreshInFlightRef.current = true;
      }
      if (showLoading) setLoading(true);
      const t0 = Date.now();

      if (skipPrefetch) discardTimelinePrefetch(userId);
      if (showLoading && !append && !skipPrefetch) {
        const prefetchPromise = consumePrefetchPromise(userId);
        if (prefetchPromise) {
          const prefetched = await prefetchPromise.catch(() => null);
          if (prefetched !== null && userIdRef.current === userId) {
            applyList(prefetched, prefetched.length === TIMELINE_PAGE_SIZE);
            setLoading(false);
            lastFetchTime.current = Date.now();
            posthog?.capture("timeline_load", {
              source: "cold_start",
              served_from: "prefetch_cache",
              duration_ms: Date.now() - t0,
              moment_count: prefetched.length,
            });

            // The paint above may have come from the disk cache, i.e. the server
            // state as of the previous launch. Apply the network result when it
            // lands so a moment created last session isn't silently missing.
            // It can land after the user has already paged further (slow
            // network), so it's merged as a first page rather than replacing
            // the list, which used to drop the appended pages.
            const networkPromise = consumePrefetchNetworkPromise(userId);
            if (networkPromise) {
              networkPromise
                .then((fresh) => {
                  if (userIdRef.current !== userId) return; // signed out meanwhile
                  if (fresh === null) {
                    // Offline or failed: the list is last launch's cache. Say
                    // so, retry once shortly, and let the next focus or
                    // foreground refresh regardless of the cooldown.
                    needsRefreshRef.current = true;
                    setBannerError("Couldn't refresh. Showing your saved moments.");
                    if (retryTimerRef.current) clearTimeout(retryTimerRef.current);
                    retryTimerRef.current = setTimeout(() => {
                      retryTimerRef.current = null;
                      if (needsRefreshRef.current && userIdRef.current === userId) {
                        fetchMomentsRef.current(false);
                      }
                    }, NETWORK_RETRY_MS);
                    return;
                  }
                  mergeFresh(fresh); // the prefetch wrote this page to disk itself
                })
                .catch(() => {});
            }
            return;
          }
        }
      }
      setBannerError("");
      if (showLoading) setError("");

      // After the prefetch was consumed or discarded, so its own cache write
      // doesn't count as superseding this one.
      const cacheGeneration = getTimelineCacheGeneration();
      const from = pageRef.current * TIMELINE_PAGE_SIZE;
      const { data, error: fetchError } = await supabase
        .from("moments")
        .select(MOMENT_CARD_COLUMNS)
        .eq("user_id", userId)
        .order("moment_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false })
        .range(from, from + TIMELINE_PAGE_SIZE - 1);

      if (fetchError) {
        if (showLoading) {
          setError(friendlyError(fetchError));
        } else {
          setBannerError(friendlyError(fetchError));
        }
        // Roll back the optimistic page increment from handleLoadMore. Without
        // this, the next load-more skips a whole page and those moments never
        // appear until the app restarts.
        if (append && pageRef.current > 0) pageRef.current -= 1;
        // A failed background refresh keeps the list it had, so paging
        // continues from what's loaded rather than from page 0.
        if (!append) pageRef.current = lastLoadedPage(momentsRef.current.length);
        setLoading(false);
        return;
      }

      if (userIdRef.current !== userId) return; // signed out meanwhile

      const mapped: Moment[] = (data ?? []).map(mapRowToMoment);

      if (append) {
        applyList(appendPage(momentsRef.current, mapped), mapped.length === TIMELINE_PAGE_SIZE);
      } else if (showLoading) {
        applyList(mapped, mapped.length === TIMELINE_PAGE_SIZE);
      } else {
        // Background refresh (focus, pull-to-refresh, retry): refetch page 0
        // and merge it, keeping the pages the user has scrolled through.
        mergeFresh(mapped);
      }
      if (!append) {
        persistFirstPage(momentsRef.current, cacheGeneration);
        needsRefreshRef.current = false;
      }
      setLoading(false);
      lastFetchTime.current = Date.now();

      if (!append) {
        posthog?.capture("timeline_load", {
          source: showLoading ? "cold_start" : "background_refresh",
          served_from: "network",
          duration_ms: Date.now() - t0,
          moment_count: mapped.length,
        });
      }
    },
    // The retry calls fetchMoments through a ref: it wraps this function.
    [userId, posthog, applyList, mergeFresh, persistFirstPage]
  );

  // .finally() rather than try/finally, which the React Compiler can't handle.
  const fetchMoments = useCallback(
    (showLoading: boolean, append = false, skipPrefetch = false): Promise<void> =>
      fetchMomentsInner(showLoading, append, skipPrefetch).finally(() => {
        if (!append) refreshInFlightRef.current = false;
      }),
    [fetchMomentsInner]
  );
  useEffect(() => {
    fetchMomentsRef.current = fetchMoments;
  }, [fetchMoments]);

  const handleLoadMore = useCallback(async () => {
    // Don't append while a refresh is resetting pageRef — the two racing would
    // leave pageRef out of sync with what's rendered and skip a page.
    if (!hasMore || loadingMore || refreshInFlightRef.current) return;
    setLoadingMore(true);
    pageRef.current += 1;
    await fetchMoments(false, true);
    setLoadingMore(false);
  }, [hasMore, loadingMore, fetchMoments]);

  // Back from the background: the tab never lost focus, so the effect below
  // doesn't run. Without this the Journal showed whatever it had when the app
  // was backgrounded, hours old, until a pull-to-refresh. The calendar follows
  // via applyList when the refresh lands.
  useOnForeground(() => {
    if (!userId) return;
    if (
      shouldRefreshOnResume(lastFetchTime.current, Date.now(), REFETCH_COOLDOWN_MS, needsRefreshRef.current)
    ) {
      fetchMoments(false);
    }
    if (Date.now() - unviewedUpdatedAtRef.current >= SHARED_BADGE_STALE_MS) refetchUnviewed();
  });

  // Back online after a dead zone: catch up, unless a refresh just ran.
  useOnReconnect(() => {
    if (!userId || lastFetchTime.current === 0) return;
    if (needsRefreshRef.current || Date.now() - lastFetchTime.current >= RECONNECT_COOLDOWN_MS) {
      fetchMoments(false);
    }
  });

  // Catching up with changes made elsewhere: on focus, and while focused
  // when the outbox saves a moment (below).
  const catchUp = useCallback(() => {
    // A brief word left by the screen that just closed (capture, after an
    // offline save).
    const leftNotice = consumeListNotice();
    if (leftNotice) setNotice(leftNotice);
    const changes = consumeTimelineStale();
    const { stale } = changes;
    const arrival = claimArrival(ARRIVAL_CLAIM_MS);
    const elapsed = Date.now() - lastFetchTime.current;

    // Applied before the refresh below lands, so the change shows at once.
    // Only once something is loaded; otherwise the first fetch brings it.
    const applyNow =
      !!timelineSnapshotRef.current && (changes.pendingMoments.length > 0 || changes.deletedMomentIds.length > 0);
    let arrivalIndex = -1;
    if (applyNow) {
      const before = momentsRef.current;
      // Saved moments in their timeline position, replacing their rows by id
      // (an edit past the first page too); deleted ones go.
      const list = applyTimelineChanges(before, changes, hasMoreRef.current);
      // A row that was already there (a refresh beat us to it) isn't arriving.
      if (arrival && !before.some((m) => m.id === arrival)) {
        arrivalIndex = list.findIndex((m) => m.id === arrival);
      }
      applyList(list, hasMoreRef.current);
      persistFirstPage(list);
    }

    // The moment just saved lands (lib/momentArrival.ts): it slides in,
    // once, only where it can be seen, and the save's one success haptic
    // fires as it lands. Elsewhere it's simply there and the haptic fires now.
    if (arrival) {
      const animate = shouldAnimateArrival({
        index: arrivalIndex,
        // An empty Journal had no list to scroll: the first moment is on top.
        scrollY: momentsRef.current.length <= 1 ? 0 : listOffset.get(),
        listShowing: viewModeRef.current === "list" && paneRef.current === "yours",
      });
      if (animate) {
        setArrivingId(arrival);
        setTimeout(
          () => Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success),
          ARRIVAL_DELAY_MS + ARRIVAL_SLIDE_MS
        );
        setTimeout(() => setArrivingId((id) => (id === arrival ? null : id)), ARRIVAL_DONE_MS);
      } else {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
    }

    if (stale) calendarFetchedRef.current = null;
    // applyList above already refreshed a visible calendar.
    if (!applyNow && viewModeRef.current === "calendar" && calendarFetchedRef.current !== true) {
      fetchCalendarMoments();
    }
    const plan = planFocusFetch({
      hasFetched: lastFetchTime.current !== 0,
      stale: stale || needsRefreshRef.current,
      elapsedMs: elapsed,
      cooldownMs: REFETCH_COOLDOWN_MS,
    });
    if (plan === "initial") fetchMoments(true);
    else if (plan === "initial_fresh") fetchMoments(true, false, true);
    else if (plan === "refresh") fetchMoments(false);

    // The Shared label's unread dot, on the badge cooldown.
    if (userId && Date.now() - unviewedUpdatedAtRef.current >= SHARED_BADGE_STALE_MS) refetchUnviewed();
  }, [fetchMoments, fetchCalendarMoments, userId, refetchUnviewed, applyList, persistFirstPage, listOffset]);
  useFocusEffect(catchUp);
  // The outbox often saves while the Journal is on screen (the connection
  // comes back with it open): show the moment now, not on the next focus.
  useEffect(() => {
    if (!isFocused) return;
    return subscribeOutboxSaved(catchUp);
  }, [isFocused, catchUp]);

  // Moments that haven't saved yet (lib/outbox.ts), newest first, above the
  // first month. Rejected ones wait for Try again or Discard.
  const outbox = useOutbox();
  const handleRetryOutbox = useCallback((item: OutboxItem) => {
    Haptics.selectionAsync();
    posthog?.capture("outbox_retry_tapped");
    void retryOutboxItem(item.userId, item.id);
  }, [posthog]);
  const handleDiscardOutbox = useCallback(async (item: OutboxItem) => {
    const ok = await confirmSheet({
      title: "Discard this moment?",
      message: "It hasn't been saved.",
      confirmLabel: "Discard",
      destructive: true,
    });
    if (!ok) return;
    posthog?.capture("outbox_discarded");
    await removeOutboxItem(item.userId, item.id);
  }, [posthog]);

  // The calendar is refreshed by applyList once the new list lands: fetching
  // it alongside used the snapshot from before the refresh.
  // Only a pull shows the spinner (hooks/usePullToRefresh).
  const refreshAll = useCallback(
    () => Promise.all([fetchMoments(false), refetchUnviewed()]),
    [fetchMoments, refetchUnviewed]
  );
  const { refreshing, onRefresh: handleRefresh } = usePullToRefresh(refreshAll);

  const allMoods = useMemo(
    () => [...MOODS, ...(profile?.customMoods ?? [])],
    [profile?.customMoods]
  );

  // In-place removal for long-press delete: the stale signal set by
  // deleteMomentWithCleanup only takes effect on the next focus, and deleting
  // from the card never leaves the screen.
  const removeFromList = useCallback((ids: readonly string[]) => {
    const gone = new Set(ids);
    const list = momentsRef.current.filter((m) => !gone.has(m.id));
    applyList(list, hasMoreRef.current);
    persistFirstPage(list);
    setCalendarMoments((prev) => prev.filter((m) => !gone.has(m.id)));
  }, [applyList, persistFirstPage]);
  const handleCardDeleted = useCallback((deletedId: string) => removeFromList([deletedId]), [removeFromList]);

  // Opening a moment hands over the list in the order it's shown (months
  // grouped as the sections are), so left and right on the moment flip
  // through it. Only what's loaded: the last loaded moment is the end.
  const handleOpenMoment = useCallback((item: MomentCardData) => {
    const shown = groupMomentsByMonth(momentsRef.current).flatMap((s) => s.data);
    setMomentSequence(sequenceFromList(shown, item.id));
  }, []);

  // ── Select mode ─────────────────────────────────────────────────────────
  // Leaving the tab (or pushing a screen over it) ends it.
  useFocusEffect(useCallback(() => exitSelect, [exitSelect]));

  // A moment that leaves the list (deleted elsewhere, a refresh) leaves the
  // selection too; with nothing left to select, select mode ends.
  useEffect(() => {
    if (moments.length === 0) {
      exitSelect();
      return;
    }
    setSelected((prev) => pruneSelection(prev, moments.map((m) => m.id)));
  }, [moments, exitSelect]);

  useEffect(() => {
    if (!notice) return;
    AccessibilityInfo.announceForAccessibility(notice);
    const t = setTimeout(() => setNotice(""), NOTICE_MS);
    return () => clearTimeout(t);
  }, [notice]);

  const enterSelect = useCallback((firstId?: string) => {
    Haptics.selectionAsync();
    setNotice("");
    setSelecting(true);
    setSelected(firstId ? new Set([firstId]) : EMPTY_SELECTION);
  }, []);

  const toggleSelect = useCallback((id: string) => {
    setSelected((prev) => toggleSelected(prev, id));
  }, []);

  // The card menu's Share, Add to album and Select.
  const handleMenuAction = useCallback((action: CardMenuAction, item: MomentCardData) => {
    if (action === "select") {
      enterSelect(item.id);
    } else if (action === "share") {
      Haptics.selectionAsync();
      setShareMoment(item);
      setShareVisible(true);
      posthog?.capture("moment_shared", { song_title: item.songTitle, song_artist: item.songArtist, from: "journal_menu" });
    } else {
      Haptics.selectionAsync();
      setAlbumMomentId(item.id);
      setAlbumVisible(true);
    }
  }, [enterSelect, posthog]);

  // The share sheet's own Add to album row, once that sheet has closed.
  const shareToAlbum = useCallback(() => {
    if (!shareMoment) return;
    setAlbumMomentId(shareMoment.id);
    setAlbumVisible(true);
  }, [shareMoment]);

  const selectedIds = useMemo(() => [...selected], [selected]);

  const handleBulkAdded = useCallback((album: Album, result: { added: string[]; skipped: string[] }) => {
    setBulkAlbumVisible(false);
    exitSelect();
    posthog?.capture("moments_added_to_album", { count: result.added.length, skipped: result.skipped.length });
    setNotice(albumAddNotice(album.name, result.added.length, result.skipped.length));
  }, [exitSelect, posthog]);

  const handleBulkDelete = useCallback(async () => {
    if (bulkDeleting || selected.size === 0) return;
    const targets = momentsRef.current.filter((m) => selected.has(m.id));
    if (targets.length === 0) return;
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
    if (!(await confirmSheet(deleteMomentsConfirm(targets.length)))) return;
    setBulkDeleting(true);
    const result = await deleteMoments(targets);
    setBulkDeleting(false);

    const deleted = new Set(result.succeeded);
    // Gone moments shouldn't keep playing (or linger paused in the mini player).
    for (const m of targets) {
      if (!deleted.has(m.id)) continue;
      stopSongOfDeletedMoment(player, m);
      posthog?.capture("moment_deleted", { song_title: m.songTitle, song_artist: m.songArtist, bulk: true });
    }
    if (result.succeeded.length > 0) {
      invalidateMomentCaches(queryClient, userId);
      removeFromList(result.succeeded);
    }
    if (result.failed.length > 0) {
      // The ones that didn't go stay ticked, ready to try again.
      setSelected(new Set(result.failed));
      Alert.alert(bulkDeleteFailedTitle(result.failed.length, targets.length), friendlyError(result.firstError));
      return;
    }
    exitSelect();
  }, [bulkDeleting, selected, player, posthog, queryClient, userId, removeFromList, exitSelect]);

  const renderMoment = useCallback(({ item, index, section }: SectionListRenderItemInfo<Moment>) => (
    <MomentCard
      railShowsDay={index === 0 || section.data[index - 1]?.momentDate !== item.momentDate}
      item={item}
      allMoods={allMoods}
      onDeleted={handleCardDeleted}
      currentUserId={userId}
      onMenuAction={handleMenuAction}
      selecting={selecting}
      selected={selecting && selected.has(item.id)}
      onToggleSelect={toggleSelect}
      onOpen={handleOpenMoment}
      arriving={item.id === arrivingId}
      dateRail
    />
  ), [allMoods, handleCardDeleted, userId, handleMenuAction, selecting, selected, toggleSelect, handleOpenMoment, arrivingId]);

  const listHeader = (
    <>
      {bannerError ? (
        <ErrorBanner
          message={bannerError}
          onRetry={() => fetchMoments(false)}
          onDismiss={() => setBannerError("")}
        />
      ) : null}
      {/* Offers step aside while choosing moments. */}
      {userId && !selecting ? <LastWeekRow /> : null}
      {userId && !selecting ? (
        <DailyCheckInOffer userId={userId} hasMoments={moments.length > 0} waiting={lastWeekAsking} />
      ) : null}
      {outbox.items.map((item) => (
        <OutboxCard key={item.id} item={item} onRetry={handleRetryOutbox} onDiscard={handleDiscardOutbox} />
      ))}
    </>
  );

  // What the label under the clock says once the title has scrolled away.
  const headerLabel = selecting
    ? undefined
    : pane === "shared"
      ? "Shared with you"
      : viewMode === "calendar"
        ? calendarMonth ? headerMonth(calendarMonth) : "Journal"
        : visibleMonth === NO_DATE_TITLE
          ? "No date"
          : visibleMonth ? headerMonth(visibleMonth) : "Journal";
  const canPickMonth = !selecting && pane === "yours" && viewMode === "list" && moments.length > 0;

  return (
    <View style={styles.container}>
      <TabScreen
        title={selecting ? selectionTitle(selected.size) : "Journal"}
        label={headerLabel}
        onLabelPress={canPickMonth ? openMonthPicker : undefined}
        labelAccessibilityHint={canPickMonth ? "Pick a month to jump to" : undefined}
        holdActions={selecting}
        actions={
          selecting ? (
            <TabAction>
              <Button
                label="Done"
                variant="text"
                size="pill"
                onPress={exitSelect}
                testID="select-done"
              />
            </TabAction>
          ) : (
          <>
            {/* The view button: its icon is the view on screen, its menu
                List / Calendar / Map. Yours only: Shared has one view. */}
            {pane === "yours" ? (
              <TabAction>
                {MenuButton ? (
                  // The native button is what's tapped (and carries the
                  // testID); the IconButton inside only draws the icon.
                  <MenuButton
                    actions={viewMenuItems.map(nativeMenuAction)}
                    onAction={(e) => viewMenuItems.find((item) => item.key === e.nativeEvent.id)?.onPress()}
                    label={viewMode === "list" ? "View, List" : "View, Calendar"}
                    testID="journal-view"
                  >
                    <IconButton name={viewIcon} size={22} onPress={openViewMenu} />
                  </MenuButton>
                ) : (
                  <View ref={viewButtonRef} collapsable={false}>
                    <IconButton
                      name={viewIcon}
                      size={22}
                      onPress={openViewMenu}
                      accessibilityLabel={viewMode === "list" ? "View, List" : "View, Calendar"}
                      testID="journal-view"
                    />
                  </View>
                )}
              </TabAction>
            ) : null}
            {/* You: profile, settings, friends (the /you screen). */}
            <TabAction>
              <TouchableOpacity
                style={styles.avatarButton}
                onPress={() => {
                  posthog?.capture("you_opened");
                  router.push("/you" as any);
                }}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel="You"
                testID="journal-avatar"
              >
                <Avatar path={profile?.avatarUrl} name={profile?.displayName ?? user?.email} size={32} />
              </TouchableOpacity>
            </TabAction>
          </>
          )
        }
        panes={[
          { key: "yours", label: "Yours", testID: "journal-pane-yours" },
          { key: "shared", label: "Shared", dot: unviewedCount > 0, testID: "journal-pane-shared" },
        ]}
        showSwitch={showShared}
        // Selecting is Yours' alone: a stray swipe mustn't carry it off.
        swipeEnabled={!selecting}
        onPaneChange={handlePaneChange}
      >
        <GestureDetector gesture={pinchGesture}>
          <View style={styles.viewsContainer}>
            <Animated.View style={[StyleSheet.absoluteFill, listAnimStyle]} pointerEvents={viewMode === "list" ? "auto" : "none"}>
              {loading && moments.length === 0 ? (
                <TabScreenInset>
                  <View style={styles.skeletonList}>
                    {[0, 1, 2, 3].map((i) => (
                      <SkeletonTimelineCard key={i} />
                    ))}
                  </View>
                </TabScreenInset>
              ) : error ? (
                <TabScreenInset>
                  <ErrorState
                    message={error}
                    onRetry={() => fetchMoments(true)}
                  />
                </TabScreenInset>
              ) : moments.length === 0 && !loading ? (
                // Scrollable so pull-to-refresh works here too: an empty list
                // that turned out to be wrong had no way to recover.
                <TabScrollView
                  active={viewMode === "list"}
                  contentContainerStyle={styles.emptyScroll}
                  showsVerticalScrollIndicator={false}
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={handleRefresh}
                      tintColor={theme.colors.textSecondary}
                    />
                  }
                >
                  <View style={styles.emptyHeader}>{listHeader}</View>
                  {/* Not empty while a moment waits to save (above). */}
                  {outbox.items.length === 0 ? (
                    <EmptyState
                      icon="musical-notes-outline"
                      title="No moments yet"
                      subtitle={"A moment is a song paired with a memory —\nwhat you felt, who you were with, and why it mattered."}
                      action={{ label: "Capture a song", onPress: () => router.push("/create"), testID: "journal-empty-capture" }}
                    />
                  ) : null}
                </TabScrollView>
              ) : (
                <TabSectionList
                  ref={sectionListRef}
                  active={viewMode === "list"}
                  offset={listOffset}
                  sections={sections}
                  extraData={selected}
                  keyExtractor={(item) => item.id}
                  renderItem={renderMoment}
                  onViewableItemsChanged={onViewableMonths}
                  viewabilityConfig={MONTH_VIEWABILITY}
                  onScrollToIndexFailed={handleScrollToIndexFailed}
                  renderSectionHeader={({ section: { title } }) => {
                    // The month as a chapter, in serif;
                    // the year only when it isn't this one.
                    const [month, year] = title.split(" ");
                    const thisYear = year === String(new Date().getFullYear());
                    return (
                      <Text style={styles.monthHeader}>
                        {month}
                        {thisYear ? null : <Text style={styles.monthYear}>{"  "}{year}</Text>}
                      </Text>
                    );
                  }}
                  ListHeaderComponent={listHeader}
                  onEndReached={handleLoadMore}
                  removeClippedSubviews
                  windowSize={10}
                  maxToRenderPerBatch={5}
                  initialNumToRender={10}
                  onEndReachedThreshold={0.3}
                  ListFooterComponent={
                    loadingMore ? (
                      <ActivityIndicator
                        style={styles.footerSpinner}
                        color={theme.colors.textSecondary}
                      />
                    ) : undefined
                  }
                  contentContainerStyle={styles.listContent}
                  showsVerticalScrollIndicator={false}
                  stickySectionHeadersEnabled={false}
                  keyboardDismissMode="on-drag"
                  refreshControl={
                    <RefreshControl
                      refreshing={refreshing}
                      onRefresh={handleRefresh}
                      tintColor={theme.colors.textSecondary}
                    />
                  }
                />
              )}
            </Animated.View>

            <Animated.View style={[StyleSheet.absoluteFill, calendarAnimStyle]} pointerEvents={viewMode === "calendar" ? "auto" : "none"}>
              <CalendarView
                moments={calendarMoments}
                onDayPress={handleDayPress}
                theme={theme}
                loading={calendarLoading}
                active={viewMode === "calendar"}
                onDayLongPress={handleDayLongPress}
                onYearPress={handleYearPress}
                onVisibleMonth={setCalendarMonth}
              />
            </Animated.View>
          </View>
        </GestureDetector>
        {/* Mounted behind Yours; counts as seen only while it's showing. */}
        <SharedWithYouList
          active={pane === "shared" && isFocused}
          contentContainerStyle={styles.sharedListContent}
        />
      </TabScreen>
      <MonthPickerSheet
        visible={monthPickerOpen}
        months={pickerMonths}
        current={visibleMonthKey}
        onPick={jumpToMonth}
        onClose={() => setMonthPickerOpen(false)}
      />
      <DayPeekSheet moments={peekDay} onClose={() => setPeekDay(null)} onClosed={afterPeek} onOpen={openFromPeek} />

      {/* The view menu's fallback; stays closed when the native MenuButton is there. */}
      <MomentActionMenu anchor={viewMenuAnchor} items={viewMenuItems} onClose={() => setViewMenuAnchor(null)} />

      {/* Select mode's actions, just above the tab bar. Left-aligned so the
          floating capture button keeps its corner. */}
      {selecting ? (
        <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(150)} style={styles.selectBar}>
          <Button
            label="Add to album"
            icon="albums-outline"
            variant="text"
            size="pill"
            disabled={selected.size === 0 || bulkDeleting}
            onPress={() => setBulkAlbumVisible(true)}
            testID="select-bar-album"
          />
          <Button
            label="Delete"
            icon="trash-outline"
            variant="text"
            size="pill"
            tone="destructive"
            disabled={selected.size === 0}
            loading={bulkDeleting}
            onPress={() => void handleBulkDelete()}
            testID="select-bar-delete"
          />
        </Animated.View>
      ) : null}

      <View style={styles.noticeWrap} pointerEvents="none">
        {notice ? (
          <Animated.View entering={FadeIn.duration(150)} exiting={FadeOut.duration(200)} style={styles.notice}>
            <Icon name="checkmark" size={16} color={theme.colors.text} />
            <Text style={styles.noticeText} numberOfLines={2}>{notice}</Text>
          </Animated.View>
        ) : null}
      </View>

      {userId && shareMoment ? (
        <MomentShareHost
          moment={shareMoment}
          visible={shareVisible}
          onClose={() => setShareVisible(false)}
          onAddToAlbum={shareToAlbum}
        />
      ) : null}
      {userId ? (
        <>
          <MomentAlbumSheet
            momentId={albumMomentId}
            visible={albumVisible}
            onClose={() => setAlbumVisible(false)}
            userId={userId}
          />
          <SelectionAlbumSheet
            visible={bulkAlbumVisible}
            momentIds={selectedIds}
            userId={userId}
            onClose={() => setBulkAlbumVisible(false)}
            onAdded={handleBulkAdded}
          />
        </>
      ) : null}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    // The 32pt avatar in a 44pt target, like the IconButton beside it.
    avatarButton: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    // Clears the floating capture button, like the Yours list.
    sharedListContent: {
      paddingBottom: 110,
    },
    viewsContainer: {
      flex: 1,
    },
    skeletonList: {
      paddingHorizontal: theme.spacing.xl,
    },
    sectionHeader: {
      paddingTop: theme.spacing["2xl"],
      paddingBottom: theme.spacing.xs,
    },
    monthHeader: {
      fontFamily: theme.fonts.display,
      fontSize: 28,
      lineHeight: 34,
      color: theme.colors.text,
      paddingTop: theme.spacing["2xl"],
      paddingBottom: theme.spacing.xs,
      backgroundColor: theme.colors.background,
    },
    monthYear: {
      fontFamily: theme.fonts.body,
      fontSize: theme.fontSize.lg,
      color: theme.colors.textTertiary,
    },
    emptyScroll: {
      flexGrow: 1,
      paddingBottom: 110,
    },
    emptyHeader: {
      paddingHorizontal: theme.spacing.xl,
    },
    footerSpinner: {
      paddingVertical: theme.spacing.xl,
    },
    // Over the bottom of the list, which already clears 110pt for the
    // capture button; the right side stays free for that button.
    selectBar: {
      position: "absolute",
      left: 0,
      right: 0,
      bottom: 0,
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.lg,
      paddingLeft: theme.spacing.lg,
      paddingRight: 100,
      paddingVertical: theme.spacing.sm,
      backgroundColor: theme.colors.background,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
    },
    // A brief notice where the select bar was: a raised surface with a
    // hairline edge, no shadow, clear of the capture button.
    noticeWrap: {
      position: "absolute",
      left: theme.spacing.xl,
      right: 100,
      bottom: theme.spacing.lg,
      alignItems: "flex-start",
    },
    notice: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.sm,
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: theme.spacing.md,
      borderRadius: theme.radii.md,
      backgroundColor: theme.colors.elevated,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: theme.colors.border,
    },
    noticeText: {
      ...theme.typography.callout,
      color: theme.colors.text,
      flexShrink: 1,
    },
    listContent: {
      paddingHorizontal: theme.spacing.xl,
      // Clears the floating capture button so the last entry is never under it.
      paddingBottom: 110,
    },
  });
}

