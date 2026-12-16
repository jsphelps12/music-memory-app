import { useCallback, useMemo } from "react";
import { StyleSheet, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";

// The route behind the tab bar's + (app/(tabs)/_layout.tsx). The tab is
// disabled, so iOS never selects it and its tap opens capture from the
// layout. Should anything ever land here anyway, go back to the Journal and
// open capture over it rather than show this empty screen.
export default function CaptureTab() {
  const router = useRouter();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  useFocusEffect(
    useCallback(() => {
      router.navigate("/");
      router.push("/create");
    }, [router])
  );
  return <View style={styles.fill} />;
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    fill: { flex: 1, backgroundColor: theme.colors.background },
  });
}
