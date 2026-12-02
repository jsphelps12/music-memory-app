import { StyleSheet, TouchableOpacity, View } from "react-native";
import { GlassView } from "expo-glass-effect";
import { Icon, type IconName } from "@/components/Icon";
import { IconButton } from "@/components/IconButton";
import { MomentMenuButton, type MomentMenuItem } from "@/components/MomentActionMenu";
import { useTheme } from "@/hooks/useTheme";

export interface CaptureTool {
  key: string;
  icon: IconName;
  /** The icon once it holds a value (filled where SF Symbols has one). */
  setIcon?: IconName;
  label: string;
  set: boolean;
  onPress: () => void;
}

// DESIGN PROTOTYPE (design/frame): capture's details as one glass capsule of
// icons (Apple Journal's compose bar), nothing scrolling and nothing cut off.
// An icon goes ink and filled once it holds something; what it holds reads
// in the entry itself, not in the bar. "…" has the rest.
export function CaptureToolbar({ tools, more }: { tools: CaptureTool[]; more: MomentMenuItem[] }) {
  const theme = useTheme();
  return (
    <GlassView glassEffectStyle="regular" style={styles.capsule}>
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
        <IconButton name="ellipsis-horizontal" onPress={() => more[0]?.onPress()} style={styles.slot} />
      )}
    </GlassView>
  );
}

const styles = StyleSheet.create({
  capsule: {
    flexDirection: "row",
    alignItems: "center",
    alignSelf: "center",
    paddingHorizontal: 6,
    height: 52,
    borderRadius: 26,
  },
  slot: {
    width: 44,
    height: 44,
    alignItems: "center",
    justifyContent: "center",
  },
});
