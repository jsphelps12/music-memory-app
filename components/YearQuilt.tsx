import { memo, useMemo } from "react";
import { StyleSheet, Text, View, type TextStyle, type StyleProp } from "react-native";
import { ColourDay } from "@/components/ColourDay";
import { useTheme } from "@/hooks/useTheme";
import { Theme, getTheme } from "@/constants/theme";
import { formatDate } from "@/lib/formatDate";

const PAPER_THEME = getTheme("light");
/** A month's label: typography.label's line plus the gap under it. */
const LABEL_HEIGHT = 17 + 4;

/** The quilt's sizes at a width: shared by the layout and quiltHeight. */
function measure(width: number, columns: number) {
  const gap = Math.round(width * 0.06);
  const monthWidth = Math.floor((width - gap * (columns - 1)) / columns);
  return { gap, rowGap: Math.round(gap * 0.8), cell: Math.floor(monthWidth / 7) };
}

/** How tall the quilt is at a width (six week rows a month, whatever the month). */
export function quiltHeight(width: number, columns = 3): number {
  const { rowGap, cell } = measure(width, columns);
  const rows = Math.ceil(12 / columns);
  return rows * (LABEL_HEIGHT + 6 * cell) + (rows - 1) * rowGap;
}

interface Props {
  year: number;
  /** "M-D" (1-based) → that day's covers, first three. */
  days: Map<string, string[]>;
  /** The width the twelve months share. */
  width: number;
  /** Months across: 3 on the screen and a Story, 4 on a Post. */
  columns?: number;
  /** On the share card, which is always paper. */
  onPaper?: boolean;
  monthLabelStyle?: StyleProp<TextStyle>;
}

/**
 * Your year in colour: twelve small months, three across, every day with a
 * moment filled with its songs' colours (ColourDay, the calendar's rules),
 * the rest a faint dot so even a quiet year reads as a whole year.
 */
export const YearQuilt = memo(function YearQuilt({ year, days, width, columns = 3, onPaper = false, monthLabelStyle }: Props) {
  const current = useTheme();
  const theme = onPaper ? PAPER_THEME : current;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { gap, rowGap, cell } = measure(width, columns);

  return (
    <View style={[styles.grid, { width, columnGap: gap, rowGap }]}>
      {Array.from({ length: 12 }, (_, m) => (
        <MiniMonth
          key={m}
          year={year}
          month={m}
          days={days}
          cell={cell}
          onPaper={onPaper}
          styles={styles}
          labelStyle={monthLabelStyle}
        />
      ))}
    </View>
  );
});

function MiniMonth({
  year,
  month,
  days,
  cell,
  onPaper,
  styles,
  labelStyle,
}: {
  year: number;
  month: number;
  days: Map<string, string[]>;
  cell: number;
  onPaper: boolean;
  styles: Styles;
  labelStyle?: StyleProp<TextStyle>;
}) {
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const firstDow = new Date(year, month, 1).getDay();
  return (
    <View style={{ width: cell * 7 }}>
      <Text style={[styles.monthLabel, labelStyle]} maxFontSizeMultiplier={1.2}>
        {formatDate(new Date(year, month, 1), { month: "short" })}
      </Text>
      <View style={[styles.days, { height: cell * 6 }]}>
        {Array.from({ length: firstDow }, (_, i) => (
          <View key={`b${i}`} style={{ width: cell, height: cell }} />
        ))}
        {Array.from({ length: daysInMonth }, (_, i) => {
          const urls = days.get(`${month + 1}-${i + 1}`);
          return (
            <View key={i} style={{ width: cell, height: cell }}>
              {urls ? <ColourDay urls={urls} size="mini" onPaper={onPaper} /> : <View style={styles.empty} />}
            </View>
          );
        })}
      </View>
    </View>
  );
}

type Styles = ReturnType<typeof createStyles>;

function createStyles(theme: Theme) {
  return StyleSheet.create({
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    monthLabel: {
      ...theme.typography.label,
      color: theme.colors.textSecondary,
      height: LABEL_HEIGHT - 4,
      marginBottom: 4,
    },
    days: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    // An empty day: a faint dot, so the month keeps its shape and a quiet
    // year still reads as a whole year, while the filled days stand out.
    empty: {
      position: "absolute",
      top: "50%",
      left: "50%",
      width: 4,
      height: 4,
      marginTop: -2,
      marginLeft: -2,
      borderRadius: 2,
      backgroundColor: theme.colors.border,
    },
  });
}
