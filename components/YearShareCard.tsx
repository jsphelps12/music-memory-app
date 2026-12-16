// "My 2026 in songs": Your year in colour as a share card, rendered inside
// the share-card screen's ViewShot (app/share-card.tsx). Like ShareCard it is
// always paper with fixed light colours (the export must look the same from a
// dark-mode phone) and pure RN with no animations.

import { StyleSheet, Text, View } from "react-native";
import { YearQuilt, quiltHeight } from "@/components/YearQuilt";
import { CARD_HEIGHT_POST, CARD_HEIGHT_STORY, CARD_WIDTH, type ShareCardVariant } from "@/components/ShareCard";
import { fonts, lightColors } from "@/constants/theme";

const PAPER = lightColors.background;
const INK = lightColors.text;
const GRAPHITE = lightColors.textSecondary;
const HAIRLINE = lightColors.divider;
const PAD = 22;
/** The title block, the footer and the card's own padding: what the quilt can't use. */
const CHROME = 26 + 62 + 18 + 40 + 2 * 14;

interface Props {
  year: number;
  days: Map<string, string[]>;
  momentCount: number;
  variant?: ShareCardVariant;
}

export function YearShareCard({ year, days, momentCount, variant = "post" }: Props) {
  const cardHeight = variant === "story" ? CARD_HEIGHT_STORY : CARD_HEIGHT_POST;
  const songs = momentCount === 1 ? "1 song" : `${momentCount} songs`;
  // A Post is short: four months across. The quilt is as wide as fits.
  const columns = variant === "story" ? 3 : 4;
  let width = CARD_WIDTH - PAD * 2;
  while (width > 120 && quiltHeight(width, columns) > cardHeight - CHROME) width -= 4;
  return (
    <View style={[styles.card, { width: CARD_WIDTH, height: cardHeight }]}>
      <View>
        <Text style={styles.title}>{year} in songs</Text>
        <Text style={styles.subtitle}>{songs}, a colour for each</Text>
      </View>
      <View style={styles.quilt}>
        <YearQuilt year={year} days={days} width={width} columns={columns} onPaper monthLabelStyle={styles.monthLabel} />
      </View>
      <View style={styles.footer}>
        <Text style={styles.wordmark}>Soundtracks</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: PAPER,
    borderRadius: 20,
    overflow: "hidden",
    paddingHorizontal: PAD,
    paddingTop: 26,
    paddingBottom: 18,
    justifyContent: "space-between",
  },
  title: {
    fontFamily: fonts.display,
    fontSize: 30,
    lineHeight: 34,
    color: INK,
  },
  subtitle: {
    fontFamily: fonts.body,
    fontSize: 13,
    color: GRAPHITE,
    marginTop: 4,
  },
  quilt: {
    alignItems: "center",
  },
  monthLabel: {
    color: GRAPHITE,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: HAIRLINE,
    paddingTop: 11,
    alignItems: "flex-end",
  },
  wordmark: {
    fontSize: 16,
    fontFamily: fonts.display,
    color: INK,
  },
});
