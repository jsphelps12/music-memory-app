import { TouchableOpacity, StyleSheet, ViewStyle } from "react-native";
import { Icon, type IconName } from "@/components/Icon";
import { GlassView, isLiquidGlassAvailable } from "expo-glass-effect";

// Real Liquid Glass for the glass variant where the system has it (iOS 26+).
const LIQUID_GLASS = isLiquidGlassAvailable();
import { useTheme } from "@/hooks/useTheme";

interface Props {
  name: IconName;
  onPress: () => void;
  size?: number;
  color?: string;
  activeOpacity?: number;
  style?: ViewStyle;
  /**
   * "plain" (default, Phase 1): a bare ink icon in a 44pt target, which is
   * the header style. "filled": a small disc behind the icon, only for
   * small controls on a quiet ground. "glass": a 40pt frosted paper disc
   * (night in dark) with an ink icon, for controls that float over artwork, photos or a
   * map (DESIGN.md: the filled-over-imagery case).
   */
  variant?: "plain" | "filled" | "glass";
  accessibilityLabel?: string;
  /** For the Maestro flows in .maestro/. */
  testID?: string;
}

export function IconButton({
  name,
  onPress,
  size,
  color,
  activeOpacity = 0.7,
  style,
  variant = "plain",
  accessibilityLabel,
  testID,
}: Props) {
  const theme = useTheme();
  const filled = variant === "filled";
  const glass = variant === "glass";
  return (
    <TouchableOpacity
      style={[
        glass ? styles.glass : filled ? styles.filled : styles.plain,
        filled && { backgroundColor: theme.colors.fill },
        glass && !LIQUID_GLASS && { backgroundColor: theme.colors.glass },
        style,
      ]}
      onPress={onPress}
      activeOpacity={activeOpacity}
      hitSlop={filled ? 8 : glass ? 4 : 0}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
    >
      {glass && LIQUID_GLASS ? (
        // Tinted with the frosted disc's own color, so the ink icon reads over
        // anything: a dark photo turned untinted glass dark and hid it.
        <GlassView
          glassEffectStyle="regular"
          tintColor={theme.colors.glass}
          isInteractive
          style={styles.glassFill}
          pointerEvents="none"
        />
      ) : null}
      <Icon
        name={name}
        size={size ?? (filled || glass ? 20 : 22)}
        color={
          color ??
          (glass ? theme.colors.onGlass : filled ? theme.colors.textSecondary : theme.colors.text)
        }
      />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  plain: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
  glass: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },
  glassFill: {
    position: "absolute",
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderRadius: 20,
  },
  filled: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
});
