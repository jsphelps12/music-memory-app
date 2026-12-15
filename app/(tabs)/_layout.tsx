import { useMemo } from "react";
import { Platform, View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { NativeTabs } from "expo-router/native-tabs";
import { MiniPlayer } from "@/components/MiniPlayer";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayerControls } from "@/contexts/PlayerContext";
import { useTheme } from "@/hooks/useTheme";
import type { Theme } from "@/constants/theme";
import { fetchPendingAlbumInviteCount, fetchSharedAlbumActivity } from "@/lib/albums";
import { MiniPlayerAccessory } from "@/components/MiniPlayerAccessory";
import { useJournalSelecting } from "@/lib/journalSelecting";

// New moments in shared albums plus friends' invites waiting in Albums →
// Shared: one dot, never a count.
async function fetchAlbumsBadgeCount(userId: string): Promise<number> {
  const [albums, invites] = await Promise.all([
    fetchSharedAlbumActivity(userId),
    fetchPendingAlbumInviteCount(userId).catch(() => 0),
  ]);
  return albums.reduce((sum, c) => sum + c.newMomentCount, 0) + invites;
}

const IOS_MAJOR = Platform.OS === "ios" ? parseInt(String(Platform.Version), 10) : 0;
// The bottom accessory (and the glass bar) are iOS 26+. Before that the tab
// bar is the classic one, and the mini player floats just above it.
const HAS_ACCESSORY = IOS_MAJOR >= 26;
// Android's Material bar (labels on) is 80dp tall, plus the navigation bar.
const CLASSIC_TAB_BAR = Platform.OS === "android" ? 80 : 49;

// Tabs (build 22, "the frame"): the system tab bar, so iOS 26 draws it in
// Liquid Glass and shrinks it on scroll; the mini player in its bottom
// accessory (where Apple Music's sits); capture as the separate circle at the
// trailing end, the slot iOS gives a search tab: a disabled tab whose tap
// opens /create (app/(tabs)/capture.tsx is only the route it needs).
// Journal | Albums | Rediscover; You stays a pushed screen from the avatar.
// Android draws `md` (Material Symbols, rendered by expo-symbols): SF Symbols
// are iOS only, and without it the Android bar has no icons.
export default function TabLayout() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuth();
  // Controls only: the progress context changes every playback tick, and
  // re-rendering the whole tab tree with it cost every tab a render per tick.
  const { currentSong } = usePlayerControls();
  const { data: albumsBadge = 0 } = useQuery({
    queryKey: ["collectionsBadge", user?.id],
    queryFn: () => fetchAlbumsBadgeCount(user!.id),
    enabled: !!user,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const insets = useSafeAreaInsets();
  const router = useRouter();
  const openCapture = () => {
    router.navigate("/");
    router.push("/create");
  };
  // Select mode's bar has the bottom to itself (lib/journalSelecting.ts).
  const journalSelecting = useJournalSelecting();
  // Android's Material bar defaults to the wallpaper's dynamic colors
  // (lavender): give it the paper, ink and hairline fill instead. iOS keeps
  // the system bar exactly as it was (these props would restyle it there).
  const androidBar =
    Platform.OS === "android"
      ? {
          backgroundColor: theme.colors.tabBar,
          indicatorColor: theme.colors.fillPressed,
          rippleColor: theme.colors.fill,
          iconColor: { default: theme.colors.tabBarInactive, selected: theme.colors.tabBarActive },
          badgeBackgroundColor: theme.colors.accent,
          labelVisibilityMode: "labeled" as const,
          labelStyle: {
            default: { fontFamily: theme.fonts.bodyMedium, fontSize: theme.fontSize.xs, color: theme.colors.tabBarInactive },
            selected: { fontFamily: theme.fonts.bodyMedium, fontSize: theme.fontSize.xs, color: theme.colors.tabBarActive },
          },
        }
      : null;
  return (
    <View style={styles.root}>
    <NativeTabs
      tintColor={theme.colors.text}
      minimizeBehavior="onScrollDown"
      hidden={journalSelecting}
      labelStyle={{ fontFamily: theme.fonts.bodyMedium, fontSize: 10 }}
      {...androidBar}
    >
      {currentSong && HAS_ACCESSORY ? (
        <NativeTabs.BottomAccessory>
          <MiniPlayerAccessory />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger name="index" testID="tab-journal">
        <NativeTabs.Trigger.Icon
          sf={IOS_MAJOR >= 17 ? { default: "book.pages", selected: "book.pages.fill" } : { default: "book.closed", selected: "book.closed.fill" }}
          md="auto_stories"
        />
        <NativeTabs.Trigger.Label>Journal</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="albums" testID="tab-albums">
        <NativeTabs.Trigger.Icon sf={{ default: "rectangle.stack", selected: "rectangle.stack.fill" }} md="photo_library" />
        <NativeTabs.Trigger.Label>Albums</NativeTabs.Trigger.Label>
        {albumsBadge > 0 ? <NativeTabs.Trigger.Badge> </NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="reflections" testID="tab-rediscover">
        <NativeTabs.Trigger.Icon sf="memories" md="history" />
        <NativeTabs.Trigger.Label>Rediscover</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger
        name="capture"
        // The search slot is iOS's; Android has no such tab role and logs
        // "Unsupported Role value: search" for it.
        role={Platform.OS === "ios" ? "search" : undefined}
        testID="tab-create"
        accessibilityLabel="Capture a song"
        // Never selected: iOS refuses a disabled tab but still reports the
        // tap (isPrevented), so the + can't become "the selected tab" and get
        // out of step with the router; the tap opens capture over the Journal.
        disabled
        listeners={{ tabPress: openCapture }}
      >
        <NativeTabs.Trigger.Icon sf="plus" md="add" />
        <NativeTabs.Trigger.Label>Capture</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
    {/* DESIGN.md's hairline above the tab bar. Android's Material bar has no
        border of its own, so it's drawn on its top edge here; iOS's bar
        draws its own (or none, in Liquid Glass). */}
    {Platform.OS === "android" && !journalSelecting ? (
      <View
        pointerEvents="none"
        style={[styles.androidBarRule, { bottom: insets.bottom + CLASSIC_TAB_BAR }]}
      />
    ) : null}
    {!HAS_ACCESSORY && currentSong ? (
      <View pointerEvents="box-none" style={[styles.classicPlayer, { bottom: insets.bottom + CLASSIC_TAB_BAR }]}>
        <MiniPlayer />
      </View>
    ) : null}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    root: { flex: 1 },
    classicPlayer: { position: "absolute", left: 0, right: 0 },
    androidBarRule: {
      position: "absolute",
      left: 0,
      right: 0,
      height: StyleSheet.hairlineWidth,
      backgroundColor: theme.colors.tabBarBorder,
    },
  });
}
