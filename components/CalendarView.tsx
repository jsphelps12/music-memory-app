import { memo, useCallback, useMemo } from "react";
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Dimensions,
  ActivityIndicator,
  type ListViewToken,
} from "react-native";
import * as Haptics from "expo-haptics";
import { AppImage } from "@/components/AppImage";
import { ColourDay } from "@/components/ColourDay";
import { Icon } from "@/components/Icon";
import { TabFlatList } from "@/components/TabScreen";
import { Theme, overImage } from "@/constants/theme";
import { ArtworkPlaceholder } from "@/components/ArtworkPlaceholder";
import { MomentCardData } from "@/types";
import { pad } from "@/lib/dateUtils";
import { artworkUrlAtSize } from "@/lib/itunes";
import { buildCalendarMonths, type CalendarMonth } from "@/lib/monthGroups";

const DAYS = ["S", "M", "T", "W", "T", "F", "S"];
// The count on a day with more moments than its stripes show.
const INK_GLASS = overImage.glass;
const PAPER_ON_ART = overImage.text;
/** A day shows up to this many songs' colours, side by side. */
const MAX_STRIPES = 3;
const { width: SW } = Dimensions.get("window");
const H_PAD = 16;
const CELL = Math.floor((SW - H_PAD * 2) / 7);
// 40pt undated rows, at 3x.
const ROW_ARTWORK_PX = 120;

/** All the calendar draws: the Journal fetches just these columns for it. */
export type CalendarMoment = Pick<
  MomentCardData,
  "id" | "momentDate" | "songArtworkUrl" | "songTitle" | "songArtist"
>;

interface Props {
  moments: CalendarMoment[];
  onDayPress: (momentId: string) => void;
  theme: Theme;
  loading?: boolean;
  /** In a TabScreen: whether it's the view showing, so its scroll moves the header. */
  active?: boolean;
  /** A long-press on a day: peek at its moments (DayPeekSheet). */
  onDayLongPress?: (moments: CalendarMoment[]) => void;
  /** A month's title was tapped: that year in colour. */
  onYearPress?: (year: number) => void;
  /** The month at the top of the screen ("February 2026"), for the header. */
  onVisibleMonth?: (label: string) => void;
}

type Styles = ReturnType<typeof createStyles>;

// One list of months, then the undated moments as rows of their own, so both
// are windowed: only what's near the screen is mounted.
type Item =
  | { kind: "month"; key: string; month: CalendarMonth<CalendarMoment> }
  | { kind: "undatedHeader"; key: string }
  | { kind: "undated"; key: string; moment: CalendarMoment };

function todayString(): string {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

const MONTH_VIEWABILITY = { itemVisiblePercentThreshold: 10, minimumViewTime: 0 };

function CalendarViewComponent({
  moments,
  onDayPress,
  theme,
  loading,
  active,
  onDayLongPress,
  onYearPress,
  onVisibleMonth,
}: Props) {
  const styles = useMemo(() => createStyles(theme), [theme]);

  const items = useMemo<Item[]>(() => {
    const { months, undated } = buildCalendarMonths(moments);
    const list: Item[] = months.map((month) => ({ kind: "month", key: month.key, month }));
    if (undated.length > 0) {
      list.push({ kind: "undatedHeader", key: "undated" });
      for (const m of undated) list.push({ kind: "undated", key: `u-${m.id}`, moment: m });
    }
    return list;
  }, [moments]);

  const todayStr = todayString();

  const renderItem = useCallback(
    ({ item }: { item: Item }) => {
      if (item.kind === "month") {
        return (
          <MonthGrid
            month={item.month}
            todayStr={todayStr}
            onDayPress={onDayPress}
            onDayLongPress={onDayLongPress}
            onYearPress={onYearPress}
            styles={styles}
            theme={theme}
          />
        );
      }
      if (item.kind === "undatedHeader") {
        return <Text style={[styles.monthLabel, styles.undatedLabel]}>No date</Text>;
      }
      return <UndatedRow moment={item.moment} onDayPress={onDayPress} styles={styles} />;
    },
    [todayStr, onDayPress, onDayLongPress, onYearPress, styles, theme]
  );

  const onViewable = useCallback(
    ({ viewableItems }: { viewableItems: ListViewToken[] }) => {
      const first = viewableItems.find((v) => (v.item as Item | undefined)?.kind === "month");
      const item = first?.item as Item | undefined;
      if (item?.kind === "month") onVisibleMonth?.(item.month.label);
    },
    [onVisibleMonth]
  );

  // The spinner only before there's anything to show: a refresh of a calendar
  // already on screen keeps it (and its scroll position) in place.
  if (loading && moments.length === 0) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={theme.colors.textSecondary} />
      </View>
    );
  }

  return (
    <TabFlatList
      active={active}
      data={items}
      keyExtractor={keyOf}
      renderItem={renderItem}
      style={styles.scroll}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      // A month is most of a screen tall, so a few at a time is plenty.
      initialNumToRender={3}
      maxToRenderPerBatch={2}
      windowSize={5}
      removeClippedSubviews
      onViewableItemsChanged={onVisibleMonth ? onViewable : undefined}
      viewabilityConfig={MONTH_VIEWABILITY}
    />
  );
}

