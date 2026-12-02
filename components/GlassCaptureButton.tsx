import { useState } from "react";
import { Pressable, StyleSheet } from "react-native";
import { GlassView } from "expo-glass-effect";
import { useRouter } from "expo-router";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/Icon";
import { CaptureMenu } from "@/components/CaptureMenu";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { listCaptureDrafts, type CaptureDraft } from "@/lib/captureDraft";

// DESIGN PROTOTYPE (design/frame): capture as a glass circle floating over
// the Journal's lower right (Apple Journal, Day One on iOS 26). Tap captures;
// hold for the other ways in and drafts.
export function GlassCaptureButton({ bottom }: { bottom: number }) {
  const theme = useTheme();
  const router = useRouter();
  const { user } = useAuth();
  const [menuOpen, setMenuOpen] = useState(false);
  const [drafts, setDrafts] = useState<CaptureDraft[]>([]);
  return (
    <>
      <CaptureMenu visible={menuOpen} onClose={() => setMenuOpen(false)} drafts={drafts} />
      <Pressable
        testID="tab-create"
        accessibilityRole="button"
        accessibilityLabel="Capture a song"
        accessibilityHint="Hold for more ways to start"
        onPress={() => router.push("/create")}
        onLongPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          const read = user ? listCaptureDrafts(user.id) : Promise.resolve([]);
          void read.then((d) => {
            setDrafts(d);
            setMenuOpen(true);
          });
        }}
        delayLongPress={350}
        style={[styles.wrap, { bottom, right: theme.spacing.xl }]}
      >
        <GlassView isInteractive glassEffectStyle="regular" style={styles.glass}>
          <Icon name="add" size={26} color={theme.colors.text} fixedSize />
        </GlassView>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  wrap: { position: "absolute", width: 56, height: 56 },
  glass: { flex: 1, borderRadius: 28, alignItems: "center", justifyContent: "center" },
});
