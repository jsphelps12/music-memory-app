import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  AppState,
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  ActivityIndicator,
  RefreshControl,
  Pressable,
} from "react-native";
import type { TextInputInstance } from "react-native";
import { useRouter } from "expo-router";
import { useFocusEffect } from "expo-router";
import { AppImage } from "@/components/AppImage";
import { Icon, type IconName } from "@/components/Icon";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/lib/supabase";
import { mapRowToMoment } from "@/lib/moments";
import { MOMENT_CARD_COLUMNS } from "@/lib/momentColumns";
import { fetchBrowseMetadata, BrowseMeta } from "@/lib/browse";
import { pickRewindMonth } from "@/lib/rewindMonth";
import { rediscoverComingUp } from "@/lib/comingUp";
import { MOODS } from "@/constants/Moods";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { MomentCard } from "@/components/MomentCard";
import { MomentSearch } from "@/components/MomentSearch";
import { topPeople } from "@/lib/archiveSearch";
import { BottomSheet } from "@/components/BottomSheet";
import { ListRow } from "@/components/ListRow";
import { PersonPicker, pickerHasSearch } from "@/components/PersonPicker";
import { useFriends } from "@/hooks/useFriends";
import { usePullToRefresh } from "@/hooks/usePullToRefresh";
import { usePeopleLinks } from "@/hooks/usePeopleLinks";
import { groupPeopleByPerson } from "@/lib/people";
import { YearReviewEntry } from "@/components/YearReviewEntry";
import { eligibleReviewYears, featuredReviewYear } from "@/lib/yearInReview";
import { ArtworkPlaceholder } from "@/components/ArtworkPlaceholder";
import { setCachedMoment } from "@/lib/momentCache";
import { ErrorBanner } from "@/components/ErrorBanner";
import { ErrorState } from "@/components/ErrorState";
import { TabScreen, TabScreenInset, TabScrollView } from "@/components/TabScreen";
import { ComingUpRows } from "@/components/ComingUpRows";
import { EmptyState } from "@/components/EmptyState";
import { TextField } from "@/components/TextField";
import { Button } from "@/components/Button";
import { Chip } from "@/components/Chip";
import { IconButton } from "@/components/IconButton";
import { SectionLabel } from "@/components/SectionLabel";
import { PastPairingRow } from "@/components/PastPairingRow";
import { currentWeek } from "@/lib/lastWeek";
import { captureParams, songForCreate } from "@/lib/lastWeekData";
import { addedOnLabel, pairingReason, photosLine, yearsAgo as yearsSince } from "@/lib/pastPairings";
import { photoWindow } from "@/lib/libraryMoments";
import { loadFromBefore, loadPhoneOnThisDay, pairingFacts, type PastPairing, type PastPairings } from "@/lib/pastPairingsData";
import { prewarmQuestions, questionFor } from "@/lib/nudgeQuestionStore";
import { friendlyError } from "@/lib/errors";
import { pad, dateToStr } from "@/lib/dateUtils";
import { artworkUrlAtSize } from "@/lib/itunes";
import { moodLabel } from "@/lib/moodLabels";
import { Moment } from "@/types";
import {
  BROWSE_META_STALE,
  REFLECTIONS_STALE,
  REFLECTIONS_RANDOM_STALE,
} from "@/lib/queryConfig";
import { monthDay, monthYear, parseDay } from "@/lib/formatDate";

// Reflections reorg (2026-08): the archive (old Browse tab) merged INTO this
// screen. Order is deliberate — resurfacing first, browsing second:
// search · On This Day · Weekly Rewind · Browse by · Surprise Me · From before.
// Phase 1 (2026-10): the boxed mood tiles, gradient avatars and year pills
// became four "Browse by" rows, each opening a quick-pick sheet; On This Day
// leads with its oldest memory as a hero. The rotating person/mood/artist spotlights are gone: the strips
// give the same doors deterministically, and "When you felt X" is absorbed by
// the Moods grid. Drill-down routes under app/browse/ are unchanged.

// Focus-refetch cooldown for this screen, kept in step with the query itself.
const STALE_TIME = REFLECTIONS_STALE;
// The phone's library and photos change slowly; saving a moment invalidates
// these anyway (lib/cacheInvalidation.ts).
const DEVICE_LIBRARY_STALE = 30 * 60 * 1000;

