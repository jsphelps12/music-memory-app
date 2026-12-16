import { ReactNode, useMemo } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { Icon } from "@/components/Icon";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";

/**
 * Words (DESIGN.md Components, "Words"): the one control for a short pick-set
 * (moods, prompt categories, genres, Post/Story, a filter). Plain DM Sans, no
 * border or fill. Unpicked is Graphite; picked is ink with a 1.5px underline.
 * The padding makes every word a 44pt target, and `WordRow` cancels it at the
 * edges so the first word lines up with the text around it.
 */
interface WordProps {
  label: string;
  /**
   * Picked or not. Leave it out for a word that does something instead of
   * picking (a search shortcut, "Add").
   */
  selected?: boolean;
  /** A leading "+" for the word that adds an option (a new mood). */
  add?: boolean;
  onPress?: () => void;
  onLongPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
}

export function Word({
  label,
  selected,
  add = false,
  onPress,
  onLongPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
}: WordProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const picked = selected === true;
  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={selected === undefined ? undefined : { selected: picked }}
      style={({ pressed }) => [styles.word, pressed && styles.pressed]}
    >
      <View style={styles.inner}>
        <View style={styles.line}>
          {add ? <Icon name="add" size={16} color={theme.colors.textSecondary} /> : null}
          <Text style={[styles.label, picked && styles.labelPicked]} numberOfLines={1}>
            {label}
          </Text>
        </View>
        {/* Always laid out, so picking a word moves nothing. */}
        <View style={[styles.underline, picked && styles.underlinePicked]} />
      </View>
    </Pressable>
  );
}

interface WordRowProps {
  children: ReactNode;
  /**
   * One line that scrolls sideways (tabs and filters at a page or sheet
   * edge) instead of wrapping. Its words start at the page gutter.
   */
  scroll?: boolean;
  /** Names the group for VoiceOver ("Recent people", "Genres"). */
  accessibilityLabel?: string;
}

export function WordRow({ children, scroll = false, accessibilityLabel }: WordRowProps) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  if (scroll) {
    return (
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        accessibilityLabel={accessibilityLabel}
      >
        {children}
      </ScrollView>
    );
  }
  return (
    <View style={styles.wrap} accessibilityLabel={accessibilityLabel}>
      {children}
    </View>
  );
}

/** Horizontal padding on each word: half the space between two words. */
const WORD_PAD = 10;

function createStyles(theme: Theme) {
  return StyleSheet.create({
    word: {
      minHeight: 44,
      justifyContent: "center",
      paddingHorizontal: WORD_PAD,
      paddingTop: theme.spacing.sm,
      paddingBottom: theme.spacing.xs,
    },
    pressed: { opacity: 0.6 },
    // Hugs the word, so the underline is as wide as the text.
    inner: {
      alignSelf: "flex-start",
    },
    line: {
      flexDirection: "row",
      alignItems: "center",
      gap: 2,
    },
    label: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
    },
    labelPicked: {
      color: theme.colors.text,
    },
    // Right under the line box: about 5pt below the baseline.
    underline: {
      height: 1.5,
      borderRadius: 1,
      backgroundColor: "transparent",
    },
    underlinePicked: {
      backgroundColor: theme.colors.text,
    },
    wrap: {
      flexDirection: "row",
      flexWrap: "wrap",
      marginHorizontal: -WORD_PAD,
    },
    scroll: {
      flexGrow: 0,
      flexShrink: 0,
    },
    scrollContent: {
      paddingHorizontal: theme.spacing.xl - WORD_PAD,
    },
  });
}
