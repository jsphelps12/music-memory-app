import { useMemo, useState } from "react";
import { View, Text, StyleSheet, ScrollView, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { usePostHog } from "posthog-react-native";
import * as Haptics from "expo-haptics";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { ScreenHeader } from "@/components/ScreenHeader";
import { Button } from "@/components/Button";
import { ListRow } from "@/components/ListRow";
import { useAuth } from "@/contexts/AuthContext";
import { useListeningService } from "@/hooks/useListeningService";
import { getProvider } from "@/lib/providers";
import {
  LISTENING_SERVICES,
  SPOTIFY_SIGN_IN,
  listeningServiceLabel,
  type ListeningService,
} from "@/lib/listeningService";

// "What do you listen on?" (1.5): asked once, between the promise and the
// first capture. Apple Music listeners are asked for Music access here, with
// the reason in front of them; nobody else is asked for it at all. Everyone
// else searches the open song catalog, and their moments open in the service
// they named (lib/listeningService.ts).

function noteFor(service: ListeningService | null): string {
  switch (service) {
    case null:
      return "Songs you save will open there.";
    case "apple_music":
      // Android can't reach the Apple Music library, so nothing asks there.
      if (Platform.OS !== "ios") return "You'll find songs in our catalog, and open them in Apple Music.";
      return "Next, iPhone asks to let Soundtracks use Apple Music, so you can find songs from your library and play them here.";
    case "spotify":
      return SPOTIFY_SIGN_IN
        ? "Next, you'll sign in to Spotify, so you can find songs and play them here."
        : "You'll find songs in our catalog, and open them in Spotify.";
    case "other":
      return "You'll find songs in our catalog and hear a preview of each here.";
    default:
      return `You'll find songs in our catalog, and open them in ${listeningServiceLabel(service)}.`;
  }
}

export default function ListenScreen() {
  const router = useRouter();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();
  const posthog = usePostHog();
  const { setPreferredProvider } = useAuth();
  const { answered, setService } = useListeningService();
  const [choice, setChoice] = useState<ListeningService | null>(answered);
  const [busy, setBusy] = useState(false);

  const pick = (service: ListeningService) => {
    if (busy) return;
    Haptics.selectionAsync();
    setChoice(service);
  };

  const handleContinue = async () => {
    if (!choice || busy) return;
    setBusy(true);
    await setService(choice, "onboarding");
    if (choice === "apple_music") {
      // Resolves with the answer; denial or an error just means the open
      // catalog, which works without it.
      let granted = false;
      try {
        granted = await getProvider("apple_music").authorize();
      } catch {}
      posthog.capture("music_access_result", { granted, where: "onboarding" });
    } else if (choice === "spotify" && SPOTIFY_SIGN_IN) {
      // A failed or cancelled sign-in leaves the open catalog, and You →
      // Music service can try again.
      const result = await setPreferredProvider("spotify").catch(() => ({ ok: false as const, reason: "failed" as const }));
      posthog.capture("music_provider_switch", {
        to: "spotify",
        ok: result.ok,
        reason: result.ok ? null : result.reason,
        where: "onboarding",
      });
    }
    setBusy(false);
    router.push("/onboarding/timeline-preview" as any);
  };

  return (
    <View style={styles.container}>
      <View style={styles.progressBarTrack}>
        <View style={[styles.progressBarFill, { width: "38%" }]} />
      </View>

      <ScreenHeader leading="back" />

      <ScrollView style={styles.scroll} contentContainerStyle={styles.content}>
        <Text style={styles.heading} accessibilityRole="header">What do you listen on?</Text>
        <Text style={styles.sub}>{noteFor(choice)}</Text>

        <View style={styles.list}>
          {LISTENING_SERVICES.map(({ type, label }, i) => (
            <ListRow
              key={type}
              label={label}
              accessory="check"
              selected={choice === type}
              last={i === LISTENING_SERVICES.length - 1}
              onPress={() => pick(type)}
              testID={`listen-${type}`}
            />
          ))}
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: insets.bottom + theme.spacing.lg }]}>
        <Button label="Continue" onPress={handleContinue} disabled={!choice} loading={busy} />
      </View>
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    progressBarTrack: {
      height: 3,
      backgroundColor: theme.colors.border,
    },
    progressBarFill: {
      height: 3,
      backgroundColor: theme.colors.accent, // design-lint-ignore: the onboarding progress indicator
      borderRadius: 2,
    },
    scroll: {
      flex: 1,
    },
    content: {
      paddingHorizontal: theme.spacing.xl,
      paddingBottom: theme.spacing.xl,
    },
    heading: {
      ...theme.typography.headline,
      fontSize: theme.fontSize["2xl"],
      lineHeight: 34,
      color: theme.colors.text,
      marginBottom: theme.spacing.sm,
    },
    sub: {
      ...theme.typography.body,
      lineHeight: 24,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.xl,
      minHeight: 72,
    },
    list: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
    },
    footer: {
      paddingHorizontal: theme.spacing.xl,
      paddingTop: theme.spacing.md,
    },
  });
}
