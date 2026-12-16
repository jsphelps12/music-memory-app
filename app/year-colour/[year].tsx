import { useCallback, useMemo } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useQuery } from "@tanstack/react-query";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import * as Haptics from "expo-haptics";
import { usePostHog } from "posthog-react-native";
import { Button } from "@/components/Button";
import { ErrorState } from "@/components/ErrorState";
import { ScreenHeader } from "@/components/ScreenHeader";
import { YearQuilt } from "@/components/YearQuilt";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { friendlyError } from "@/lib/errors";
import { setShareCardData } from "@/lib/shareCardStore";
import { yearDays } from "@/lib/yearColour";

const STALE_TIME = 2 * 60 * 1000;

interface YearRow {
  momentDate: string | null;
  songArtworkUrl: string | null;
}

/** The year's moments, in timeline order, just the date and cover. Throws on failure. */
async function fetchYearRows(userId: string, year: number): Promise<YearRow[]> {
  const rows = await fetchAllRows<{ moment_date: string | null; song_artwork_url: string | null }>((from, to) =>
    supabase
      .from("moments")
      .select("moment_date, song_artwork_url, id")
      .eq("user_id", userId)
      .gte("moment_date", `${year}-01-01`)
      .lt("moment_date", `${year + 1}-01-01`)
      .order("moment_date", { ascending: false })
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .range(from, to)
  );
  return rows.map((r) => ({ momentDate: r.moment_date, songArtworkUrl: r.song_artwork_url }));
}

/**
 * Your year in colour (from the calendar: tap a month's title): twelve small
 * months, each day with a moment filled with its song's colour, by the
 * calendar's rules (DESIGN.md, Cover Colours Rule). Shares as "my 2026 in
 * songs" through the share-card screen.
 */
export default function YearColourScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const posthog = usePostHog();
  const { width } = useWindowDimensions();
  const { user } = useAuth();
  const params = useLocalSearchParams<{ year: string }>();
  const year = Number(params.year) || new Date().getFullYear();

  const { data, isPending, error, refetch, dataUpdatedAt } = useQuery({
    queryKey: ["yearColour", user?.id, year],
    queryFn: () => fetchYearRows(user!.id, year),
    enabled: !!user && !!year,
    staleTime: STALE_TIME,
  });

  useFocusEffect(
    useCallback(() => {
      if (dataUpdatedAt && Date.now() - dataUpdatedAt > STALE_TIME) void refetch();
    }, [dataUpdatedAt, refetch])
  );

  const quilt = useMemo(() => yearDays(data ?? [], year), [data, year]);
  const quiltWidth = width - theme.spacing.xl * 2;

  const share = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    posthog?.capture("year_colour_card_opened");
    setShareCardData({ kind: "year", year, days: quilt.days, momentCount: quilt.momentCount });
    router.push("/share-card");
  };

  const summary =
    quilt.momentCount === 0
      ? `Nothing yet in ${year}. Each song you keep fills a day.`
      : `${quilt.momentCount === 1 ? "One song" : `${quilt.momentCount} songs`} in ${year}, each day in its song's colour.`;

  return (
    <View style={styles.container}>
      <ScreenHeader title={`${year} in colour`} />
      {isPending ? (
        <View style={styles.center}>
          <ActivityIndicator color={theme.colors.textSecondary} />
        </View>
      ) : error && !data ? (
        <ErrorState message={friendlyError(error)} onRetry={() => refetch()} />
      ) : (
        <>
          <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
            <Text style={styles.summary}>{summary}</Text>
            <YearQuilt year={year} days={quilt.days} width={quiltWidth} />
          </ScrollView>
          {quilt.momentCount > 0 ? (
            <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, theme.spacing.lg) }]}>
              <Button label="Share card" icon="share-outline" variant="secondary" onPress={share} />
            </View>
          ) : null}
        </>
      )}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    center: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    content: {
      paddingHorizontal: theme.spacing.xl,
      paddingTop: theme.spacing.sm,
      paddingBottom: theme.spacing["3xl"],
    },
    summary: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.xl,
    },
    footer: {
      paddingHorizontal: theme.spacing.xl,
      paddingTop: theme.spacing.sm,
    },
  });
}