async function fetchOnThisDay(
  userId: string,
  month: string,
  day: string,
  thisYear: number
): Promise<Moment[]> {
  const matchingDates: string[] = [];
  for (let y = thisYear - 1; y >= Math.max(thisYear - 30, 2000); y--) {
    matchingDates.push(`${y}-${month}-${day}`);
  }
  const { data, error } = await supabase
    .from("moments")
    .select(MOMENT_CARD_COLUMNS)
    .eq("user_id", userId)
    .in("moment_date", matchingDates)
    .order("moment_date", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map(mapRowToMoment);
}

async function fetchRandomMoment(): Promise<Moment | null> {
  const { data, error } = await supabase.rpc("get_random_moment");
  if (error || !data || data.length === 0) return null;
  return mapRowToMoment(data[0]);
}

async function fetchRewindMoments(userId: string, monthKey: string): Promise<Moment[]> {
  const [y, m] = monthKey.split("-").map(Number);
  const start = `${monthKey}-01`;
  const end = m === 12 ? `${y + 1}-01-01` : `${y}-${pad(m + 1)}-01`;
  const { data, error } = await supabase
    .from("moments")
    .select(MOMENT_CARD_COLUMNS)
    .eq("user_id", userId)
    .gte("moment_date", start)
    .lt("moment_date", end)
    .order("moment_date", { ascending: true })
    .limit(3);
  if (error) throw error;
  return (data ?? []).map(mapRowToMoment);
}

/**
 * ISO-week seed (year*100 + week): the Weekly Rewind picks the same month for
 * seven days straight, then moves on — a slow rotation you can come back to,
 * unlike the old day-seeded spotlights that changed under you every morning.
 */
function isoWeekSeed(d: Date): number {
  const date = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = date.getUTCDay() || 7;
  date.setUTCDate(date.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(date.getUTCFullYear(), 0, 1));
  const week = Math.ceil(((date.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return date.getUTCFullYear() * 100 + week;
}

// ── derived strip data (from the shared browseMeta cache) ──────────────

function deriveMoodCounts(meta: BrowseMeta[], allMoods: { value: string; label: string }[]) {
  const counts: Record<string, number> = {};
  for (const m of meta) {
    for (const mood of m.moods) counts[mood] = (counts[mood] ?? 0) + 1;
  }
  return Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .flatMap(([mood, count]) => {
      // A deleted custom mood has only its generated id left: leave it out.
      const label = moodLabel(mood, allMoods);
      if (!label) return [];
      return [{ mood, count, label }];
    });
}

/** The artists you've written about most, for the empty search's suggestions. */
function deriveTopArtists(meta: BrowseMeta[], max = 8) {
  const counts = new Map<string, number>();
  for (const m of meta) {
    if (m.songArtist) counts.set(m.songArtist, (counts.get(m.songArtist) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, max)
    .map(([artist]) => artist);
}

// Artwork is stored at 600px; rows ask for what they draw (at 3x).
const HERO_ARTWORK_PX = 396;
const ROW_ARTWORK_PX = 144;
const SHEET_ARTWORK_PX = 120;


function deriveYearCounts(meta: BrowseMeta[]) {
  const counts: Record<number, number> = {};
  for (const m of meta) {
    if (m.momentDate) {
      const y = parseDay(m.momentDate).getFullYear();
      counts[y] = (counts[y] ?? 0) + 1;
    }
  }
  return Object.entries(counts)
    .sort((a, b) => Number(b[0]) - Number(a[0]))
    .map(([year, count]) => ({ year: Number(year), count }));
}

function deriveAlbumCounts(meta: BrowseMeta[]) {
  const seen = new Map<string, { albumName: string; artist: string; artworkUrl: string; count: number }>();
  for (const m of meta) {
    if (!m.songAlbumName) continue;
    const key = `${m.songAlbumName}|||${m.songArtist}`;
    const existing = seen.get(key);
    if (existing) {
      existing.count += 1;
    } else {
      seen.set(key, { albumName: m.songAlbumName, artist: m.songArtist, artworkUrl: m.songArtworkUrl, count: 1 });
    }
  }
  return Array.from(seen.values()).sort((a, b) => b.count - a.count);
}

// ── sub-components ─────────────────────────────────────────────────────

type BrowseKind = "mood" | "people" | "year" | "album";

function yearsAgoLabel(n: number) {
  return n === 1 ? "1 year ago" : `${n} years ago`;
}

function excerpt(text: string) {
  return text.replace(/\s+/g, " ").trim();
}

/** On this day opens the memory card, with the song already playing. */
function openMemory(router: ReturnType<typeof useRouter>, moment: Moment) {
  setCachedMoment(moment);
  router.push({ pathname: "/memory/[id]", params: { id: moment.id, source: "rediscover" } });
}

function OnThisDayHero({ moment, yearsAgo, onPress }: { moment: Moment; yearsAgo: number; onPress: () => void }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <TouchableOpacity style={styles.heroRow} activeOpacity={0.8} onPress={onPress} accessibilityRole="button">
      {moment.songArtworkUrl ? (
        <AppImage source={{ uri: artworkUrlAtSize(moment.songArtworkUrl, HERO_ARTWORK_PX) }} style={styles.heroArtwork} />
      ) : (
        <ArtworkPlaceholder style={styles.heroArtwork} />
      )}
      <View style={styles.heroText}>
        <Text style={styles.heroAgo}>{yearsAgoLabel(yearsAgo)}</Text>
        <Text style={styles.heroSong} numberOfLines={1}>
          {moment.songTitle} · {moment.songArtist}
        </Text>
        {moment.reflectionText ? (
          <Text style={styles.heroExcerpt} numberOfLines={4}>{excerpt(moment.reflectionText)}</Text>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

function OnThisDayRow({ moment, yearsAgo, onPress }: { moment: Moment; yearsAgo: number; onPress: () => void }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <TouchableOpacity style={styles.otdRow} activeOpacity={0.7} onPress={onPress} accessibilityRole="button">
      {moment.songArtworkUrl ? (
        <AppImage source={{ uri: artworkUrlAtSize(moment.songArtworkUrl, ROW_ARTWORK_PX) }} style={styles.otdArtwork} />
      ) : (
        <ArtworkPlaceholder style={styles.otdArtwork} />
      )}
      <View style={styles.otdText}>
        <Text style={styles.otdTitle} numberOfLines={1}>
          {yearsAgoLabel(yearsAgo)} · {moment.songTitle}
        </Text>
        {moment.reflectionText ? (
          <Text style={styles.otdExcerpt} numberOfLines={1}>{excerpt(moment.reflectionText)}</Text>
        ) : (
          <Text style={styles.otdExcerpt} numberOfLines={1}>{moment.songArtist}</Text>
        )}
      </View>
    </TouchableOpacity>
  );
}

function SheetRow({ label, sublabel, count, artworkUrl, onPress }: {
  label: string; sublabel?: string; count: number; artworkUrl?: string; onPress: () => void;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const leading =
    artworkUrl === undefined ? undefined : artworkUrl ? (
      <AppImage source={{ uri: artworkUrlAtSize(artworkUrl, SHEET_ARTWORK_PX) }} style={styles.sheetArtwork} />
    ) : (
      <ArtworkPlaceholder style={styles.sheetArtwork} />
    );
  return <ListRow label={label} subtitle={sublabel} detail={String(count)} leading={leading} onPress={onPress} />;
}

// ── screen ─────────────────────────────────────────────────────────────

export default function ReflectionsScreen() {
  const router = useRouter();
  const { user, profile } = useAuth();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);

  const [searchActive, setSearchActive] = useState(false);
  const [searchText, setSearchText] = useState("");
  const [browseSheet, setBrowseSheet] = useState<BrowseKind | null>(null);
  const searchInputRef = useRef<TextInputInstance>(null);

  const allMoods = useMemo(
    () => [...MOODS, ...(profile?.customMoods ?? [])],
    [profile?.customMoods]
  );

  // Today's local date. The tab stays mounted while the app sits in the
  // background, so it's re-read on focus and on return to the foreground;
  // computing it once on mount froze On This Day to the day the tab mounted.
  const [todayKey, setTodayKey] = useState(() => dateToStr(new Date()));
  const refreshToday = useCallback(() => {
    const key = dateToStr(new Date());
    setTodayKey((prev) => (prev === key ? prev : key));
  }, []);
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") refreshToday();
    });
    return () => sub.remove();
  }, [refreshToday]);

  const dateParams = useMemo(() => {
    const now = parseDay(todayKey);
    const month = pad(now.getMonth() + 1);
    const day = pad(now.getDate());
    const thisYear = now.getFullYear();
    const todayLabel = monthDay(now);
    const currentMonthKey = `${thisYear}-${month}`;
    const weekSeed = isoWeekSeed(now);
    return { month, day, thisYear, todayLabel, currentMonthKey, weekSeed };
  }, [todayKey]);

  const { month, day, thisYear, todayLabel, currentMonthKey, weekSeed } = dateParams;

  const {
    data: onThisDay = [],
    isLoading,
    isError,
    error,
    refetch,
    dataUpdatedAt,
    errorUpdatedAt,
  } = useQuery({
    // The date is part of the key; invalidating ["reflections", userId]
    // still matches it by prefix.
    queryKey: ["reflections", user?.id, todayKey],
    queryFn: () => fetchOnThisDay(user!.id, month, day, thisYear),
    staleTime: STALE_TIME,
    enabled: !!user,
  });

  // A failed background refetch keeps the previous data — show a banner, not a full-screen error
  const [bannerDismissedAt, setBannerDismissedAt] = useState(0);
  const showBanner = isError && onThisDay.length > 0 && errorUpdatedAt > bannerDismissedAt;

  // Random moment: sticky between tab navigations, only changes on shuffle
  const {
    data: randomMoment,
    refetch: refetchRandom,
    isFetching: shuffling,
  } = useQuery({
    queryKey: ["reflections-random", user?.id],
    queryFn: fetchRandomMoment,
    staleTime: REFLECTIONS_RANDOM_STALE,
    enabled: !!user,
  });

  // Browse metadata — the archive strips and the rewind's month list all
  // derive from this one shared cache.
  const { data: meta = [], refetch: refetchMeta } = useQuery({
    queryKey: ["browseMeta", user?.id],
    queryFn: () => fetchBrowseMetadata(user!.id),
    enabled: !!user,
    staleTime: BROWSE_META_STALE,
  });

  const moodCounts = useMemo(() => deriveMoodCounts(meta, allMoods), [meta, allMoods]);
  // One row per real person: names linked to the same friend are one
  // (lib/people.ts groupPeopleByPerson); everyone else by the name written.
  const { data: peopleLinks } = usePeopleLinks();
  const { data: friends } = useFriends();
  const peopleCounts = useMemo(
    () =>
      groupPeopleByPerson(
        meta,
        peopleLinks?.available ? peopleLinks.links : [],
        friends ? new Set(friends.map((f) => f.otherUserId)) : undefined
      ),
    [meta, peopleLinks, friends]
  );
  const peoplePickerRows = useMemo(
    () =>
      peopleCounts.map((g) => ({
        id: g.key,
        displayName: g.label,
        friendId: g.friendId,
        detail: String(g.momentIds.length),
      })),
    [peopleCounts]
  );
  const yearCounts = useMemo(() => deriveYearCounts(meta), [meta]);

  // Year in review, featured December 1 – January 31 for a year with enough
  // moments (lib/yearInReview.ts). todayKey keeps it in step with the date.
  const featuredReview = useMemo(() => {
    const year = featuredReviewYear(parseDay(todayKey));
    if (year === null || !eligibleReviewYears(meta).includes(year)) return null;
    const inYear = meta.filter((m) => m.momentDate?.startsWith(String(year)));
    const artwork = [...new Set(inYear.map((m) => m.songArtworkUrl).filter(Boolean))];
    return { year, count: inYear.length, artwork };
  }, [meta, todayKey]);
  const albumCounts = useMemo(() => deriveAlbumCounts(meta), [meta]);
  // A journal under a year old: what comes back here and when (lib/comingUp.ts).
  const comingUp = useMemo(() => rediscoverComingUp(meta, parseDay(todayKey)), [meta, todayKey]);
  const topArtists = useMemo(() => deriveTopArtists(meta), [meta]);
  const topPeopleNames = useMemo(() => topPeople(meta), [meta]);

  // Weekly Rewind: the ISO-week seed picks one past month (lib/rewindMonth.ts).
  const rewindMonthKey = useMemo(
    () =>
      pickRewindMonth(
        meta.filter((m) => m.momentDate).map((m) => m.momentDate!.slice(0, 7)),
        currentMonthKey,
        weekSeed
      ),
    [meta, currentMonthKey, weekSeed]
  );

  const rewindLabel = useMemo(
    () =>
      rewindMonthKey
        ? monthYear(parseDay(rewindMonthKey + "-01"))
        : null,
    [rewindMonthKey]
  );

  const { data: rewindMoments = [], refetch: refetchRewind } = useQuery({
    queryKey: ["weeklyRewind", user?.id, rewindMonthKey],
    queryFn: () => fetchRewindMoments(user!.id, rewindMonthKey!),
    enabled: !!user && !!rewindMonthKey,
    staleTime: STALE_TIME,
  });

  // From the phone (1.4): songs added to the library on this date in past
  // years, and this week's From before. Both read only the device (plus the
  // user's moments for "Saved"); empty without library access.
  const { data: phoneOnThisDay, refetch: refetchPhoneOnThisDay } = useQuery({
    queryKey: ["phoneOnThisDay", user?.id, todayKey],
    queryFn: () => loadPhoneOnThisDay(user!.id),
    enabled: !!user,
    staleTime: DEVICE_LIBRARY_STALE,
  });
  const weekKey = useMemo(() => currentWeek(parseDay(todayKey).getTime()).key, [todayKey]);
  const { data: fromBefore, refetch: refetchFromBefore } = useQuery({
    queryKey: ["fromBefore", user?.id, weekKey],
    queryFn: () => loadFromBefore(user!.id),
    enabled: !!user,
    staleTime: DEVICE_LIBRARY_STALE,
  });
  const phoneDays = phoneOnThisDay?.pairings ?? [];
  const beforePicks = fromBefore?.pairings ?? [];

  // Ask the on-device model for each pairing's question ahead of a tap
  // (no-op without Apple Intelligence; templates cover it).
  useEffect(() => {
    void prewarmQuestions([
      ...(phoneOnThisDay?.pairings ?? []).map((p) => ({ key: `on_this_day_phone:${p.song.key}`, facts: pairingFacts(p) })),
      ...(fromBefore?.pairings ?? []).map((p) => ({ key: `from_before:${p.song.key}`, facts: pairingFacts(p) })),
    ]);
  }, [phoneOnThisDay, fromBefore]);

  // A pairing always starts a new moment: a week can hold more than one.
  const openPairing = useCallback(
    (pairing: PastPairing, data: PastPairings, source: string, span: "day" | "week") => {
      const song = songForCreate(pairing.song, data.catalog);
      const range = span === "week" ? photoWindow(pairing.song.at) : undefined;
      const question = questionFor(`${source}:${pairing.song.key}`, pairingFacts(pairing));
      router.push({
        pathname: "/create",
        params: captureParams(song, pairing.song.at, pairing.song.day, source, range, question),
      });
    },
    [router]
  );

  useFocusEffect(
    useCallback(() => {
      refreshToday();
      if (!dataUpdatedAt || Date.now() - dataUpdatedAt > STALE_TIME) {
        refetch();
      }
    }, [refetch, dataUpdatedAt, refreshToday])
  );

  // A pull refreshes the whole screen, not just On This Day: the archive
  // strips, the rewind and the hero kept their old snapshot otherwise.
  const handleRefresh = useCallback(
    () =>
      Promise.all([
        refetch(),
        refetchMeta(),
        refetchRandom(),
        // refetch() ignores `enabled`; with no month there is nothing to fetch.
        rewindMonthKey ? refetchRewind() : null,
        refetchPhoneOnThisDay(),
        refetchFromBefore(),
      ]),
    [refetch, refetchMeta, refetchRandom, refetchRewind, rewindMonthKey, refetchPhoneOnThisDay, refetchFromBefore]
  );
  // Only a pull shows the spinner: background refetches land while this tab
  // isn't showing, where a RefreshControl leaves a stuck gap above the list.
  const pull = usePullToRefresh(handleRefresh);

  const handleShuffle = useCallback(() => {
    refetchRandom();
  }, [refetchRandom]);

  const handleSearchClose = useCallback(() => {
    setSearchActive(false);
    setSearchText("");
    searchInputRef.current?.blur();
  }, []);

  // On This Day, oldest first: the furthest-back memory is the hero.
  const onThisDaySorted = useMemo(
    () =>
      onThisDay
        .map((moment) => ({
          moment,
          yearsAgo: thisYear - parseDay(moment.momentDate!).getFullYear(),
        }))
        .sort((a, b) => b.yearsAgo - a.yearsAgo),
    [onThisDay, thisYear]
  );

  const browseRows = useMemo(() => {
    const rows: { kind: BrowseKind; label: string; detail: string }[] = [];
    if (moodCounts.length) rows.push({ kind: "mood", label: "Mood", detail: String(moodCounts.length) });
    if (peopleCounts.length) rows.push({ kind: "people", label: "People", detail: String(peopleCounts.length) });
    if (yearCounts.length) {
      const newest = yearCounts[0].year;
      const oldest = yearCounts[yearCounts.length - 1].year;
      rows.push({ kind: "year", label: "Year", detail: newest === oldest ? String(newest) : `${oldest}–${newest}` });
    }
    if (albumCounts.length) rows.push({ kind: "album", label: "Album", detail: String(albumCounts.length) });
    return rows;
  }, [moodCounts, peopleCounts, yearCounts, albumCounts]);

  const browseTo = (href: Parameters<typeof router.push>[0]) => {
    setBrowseSheet(null);
    router.push(href);
  };

  if (isLoading) {
    // The header first, so the title doesn't pop in when the data lands.
    return (
      <View style={styles.container}>
        <TabScreen title="Rediscover">
          <TabScreenInset>
            <View style={styles.centered}>
              <ActivityIndicator color={theme.colors.textSecondary} />
            </View>
          </TabScreenInset>
        </TabScreen>
      </View>
    );
  }

  if (isError && onThisDay.length === 0 && meta.length === 0) {
    return (
      <View style={styles.container}>
        <TabScreen title="Rediscover">
          <TabScreenInset>
            <ErrorState message={friendlyError(error)} onRetry={() => refetch()} />
          </TabScreenInset>
        </TabScreen>
      </View>
    );
  }

  // Empty state: user has no moments at all
  if (randomMoment === null && onThisDay.length === 0 && meta.length === 0 && phoneDays.length === 0 && beforePicks.length === 0) {
    return (
      <View style={styles.container}>
        <TabScreen title="Rediscover">
          <TabScreenInset>
            <EmptyState
              icon="time-outline"
              title="Your memories resurface here"
              subtitle="On this day, a weekly rewind, your moods and years: the songs that marked your life, brought back to you."
              action={{ label: "Capture a song", onPress: () => router.push("/create") }}
            />
          </TabScreenInset>
        </TabScreen>
      </View>
    );
  }

  const showSuggestions = searchActive && !searchText.trim();

  return (
    <View style={styles.container}>
      {/* Search, the archive's front door: under the title, scrolling away
          with it like iOS's search bar; while searching it stays put. */}
      <TabScreen
        title="Rediscover"
        accessory={
          <TextField
            ref={searchInputRef}
            icon="search"
            placeholder="Search songs, people, places, words"
            shape="search"
            value={searchText}
            onChangeText={(t) => { setSearchText(t); if (!searchActive) setSearchActive(true); }}
            onFocus={() => setSearchActive(true)}
            autoCorrect={false}
            autoCapitalize="none"
            returnKeyType="search"
            containerStyle={styles.searchField}
            trailing={
              searchActive ? (
                <Button label="Cancel" variant="text" size="pill" onPress={handleSearchClose} />
              ) : null
            }
          />
        }
      >
        {showSuggestions ? (
          // Nothing typed yet: offer the artists and people you write about
          // most instead of repeating the placeholder. One tap searches.
          topArtists.length > 0 || topPeopleNames.length > 0 ? (
            <TabScreenInset>
              <ScrollView
                style={styles.scroll}
                contentContainerStyle={styles.suggestions}
                keyboardShouldPersistTaps="handled"
                keyboardDismissMode="on-drag"
              >
                {topArtists.length > 0 ? (
                  <View style={styles.suggestionGroup}>
                    <SectionLabel>Your artists</SectionLabel>
                    <View style={styles.suggestionChips}>
                      {topArtists.map((artist) => (
                        <Chip key={artist} label={artist} onPress={() => setSearchText(artist)} />
                      ))}
                    </View>
                  </View>
                ) : null}
                {topPeopleNames.length > 0 ? (
                  <View style={styles.suggestionGroup}>
                    <SectionLabel>People</SectionLabel>
                    <View style={styles.suggestionChips}>
                      {topPeopleNames.map((name) => (
                        <Chip key={name} label={name} onPress={() => setSearchText(name)} />
                      ))}
                    </View>
                  </View>
                ) : null}
              </ScrollView>
            </TabScreenInset>
          ) : (
            <TabScreenInset>
              <View style={styles.scroll} />
            </TabScreenInset>
          )
        ) : searchActive ? (
          <TabScreenInset>
            <MomentSearch query={searchText} userId={user?.id ?? ""} meta={meta} allMoods={allMoods} />
          </TabScreenInset>
        ) : (
          <TabScrollView
            style={styles.scroll}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            refreshControl={
              <RefreshControl
                refreshing={pull.refreshing}
                onRefresh={pull.onRefresh}
                tintColor={theme.colors.textSecondary}
              />
            }
          >
            {showBanner ? (
              <ErrorBanner
                message={friendlyError(error)}
                onRetry={() => refetch()}
                onDismiss={() => setBannerDismissedAt(errorUpdatedAt)}
              />
            ) : null}

            {featuredReview ? (
              <YearReviewEntry
                year={featuredReview.year}
                count={featuredReview.count}
                artwork={featuredReview.artwork}
                onPress={() => router.push(`/year/${featuredReview.year}`)}
              />
            ) : null}

            {/* ── On This Day: saved moments, then songs added this day (phone) ── */}
            {(onThisDaySorted.length > 0 || phoneDays.length > 0) && (
              <View>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>On this day</Text>
                  <Text style={styles.sectionDetail}>{todayLabel}</Text>
                </View>
                {onThisDaySorted.length > 0 ? (
                  <OnThisDayHero
                    moment={onThisDaySorted[0].moment}
                    yearsAgo={onThisDaySorted[0].yearsAgo}
                    onPress={() => openMemory(router, onThisDaySorted[0].moment)}
                  />
                ) : null}
                {onThisDaySorted.slice(1).map(({ moment, yearsAgo }) => (
                  <OnThisDayRow
                    key={moment.id}
                    moment={moment}
                    yearsAgo={yearsAgo}
                    onPress={() => openMemory(router, moment)}
                  />
                ))}
                {phoneOnThisDay
                  ? phoneDays.map((p, i) => (
                      <PastPairingRow
                        key={p.song.key}
                        song={p.song}
                        when={yearsSince(p.song.at, Date.now())}
                        line={["You added it", photosLine(p.photoCount, "day")].filter(Boolean).join(" · ")}
                        artworkUrl={songForCreate(p.song, phoneOnThisDay.catalog).artworkUrl}
                        photoUris={p.photoUris}
                        saved={!!phoneOnThisDay.saved[p.song.key]}
                        first={onThisDaySorted.length === 0 && i === 0}
                        onPress={() => openPairing(p, phoneOnThisDay, "on_this_day_phone", "day")}
                        onOpenSaved={() => router.push(`/moment/${phoneOnThisDay.saved[p.song.key]}`)}
                      />
                    ))
                  : null}
              </View>
            )}

            {/* ── Weekly Rewind ── */}
            {rewindLabel && rewindMoments.length > 0 && (
              <View style={styles.sectionSpaced}>
                <View style={styles.sectionHeader}>
                  <Text style={styles.sectionTitle}>From {rewindLabel}</Text>
                </View>
                {/* One moment: a single wide card, not a shelf of one. */}
                {rewindMoments.length === 1 ? (
                  <Pressable
                    style={({ pressed }) => [styles.rewindSingle, pressed && { opacity: 0.85 }]}
                    onPress={() => router.push({ pathname: "/moment/[id]", params: { id: rewindMoments[0].id } })}
                    accessibilityRole="button"
                    accessibilityLabel={`${rewindMoments[0].songTitle} by ${rewindMoments[0].songArtist}`}
                  >
                    {rewindMoments[0].songArtworkUrl ? (
                      <AppImage
                        source={{ uri: artworkUrlAtSize(rewindMoments[0].songArtworkUrl, 400) }}
                        style={styles.rewindSingleArt}
                        contentFit="cover"
                      />
                    ) : (
                      <View style={[styles.rewindSingleArt, styles.shelfArtEmpty]} />
                    )}
                    <View style={styles.rewindSingleText}>
                      <Text style={[styles.shelfTitle, styles.rewindSingleTitle]} numberOfLines={2}>{rewindMoments[0].songTitle}</Text>
                      <Text style={styles.shelfArtist} numberOfLines={1}>{rewindMoments[0].songArtist}</Text>
                      {rewindMoments[0].reflectionText ? (
                        <Text style={styles.shelfReflection} numberOfLines={4}>
                          {rewindMoments[0].reflectionText.replace(/\s+/g, " ").trim()}
                        </Text>
                      ) : null}
                    </View>
                  </Pressable>
                ) : (
                /* A shelf of covers to flip through. */
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.shelf}
                  style={styles.shelfScroll}
                  decelerationRate="fast"
                  snapToInterval={SHELF_CARD + 14}
                >
                  {rewindMoments.map((m) => (
                    <Pressable
                      key={m.id}
                      style={({ pressed }) => [styles.shelfCard, pressed && { opacity: 0.85 }]}
                      onPress={() => router.push({ pathname: "/moment/[id]", params: { id: m.id } })}
                      accessibilityRole="button"
                      accessibilityLabel={`${m.songTitle} by ${m.songArtist}`}
                    >
                      {m.songArtworkUrl ? (
                        <AppImage source={{ uri: artworkUrlAtSize(m.songArtworkUrl, 600) }} style={styles.shelfArt} contentFit="cover" />
                      ) : (
                        <View style={[styles.shelfArt, styles.shelfArtEmpty]} />
                      )}
                      <Text style={styles.shelfTitle} numberOfLines={1}>{m.songTitle}</Text>
                      <Text style={styles.shelfArtist} numberOfLines={1}>{m.songArtist}</Text>
                      {m.reflectionText ? (
                        <Text style={styles.shelfReflection} numberOfLines={2}>{m.reflectionText.replace(/\s+/g, " ").trim()}</Text>
                      ) : null}
                    </Pressable>
                  ))}
                </ScrollView>
                )}
              </View>
            )}

            {/* ── Browse by ── */}
            {browseRows.length > 0 && (
              <View style={styles.sectionSpaced}>
                <Text style={styles.sectionTitle}>Browse by</Text>
                {/* Tiles, not settings rows. */}
                <View style={styles.browseTiles}>
                  {browseRows.map((row) => (
                    <Pressable
                      key={row.kind}
                      style={({ pressed }) => [styles.browseTile, pressed && { opacity: 0.7 }]}
                      onPress={() => setBrowseSheet(row.kind)}
                      accessibilityRole="button"
                      accessibilityLabel={`Browse by ${row.label.toLowerCase()}${row.detail ? `, ${row.detail}` : ""}`}
                    >
                      <Icon name={BROWSE_ICONS[row.kind]} size={22} color={theme.colors.text} />
                      <View>
                        <Text style={styles.browseLabel}>{row.label}</Text>
                        <Text style={styles.browseDetail}>{row.detail}</Text>
                      </View>
                    </Pressable>
                  ))}
                </View>
              </View>
            )}

            {/* ── Surprise Me ── */}
            {randomMoment && (
              <View style={styles.sectionSpaced}>
                <View style={[styles.sectionHeader, styles.sectionHeaderCentered]}>
                  <Text style={styles.sectionTitle}>Surprise me</Text>
                  {shuffling ? (
                    <View style={styles.shuffleSlot}>
                      <ActivityIndicator size="small" color={theme.colors.textSecondary} />
                    </View>
                  ) : (
                    <IconButton name="shuffle" onPress={handleShuffle} accessibilityLabel="Shuffle" style={styles.shuffleSlot} />
                  )}
                </View>
                <MomentCard item={randomMoment} allMoods={allMoods} />
              </View>
            )}

            {/* ── Coming up: a small journal's next things, so it isn't just waiting ── */}
            {comingUp.length > 0 && (
              <View style={styles.sectionSpaced}>
                <Text style={styles.sectionTitle}>Coming up</Text>
                <View style={styles.browseList}>
                  <ComingUpRows rows={comingUp} onOpenMoment={(id) => router.push(`/moment/${id}`)} />
                </View>
              </View>
            )}

            {/* ── From before: this week's old pairings (phone), last: it's
                material for new moments, not the journal itself ── */}
            {fromBefore && beforePicks.length > 0 && (
              <View style={styles.sectionSpaced}>
                <View style={styles.sectionHeaderStacked}>
                  <View style={styles.sectionHeaderRow}>
                    <Text style={styles.sectionTitle}>From before</Text>
                    <Button label="More" variant="text" size="pill" onPress={() => router.push("/from-before")} />
                  </View>
                  <Text style={styles.sectionNote}>From your library and photos. Not in your journal yet.</Text>
                </View>
                {beforePicks.map((p, i) => (
                  <PastPairingRow
                    key={p.song.key}
                    song={p.song}
                    when={addedOnLabel(p.song.at)}
                    line={pairingReason(p)}
                    artworkUrl={songForCreate(p.song, fromBefore.catalog).artworkUrl}
                    photoUris={p.photoUris}
                    saved={!!fromBefore.saved[p.song.key]}
                    first={i === 0}
                    onPress={() => openPairing(p, fromBefore, "from_before", "week")}
                    onOpenSaved={() => router.push(`/moment/${fromBefore.saved[p.song.key]}`)}
                  />
                ))}
              </View>
            )}
          </TabScrollView>
        )}
        </TabScreen>

      <BottomSheet visible={browseSheet === "mood"} onClose={() => setBrowseSheet(null)} title="Mood">
        <ScrollView contentContainerStyle={styles.sheetList}>
          {moodCounts.map(({ mood, label, count }) => (
            <SheetRow
              key={mood}
              label={label}
              count={count}
              onPress={() => browseTo({ pathname: "/browse/mood", params: { value: mood } })}
            />
          ))}
        </ScrollView>
      </BottomSheet>

      {/* The names written on moments, most moments first. A virtualized
          list with search past 8 names (PersonPicker). */}
      <BottomSheet
        visible={browseSheet === "people"}
        onClose={() => setBrowseSheet(null)}
        title="People"
        keyboardAvoiding
        minHeight={pickerHasSearch(peoplePickerRows.length) ? "75%" : undefined}
      >
        <PersonPicker
          mode="list"
          people={peoplePickerRows}
          avatars={false}
          searchPlaceholder="Search people"
          rowAccessibilityLabel={(p) => `${p.displayName}, ${p.detail} ${p.detail === "1" ? "moment" : "moments"}`}
          onPick={(p) =>
            browseTo({
              pathname: "/browse/person",
              params: p.friendId ? { name: p.displayName, friend: p.friendId } : { name: p.displayName },
            })
          }
          style={styles.sheetPicker}
          contentContainerStyle={styles.sheetPickerContent}
        />
      </BottomSheet>

      <BottomSheet visible={browseSheet === "year"} onClose={() => setBrowseSheet(null)} title="Year">
        <ScrollView contentContainerStyle={styles.sheetList}>
          {yearCounts.map(({ year, count }) => (
            <SheetRow
              key={year}
              label={String(year)}
              count={count}
              onPress={() => browseTo({ pathname: "/browse/year", params: { year: String(year) } })}
            />
          ))}
        </ScrollView>
      </BottomSheet>

      <BottomSheet visible={browseSheet === "album"} onClose={() => setBrowseSheet(null)} title="Album">
        <ScrollView contentContainerStyle={styles.sheetList}>
          {albumCounts.map(({ albumName, artist, artworkUrl, count }) => (
            <SheetRow
              key={`${albumName}|||${artist}`}
              label={albumName}
              sublabel={artist}
              artworkUrl={artworkUrl}
              count={count}
              onPress={() => browseTo({ pathname: "/browse/album", params: { album: albumName, artist } })}
            />
          ))}
        </ScrollView>
      </BottomSheet>
    </View>
  );
}

const SHELF_CARD = 220;
const BROWSE_ICONS: Record<BrowseKind, IconName> = {
  mood: "happy-outline",
  people: "people-outline",
  year: "calendar-outline",
  album: "albums-outline",
};

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    searchField: {
      marginHorizontal: theme.spacing.xl,
      marginBottom: theme.spacing.sm,
      paddingRight: theme.spacing.sm,
    },
    suggestions: {
      paddingHorizontal: theme.spacing.xl,
      paddingTop: theme.spacing.lg,
      paddingBottom: 120,
    },
    suggestionGroup: {
      gap: theme.spacing.sm,
      marginBottom: theme.spacing.xl,
    },
    suggestionChips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: theme.spacing.sm,
    },
    scroll: { flex: 1 },
    scrollContent: {
      paddingHorizontal: theme.spacing.xl,
      paddingTop: theme.spacing.lg,
      // Clears the floating tab bar and capture button.
      paddingBottom: 120,
    },
    sectionSpaced: {
      marginTop: 30,
    },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "baseline",
      justifyContent: "space-between",
      marginBottom: theme.spacing.md,
    },
    sectionHeaderCentered: {
      alignItems: "center",
    },
    // The shuffle's 44pt target, pulled to the gutter so the glyph lines up.
    shuffleSlot: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
      marginRight: -12,
      marginVertical: -12,
    },
    shelfScroll: {
      marginHorizontal: -theme.spacing.xl,
      marginTop: theme.spacing.md,
    },
    shelf: {
      paddingHorizontal: theme.spacing.xl,
      gap: 14,
    },
    shelfCard: {
      width: SHELF_CARD,
    },
    shelfArt: {
      width: SHELF_CARD,
      height: SHELF_CARD,
      borderRadius: theme.radii.md,
    },
    shelfArtEmpty: {
      backgroundColor: theme.colors.fill,
    },
    shelfTitle: {
      ...theme.typography.bodyStrong,
      color: theme.colors.text,
      marginTop: theme.spacing.md,
    },
    shelfArtist: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
    },
    rewindSingle: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: theme.spacing.lg,
      marginTop: theme.spacing.md,
    },
    rewindSingleArt: {
      width: 132,
      height: 132,
      borderRadius: theme.radii.md,
    },
    rewindSingleText: {
      flex: 1,
    },
    rewindSingleTitle: {
      marginTop: 0,
    },
    shelfReflection: {
      fontFamily: theme.fonts.reading,
      fontSize: theme.fontSize.reading,
      lineHeight: theme.fontSize.reading * 1.4,
      color: theme.colors.text,
      marginTop: theme.spacing.xs,
    },
    browseTiles: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: theme.spacing.md,
      marginTop: theme.spacing.md,
    },
    browseTile: {
      flexGrow: 1,
      flexBasis: "40%",
      height: 96,
      justifyContent: "space-between",
      padding: theme.spacing.lg,
      borderRadius: theme.radii.lg,
      backgroundColor: theme.colors.fill,
    },
    browseLabel: {
      ...theme.typography.bodyStrong,
      color: theme.colors.text,
    },
    browseDetail: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
    },
    sectionTitle: {
      ...theme.typography.title,
      color: theme.colors.text,
    },
    sectionHeaderStacked: {
      gap: theme.spacing.xs,
      marginBottom: theme.spacing.sm,
    },
    sectionHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    sectionNote: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
    },
    sectionDetail: {
      ...theme.typography.meta,
      fontSize: theme.fontSize.sm,
      color: theme.colors.textSecondary,
    },
    heroRow: {
      flexDirection: "row",
      gap: theme.spacing.lg,
    },
    heroArtwork: {
      width: 132,
      height: 132,
      borderRadius: theme.radii.md,
    },
    heroText: {
      flex: 1,
    },
    heroAgo: {
      ...theme.typography.title,
      color: theme.colors.text,
    },
    heroSong: {
      marginTop: theme.spacing.xs,
      fontSize: theme.fontSize.sm,
      fontFamily: theme.fonts.body,
      color: theme.colors.textSecondary,
    },
    heroExcerpt: {
      marginTop: theme.spacing.sm,
      fontSize: theme.fontSize.base,
      lineHeight: 23,
      fontFamily: theme.fonts.reading,
      color: theme.colors.text,
    },
    otdRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 14,
      marginTop: 14,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
    },
    otdArtwork: {
      width: 48,
      height: 48,
      borderRadius: theme.radii.sm,
    },
    otdText: {
      flex: 1,
    },
    otdTitle: {
      fontSize: 15,
      fontFamily: theme.fonts.bodySemibold,
      color: theme.colors.text,
    },
    otdExcerpt: {
      marginTop: 2,
      fontSize: theme.fontSize.sm,
      fontFamily: theme.fonts.body,
      color: theme.colors.textSecondary,
    },
    browseList: {
      marginTop: theme.spacing.sm,
    },
    sheetList: {
      paddingHorizontal: theme.spacing.xl,
      paddingBottom: theme.spacing.md,
    },
    sheetPicker: {
      paddingHorizontal: theme.spacing.xl,
    },
    sheetPickerContent: {
      paddingBottom: theme.spacing.md,
    },
    sheetArtwork: {
      width: 40,
      height: 40,
      borderRadius: 6,
    },
  });
}
