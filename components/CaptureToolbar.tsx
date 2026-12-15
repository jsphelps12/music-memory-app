import { useMemo, useRef, useState } from "react";
import { Platform, StyleSheet, TouchableOpacity, View, type ViewInstance } from "react-native";
import { GlassView } from "expo-glass-effect";
import { Icon, type IconName } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { MomentActionMenu, MomentMenuButton, type MenuAnchor, type MomentMenuItem } from "@/components/MomentActionMenu";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";

export interface CaptureTool {
  key: string;
  icon: IconName;
  /** The icon once it holds a value (filled where SF Symbols has one). */
  setIcon?: IconName;
  label: string;
  set: boolean;
  onPress: () => void;
}

// Capture's details as one glass capsule of icons (Apple Journal's compose bar), nothing scrolling and nothing cut off.
// An icon goes ink and filled once it holds something; what it holds reads
// in the entry itself, not in the bar. "…" has the rest.
export function CaptureToolbar({ tools, more }: { tools: CaptureTool[]; more: MomentMenuItem[] }) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // Without the native menu (Android), "…" opens MomentActionMenu under it.
  const [moreAnchor, setMoreAnchor] = useState<MenuAnchor | null>(null);
  const moreRef = useRef<ViewInstance>(null);
  const openMore = () =>
    moreRef.current?.measureInWindow((x, y, width, height) => setMoreAnchor({ x, y, width, height }));
  return (
    <>
      {/* GlassView is a plain View on Android: give the capsule a surface there. */}
      <GlassView glassEffectStyle="regular" style={[styles.capsule, Platform.OS === "android" && styles.capsuleSurface]}>
        {tools.map((tool) => (
          <TouchableOpacity
            key={tool.key}
            testID={`create-detail-${tool.key}`}
            onPress={tool.onPress}
            style={styles.slot}
            accessibilityRole="button"
            accessibilityLabel={tool.label}
            accessibilityState={{ selected: tool.set }}
          >
            <Icon
              name={tool.set ? (tool.setIcon ?? tool.icon) : tool.icon}
              size={21}
              color={tool.set ? theme.colors.text : theme.colors.textSecondary}
              fixedSize
            />
          </TouchableOpacity>
        ))}
        {MomentMenuButton ? (
          <MomentMenuButton items={more} testID="create-more">
            <View style={styles.slot}>
              <Icon name="ellipsis-horizontal" size={21} color={theme.colors.textSecondary} fixedSize />
            </View>
          </MomentMenuButton>
        ) : (
          <View ref={moreRef} collapsable={false}>
            <IconButton name="ellipsis-horizontal" onPress={openMore} style={styles.slot} accessibilityLabel="More" />
          </View>
        )}
      </GlassView>
      {MomentMenuButton ? null : (
        <MomentActionMenu anchor={moreAnchor} items={more} onClose={() => setMoreAnchor(null)} />
      )}
    </>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    capsule: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "center",
      paddingHorizontal: 6,
      height: 52,
      borderRadius: 26,
    },
    capsuleSurface: {
      backgroundColor: theme.colors.glass,
    },
    slot: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
  });
}
