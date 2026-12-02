import { useCallback } from "react";
import { View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTheme } from "@/hooks/useTheme";

// DESIGN PROTOTYPE (design/frame): the + in the tab bar's trailing circle is a
// tab, and a native tab can't refuse a tap. So this screen is never seen: on
// focus it goes back to the Journal (where a saved moment lands) and opens
// capture over it.
export default function CaptureTab() {
  const router = useRouter();
  const theme = useTheme();
  useFocusEffect(
    useCallback(() => {
      router.navigate("/");
      router.push("/create");
    }, [router])
  );
  return <View style={{ flex: 1, backgroundColor: theme.colors.background }} />;
}
