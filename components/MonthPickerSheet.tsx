import { useMemo } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, View } from "react-native";
import { BottomSheet } from "@/components/BottomSheet";
import { Chip } from "@/components/Chip";
import { SectionLabel } from "@/components/SectionLabel";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { formatDate } from "@/lib/formatDate";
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
 * Tap the month in the Journal's header: a quick pick of the months that
 * have moments, by year, newest first. Picking one jumps the list there.
 */
export function MonthPickerSheet({ visible, months, current, onPick, onClose }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const years = useMemo(() => monthsByYear(months ?? []), [months]);

  return (
    <BottomSheet visible={visible} onClose={onClose} title="Jump to" maxHeight="70%">
      {months === null ? (
        <View style={styles.loading}>
          <ActivityIndicator color={theme.colors.textSecondary} />
        </View>
      ) : (
        <ScrollView style={styles.scroll} contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
          {years.map(({ year, keys }) => (
            <View key={year}>
              <SectionLabel>{year}</SectionLabel>
              <View style={styles.chips}>
                {keys.map((key) => (
                  <Chip
                    key={key}
                    label={shortMonth(key)}
                    selected={key === current}
                    onPress={() => onPick(key)}
                    testID={`month-${key}`}
                  />
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </BottomSheet>
  );
}

function shortMonth(key: string): string {
  const [y, m] = key.split("-").map(Number);
  return formatDate(new Date(y, m - 1, 1), { month: "short" });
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
    chips: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: theme.spacing.sm,
      marginTop: theme.spacing.sm,
    },
  });
}
