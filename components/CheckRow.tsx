import { ReactNode, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { Icon, type IconName } from "@/components/Icon";
import { ListRow } from "@/components/ListRow";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";

interface Props {
  label: string;
  /** A second line in Graphite (an artist, who a name is linked to). */
  subtitle?: string;
  /** Leading icon in Graphite. */
  icon?: IconName;
  /** Leading content in place of an icon (an avatar). */
  leading?: ReactNode;
  /** Picked: a trailing checkmark. Tapping the row toggles it. */
  checked: boolean;
  onPress: () => void;
  /** A small text action before the checkmark (Link a name to a friend). */
  action?: ReactNode;
  /** No bottom hairline. */
  last?: boolean;
  testID?: string;
  accessibilityLabel?: string;
  accessibilityHint?: string;
}

/**
 * Check rows (DESIGN.md Components, "Check rows"): a pick from a long list
 * (people, places, favourites, who a moment is shared with) as an iOS list
 * row: hairline dividers, a trailing checkmark when picked, and a tap on the
 * row toggles it. Built on ListRow, so it reads like every other row.
 */
export function CheckRow({
  label,
  subtitle,
  icon,
  leading,
  checked,
  onPress,
  action,
  last,
  testID,
  accessibilityLabel,
  accessibilityHint,
}: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  return (
    <ListRow
      label={label}
      subtitle={subtitle}
      subtitleLines={1}
      icon={icon}
      leading={leading}
      accessory="check"
      selected={checked}
      trailing={
        action ? (
          <View style={styles.trailing}>
            {action}
            <View style={styles.checkSlot}>
              {checked ? <Icon name="checkmark" size={18} color={theme.colors.text} /> : null}
            </View>
          </View>
        ) : undefined
      }
      onPress={onPress}
      last={last}
      testID={testID}
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
    />
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    trailing: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.sm,
      flexShrink: 0,
    },
    // Keeps the action still when the check comes and goes.
    checkSlot: {
      width: 18,
      alignItems: "center",
    },
  });
}
