import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import { useCoverColors } from "@/hooks/useCoverColors";
import { useTheme } from "@/hooks/useTheme";
import { Theme, getTheme } from "@/constants/theme";
import { dayFill } from "@/lib/coverColor";

interface Props {
  /** The day's covers, one stripe each (the first three moments). */
  urls: readonly (string | null | undefined)[];
  /** The day number, in ink or paper; none on Your year's small months. */
  day?: number;
  /** "cell": a calendar day; "mini": a day on Your year in colour. */
  size?: "cell" | "mini";
  /** Drawn on the share card, which is always paper: the light theme's colours. */
  onPaper?: boolean;
}

const PAPER_THEME = getTheme("light");

/**
 * A day with moments, filled with its songs' colours (DESIGN.md, Cover
 * Colours Rule): a crisp rounded square, split into two or three stripes for
 * a day with more than one, each colour off terracotta, the number in ink
 * or paper with a contrast floor, and a hairline ring when a white or black
 * cover would vanish into the page. A cover that can't be measured (not an
 * Apple one) is an ink tile; one still being measured is the placeholder.
 */
export function ColourDay({ urls, day, size = "cell", onPaper = false }: Props) {
  const current = useTheme();
  const theme = onPaper ? PAPER_THEME : current;
  const styles = useMemo(() => createStyles(theme), [theme]);
  const colors = useCoverColors(urls.slice(0, 3));
  const swatches = colors.map((c) =>
    c === undefined ? theme.colors.artworkPlaceholder : c ? c.primary : theme.colors.buttonBg
  );
  const { fills, text, ring } = dayFill(swatches, theme.colors.background);
  const shape = size === "mini" ? styles.mini : styles.cell;

  return (
    <>
      <View style={[shape, styles.stripes]} pointerEvents="none">
        {fills.map((fill, i) => (
          <View key={i} style={[styles.stripe, { backgroundColor: fill }]} />
        ))}
      </View>
      {ring ? <View style={[shape, styles.ring]} pointerEvents="none" /> : null}
      {day != null ? (
        <Text style={[styles.dayNum, { color: text }]} maxFontSizeMultiplier={1.2}>
          {day}
        </Text>
      ) : null}
    </>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    cell: {
      position: "absolute",
      top: 3,
      left: 3,
      right: 3,
      bottom: 3,
      borderRadius: theme.radii.md,
    },
    mini: {
      position: "absolute",
      top: 1,
      left: 1,
      right: 1,
      bottom: 1,
      borderRadius: 3,
    },
    stripes: {
      flexDirection: "row",
      overflow: "hidden",
    },
    stripe: {
      flex: 1,
    },
    ring: {
      borderWidth: 1,
      borderColor: theme.colors.border,
    },
    dayNum: {
      fontFamily: theme.fonts.bodySemibold,
      fontSize: theme.fontSize.xs,
    },
  });
}
