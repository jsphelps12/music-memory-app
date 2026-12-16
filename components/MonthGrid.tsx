import { useMemo } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { formatDate } from "@/lib/formatDate";

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

interface Props {
  year: string;
  /** The "YYYY-MM" keys with a moment; every other month is faint and can't be picked. */
  filled: ReadonlySet<string>;
  /** The month on screen: underlined, medium weight. */
  current?: string | null;
  onPick: (key: string) => void;
}

/**
 * The month grid (DESIGN.md Components, "Month grid"): one year's twelve
 * months in six columns. Months with moments are ink and tappable, empty ones
 * faint. Each month is one MonthCell, so a later per-month colour (a song's)
 * goes there and nowhere else.
 */
export function MonthGrid({ year, filled, current, onPick }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <View style={styles.grid}>
      {MONTHS.map((m) => {
        const key = `${year}-${String(m).padStart(2, "0")}`;
        return (
          <MonthCell
            key={key}
            monthKey={key}
            hasMoments={filled.has(key)}
            isCurrent={key === current}
            onPick={onPick}
            styles={styles}
          />
        );
      })}
    </View>
  );
}

function MonthCell({
  monthKey,
  hasMoments,
  isCurrent,
  onPick,
  styles,
}: {
  monthKey: string;
  hasMoments: boolean;
  isCurrent: boolean;
  onPick: (key: string) => void;
  styles: ReturnType<typeof createStyles>;
}) {
  const [y, m] = monthKey.split("-").map(Number);
  const date = new Date(y, m - 1, 1);
  return (
    <Pressable
      onPress={() => onPick(monthKey)}
      disabled={!hasMoments}
      testID={`month-${monthKey}`}
      accessibilityRole="button"
      accessibilityLabel={formatDate(date, { month: "long", year: "numeric" })}
      accessibilityState={{ disabled: !hasMoments, selected: isCurrent }}
      style={({ pressed }) => [styles.cell, pressed && styles.pressed]}
    >
      <View style={styles.inner}>
        <Text
          style={[styles.label, !hasMoments && styles.labelEmpty, isCurrent && styles.labelCurrent]}
          numberOfLines={1}
        >
          {formatDate(date, { month: "short" })}
        </Text>
        <View style={[styles.underline, isCurrent && styles.underlineCurrent]} />
      </View>
    </Pressable>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    grid: {
      flexDirection: "row",
      flexWrap: "wrap",
    },
    // Six to a row, each a 44pt target.
    cell: {
      width: "16.6666%",
      minHeight: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    pressed: { opacity: 0.6 },
    inner: {
      alignItems: "stretch",
    },
    label: {
      ...theme.typography.body,
      color: theme.colors.text,
      textAlign: "center",
    },
    labelEmpty: {
      color: theme.colors.textTertiary,
      opacity: 0.45,
    },
    labelCurrent: {
      fontFamily: theme.fonts.bodyMedium,
    },
    // The same underline as a picked word (WordPicker), always laid out.
    underline: {
      height: 1.5,
      borderRadius: 1,
      backgroundColor: "transparent",
    },
    underlineCurrent: {
      backgroundColor: theme.colors.text,
    },
  });
}