function keyOf(item: Item): string {
  return item.key;
}

const MonthGrid = memo(function MonthGrid({
  month,
  todayStr,
  onDayPress,
  onDayLongPress,
  onYearPress,
  styles,
  theme,
}: {
  month: CalendarMonth<CalendarMoment>;
  todayStr: string;
  onDayPress: (momentId: string) => void;
  onDayLongPress?: (moments: CalendarMoment[]) => void;
  onYearPress?: (year: number) => void;
  styles: Styles;
  theme: Theme;
}) {
  const { year: y, month: mo, days } = month;
  const daysInMonth = new Date(y, mo + 1, 0).getDate();
  const firstDow = new Date(y, mo, 1).getDay();

  return (
    <View style={styles.monthBlock}>
      {onYearPress ? (
        <TouchableOpacity
          style={styles.monthLabelRow}
          onPress={() => onYearPress(y)}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={month.label}
          accessibilityHint={`Shows your ${y} in colour`}
        >
          <Text style={[styles.monthLabel, styles.monthLabelInRow]}>{month.label}</Text>
          <Icon name="chevron-forward" size={12} color={theme.colors.textTertiary} />
        </TouchableOpacity>
      ) : (
        <Text style={styles.monthLabel}>{month.label}</Text>
      )}
      <View style={styles.dowRow}>
        {DAYS.map((d, i) => (
          <View key={i} style={styles.dowCell}>
            <Text style={styles.dowText}>{d}</Text>
          </View>
        ))}
      </View>
      <View style={styles.grid}>
        {Array.from({ length: firstDow }, (_, i) => (
          <View key={`b${i}`} style={styles.blankCell} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const day = i + 1;
          const dateStr = `${y}-${pad(mo + 1)}-${pad(day)}`;
          const dayMoments = days.get(day);
          const hasMoment = !!dayMoments?.length;
          const first = dayMoments?.[0];
          const count = dayMoments?.length ?? 0;
          const isToday = dateStr === todayStr;

          return (
            <TouchableOpacity
              key={dateStr}
              style={styles.cell}
              onPress={() => first && onDayPress(first.id)}
              onLongPress={
                hasMoment && onDayLongPress
                  ? () => {
                      // As a Journal card's long-press feels.
                      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                      onDayLongPress(dayMoments ?? []);
                    }
                  : undefined
              }
              disabled={!hasMoment}
              activeOpacity={0.75}
              accessibilityLabel={
                hasMoment
                  ? `${month.label.split(" ")[0]} ${day}, ${count === 1 ? first?.songTitle : `${count} moments`}`
                  : undefined
              }
              accessibilityHint={hasMoment && onDayLongPress ? "Hold to peek" : undefined}
            >
              {hasMoment ? (
                <>
                  <ColourDay urls={(dayMoments ?? []).slice(0, MAX_STRIPES).map((m) => m.songArtworkUrl)} day={day} />
                  {count > MAX_STRIPES && (
                    <View style={styles.badge}>
                      <Text style={styles.badgeText}>{count}</Text>
                    </View>
                  )}
                </>
              ) : (
                <Text style={[styles.dayNum, isToday && styles.dayNumToday]}>{day}</Text>
              )}
              {/* Today: an ink ring around the day, filled or not. */}
              {isToday ? <View style={styles.todayRing} pointerEvents="none" /> : null}
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );
});

const UndatedRow = memo(function UndatedRow({
  moment: m,
  onDayPress,
  styles,
}: {
  moment: CalendarMoment;
  onDayPress: (momentId: string) => void;
  styles: Styles;
}) {
  return (
    <TouchableOpacity style={styles.undatedRow} activeOpacity={0.7} onPress={() => onDayPress(m.id)}>
      {m.songArtworkUrl ? (
        <AppImage source={{ uri: artworkUrlAtSize(m.songArtworkUrl, ROW_ARTWORK_PX) }} style={styles.undatedArt} />
      ) : (
        <ArtworkPlaceholder style={styles.undatedArt} />
      )}
      <View style={styles.undatedInfo}>
        <Text style={styles.undatedTitle} numberOfLines={1}>{m.songTitle}</Text>
        <Text style={styles.undatedArtist} numberOfLines={1}>{m.songArtist}</Text>
      </View>
    </TouchableOpacity>
  );
});

function createStyles(theme: Theme) {
  return StyleSheet.create({
    loadingContainer: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    scroll: { flex: 1 },
    content: {
      paddingHorizontal: H_PAD,
      paddingTop: theme.spacing.md,
      paddingBottom: theme.spacing["4xl"],
    },
    monthBlock: {
      marginBottom: theme.spacing["3xl"],
    },
    monthLabel: {
      ...theme.typography.label,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.sm,
    },
    monthLabelRow: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: theme.spacing.xs,
      marginBottom: theme.spacing.sm,
      minHeight: 28,
    },
    monthLabelInRow: {
      marginBottom: 0,
    },
    dowRow: {
      flexDirection: "row",
      marginBottom: 4,
    },
    dowCell: {
      width: CELL,
      alignItems: "center",
      paddingVertical: 4,
    },
    dowText: {
      fontFamily: theme.fonts.bodyMedium,
      fontSize: 11,
      color: theme.colors.textTertiary,
    },
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    blankCell: {
      width: CELL,
      height: CELL,
    },
    cell: {
      width: CELL,
      height: CELL,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
    },
    // Today: an ink ring, around the fill when the day has one.
    todayRing: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      borderRadius: theme.radii.md + 3,
      borderWidth: 1.5,
      borderColor: theme.colors.text,
    },
    dayNum: {
      ...theme.typography.meta,
      fontSize: theme.fontSize.xs,
      fontFamily: theme.fonts.bodyMedium,
      color: theme.colors.textTertiary,
    },
    dayNumToday: {
      color: theme.colors.text,
      fontFamily: theme.fonts.bodyBold,
    },
    badge: {
      position: "absolute",
      bottom: 2,
      right: 2,
      backgroundColor: INK_GLASS,
      borderRadius: 6,
      minWidth: 14,
      height: 14,
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 3,
    },
    badgeText: {
      fontFamily: theme.fonts.bodyBold,
      fontSize: 9,
      color: PAPER_ON_ART,
    },
    undatedLabel: {
      marginTop: theme.spacing.sm,
    },
    undatedRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: theme.spacing.sm,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
    },
    undatedArt: {
      width: 40,
      height: 40,
      borderRadius: theme.radii.sm,
    },
    undatedInfo: {
      flex: 1,
      marginLeft: theme.spacing.md,
    },
    undatedTitle: {
      fontFamily: theme.fonts.bodySemibold,
      fontSize: theme.fontSize.sm,
      color: theme.colors.text,
    },
    undatedArtist: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
  });
}

export const CalendarView = memo(CalendarViewComponent);
