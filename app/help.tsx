import { useMemo } from "react";
import { View, Text, ScrollView, StyleSheet, Platform } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Icon, type IconName } from "@/components/Icon";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { ScreenHeader } from "@/components/ScreenHeader";

// Every real way into capture (checked against app/create.tsx, the routes
// that push /create, components/CaptureMenu.tsx and targets/widget,
// 2026-11-18; the + is on the Journal only since 2026-11-20; "Remember this
// song" from Siri, plugins/remember-this-song, 1.5, and its control,
// build 21; Your day, Apple's
// Journaling Suggestions, modules/journaling-suggestions, 1.5). Keep it current
// when a way in is added. No count in the copy: it drifts.
// `ios`: built on something only the iPhone has (ShazamKit, Journaling
// Suggestions, the Music library, the widget extension, App Intents), so
// Android leaves it out. `android`: the description there, where the iOS one
// names something Android doesn't have.
const CAPTURE_METHODS: readonly { icon: IconName; label: string; desc: string; ios?: true; android?: string }[] = [
  {
    icon: "add",
    label: "The + button",
    desc: "The round + beside the tabs, on every tab. Search for any song by title or artist. If Apple Music is already playing, the song is filled in for you.",
    android:
      "The + at the end of the tab bar, on every tab. Search for any song by title or artist. If Spotify, YouTube Music or another app is playing, the song is filled in for you once Soundtracks has Notification access (capture offers it, or find it in Settings under Notification access). It only looks at what's playing, and that stays on your phone.",
  },
  {
    icon: "list-outline",
    label: "More ways to start",
    desc: "While capture is still blank, tap More ways to start to begin from Last week, Your day or From before, or pick up a draft.",
    android: "While capture is still blank, tap More ways to start to begin from Last week, or pick up a draft.",
  },
  {
    icon: "pencil-outline",
    label: "Drafts",
    desc: "Close capture with something written and you can keep it as a draft. Tap +, then More ways to start, and choose Continue a draft to finish it.",
  },
  {
    icon: "ear-outline",
    label: "Identify",
    ios: true,
    desc: "Hear something you love out in the world? Tap Identify on the capture screen and Soundtracks will name it.",
  },
  {
    icon: "calendar-outline",
    label: "Last week",
    desc: "Each week, the songs you played most and the photos you took, ready to become moments. Find it at the top of your Journal.",
    android: "Each week, the photos you took, ready to become moments. Find it at the top of your Journal.",
  },
  {
    icon: "journal-outline",
    label: "Your day",
    ios: true,
    desc: "Tap +, then More ways to start, and choose Your day (Apple) to pick from Apple's Journaling Suggestions: a song you played, photos, a place you went, who you were with. Capture opens with them filled in; nothing is saved until you do. On iOS 17.2 and later.",
  },
  {
    icon: "time-outline",
    label: "From before",
    ios: true,
    desc: "Songs from your library you haven't played in a while, with photos from when you loved them. Find it in Rediscover.",
  },
  {
    icon: "notifications-outline",
    label: "A nudge each night",
    desc: "Turn it on and Soundtracks asks what song you listened to today. Skipped if you've already saved one.",
  },
  {
    icon: "albums-outline",
    label: "From an album",
    desc: "Add a moment straight into an album from the album's page.",
  },
  {
    icon: "share-outline",
    label: "Share from Apple Music or Spotify",
    desc: "Tap Share on any song, then Soundtracks.",
  },
  {
    icon: "image-outline",
    label: "Share from Photos",
    desc: "Share a photo to Soundtracks and start an entry around it.",
  },
  {
    icon: "apps-outline",
    label: "Home Screen and Lock Screen widgets",
    ios: true,
    desc: "One tap from anywhere on your phone to capture, or to identify what's playing. The “A moment a day” widget brings back one of your moments each day; tap it to play its film.",
  },
  {
    icon: "toggle-outline",
    label: "Control Center and the Action button",
    ios: true,
    desc: "On iOS 18 and later, add a Soundtracks control to Control Center, the Lock Screen or the Action button. Save this song saves what's playing in the Music app without opening the app. Capture a song and Identify a song open straight into capture.",
  },
  {
    icon: "musical-note-outline",
    label: "Siri and Shortcuts",
    ios: true,
    desc: "Say “Save this song to Soundtracks” while a song is playing in the Music app. It's saved to your Journal without opening the app, ready for your words whenever you like. It can't see Spotify. The Action button can run it too: choose Controls (Shortcut on iOS 17), then Save this song.",
  },
];

const SHOWN_METHODS = CAPTURE_METHODS.filter((m) => Platform.OS === "ios" || !m.ios).map((m) =>
  Platform.OS === "android" && m.android ? { ...m, desc: m.android } : m
);

export default function HelpScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const insets = useSafeAreaInsets();

  return (
    <View style={styles.screen}>
      <ScreenHeader leading="back" title="How to capture" />
      <ScrollView
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + theme.spacing["3xl"] }]}
      >
        <Text style={styles.intro}>
          However a song finds you, there's a way to save it before it slips away.
        </Text>

        <View style={styles.list}>
          {SHOWN_METHODS.map(({ icon, label, desc }) => (
            <View key={label} style={styles.row}>
              <Icon name={icon} size={20} color={theme.colors.textSecondary} style={styles.icon} />
              <View style={styles.rowText}>
                <Text style={styles.rowLabel}>{label}</Text>
                <Text style={styles.rowDesc}>{desc}</Text>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    content: {
      paddingHorizontal: theme.spacing.xl,
    },
    intro: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing["2xl"],
    },
    list: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
    },
    row: {
      flexDirection: "row",
      alignItems: "flex-start",
      paddingVertical: theme.spacing.lg,
      gap: theme.spacing.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: theme.colors.divider,
    },
    icon: {
      width: 24,
      marginTop: 1,
    },
    rowText: {
      flex: 1,
    },
    rowLabel: {
      ...theme.typography.bodyStrong,
      color: theme.colors.text,
    },
    rowDesc: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      lineHeight: 20,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
  });
}
