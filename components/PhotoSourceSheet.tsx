import { useMemo, useRef } from "react";
import { ActionSheetIOS, Platform, StyleSheet, View } from "react-native";
import { BottomSheet } from "@/components/BottomSheet";
import { ListRow } from "@/components/ListRow";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";

export type PhotoSource = "camera" | "library";

/**
 * Camera or library? On iOS the system action sheet (as it always was);
 * ActionSheetIOS throws anywhere else, so other platforms open
 * PhotoSourceSheet instead (`openSheet`).
 */
export function askPhotoSource(
  theme: Theme,
  onPick: (source: PhotoSource) => void,
  openSheet: () => void
): void {
  if (Platform.OS !== "ios") {
    openSheet();
    return;
  }
  ActionSheetIOS.showActionSheetWithOptions(
    {
      options: ["Cancel", "Take photo", "Choose from library"],
      cancelButtonIndex: 0,
      tintColor: theme.colors.text,
      userInterfaceStyle: theme.isDark ? "dark" : "light",
    },
    (buttonIndex) => {
      if (buttonIndex === 1) onPick("camera");
      else if (buttonIndex === 2) onPick("library");
    }
  );
}

interface Props {
  visible: boolean;
  title: string;
  onClose: () => void;
  /** Once the sheet has closed, so the picker never opens over it. */
  onPick: (source: PhotoSource) => void;
}

/** The quick pick behind askPhotoSource where there's no ActionSheetIOS (Android). */
export function PhotoSourceSheet({ visible, title, onClose, onPick }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const chosen = useRef<PhotoSource | null>(null);

  const choose = (source: PhotoSource) => {
    chosen.current = source;
    onClose();
  };

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      onClosed={() => {
        const source = chosen.current;
        chosen.current = null;
        if (source) onPick(source);
      }}
      title={title}
      headerAction="none"
    >
      <View style={styles.body}>
        <ListRow label="Take photo" icon="camera-outline" accessory="none" onPress={() => choose("camera")} />
        <ListRow
          label="Choose from library"
          icon="image-outline"
          accessory="none"
          onPress={() => choose("library")}
          last
        />
      </View>
    </BottomSheet>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    body: {
      paddingHorizontal: theme.spacing.xl,
      paddingBottom: theme.spacing.sm,
    },
  });
}
