import { useMemo } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { BottomSheet } from "@/components/BottomSheet";
import { MonthGrid } from "@/components/MonthGrid";
import { SectionLabel } from "@/components/SectionLabel";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { monthsByYear } from "@/lib/monthGroups";

interface Props {
  visible: boolean;
  /** Every "YYYY-MM" that has a moment; null while they load. */
  months: readonly string[] | null;
  /** The month on screen, marked. */
  current?: string | null;
  onPick: (key: string) => void;
  onClose: () => void;
}

/**
 * Tap the month in the Journal's header: every year with a moment, newest
 * first, as a twelve-month grid (MonthGrid). Months with moments are ink and
 * jump the list there; the rest are faint.
 */
export function MonthPickerSheet({ visible, months, current, onPick, onClose }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const years = useMemo(() => monthsByYear(months ?? []), [months]);
  const filled = useMemo(() => new Set(months ?? []), [months]);

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Jump to" maxHeight="70%">
      {months === null ? (
        <View style={styles.loading}>
          <ActivityIndicator color={theme.colors.textSecondary} />
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {years.map(({ year }) => (
            <View key={year}>
              <SectionLabel>{year}</SectionLabel>
              <View style={styles.grid}>
                <MonthGrid year={year} filled={filled} current={current} onPick={onPick} />
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </BottomSheet>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    loading: {
      paddingVertical: theme.spacing["2xl"],
      alignItems: "center",
    },
    scroll: {
      flexGrow: 0,
    },
    // Sized to its months: gaps sit between years, not after the last one.
    scrollContent: {
      paddingHorizontal: theme.spacing.xl,
      paddingTop: theme.spacing.xs,
      gap: theme.spacing.lg,
    },
    grid: {
      marginTop: theme.spacing.xs,
    },
  });
}
