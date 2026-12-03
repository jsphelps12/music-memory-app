import { Platform, View, StyleSheet } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { NativeTabs } from "expo-router/native-tabs";
import { MiniPlayer } from "@/components/MiniPlayer";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayer } from "@/contexts/PlayerContext";
import { useTheme } from "@/hooks/useTheme";
import { fetchPendingAlbumInviteCount, fetchSharedAlbumActivity } from "@/lib/albums";
import { MiniPlayerAccessory } from "@/components/MiniPlayerAccessory";
import { DESIGN } from "@/lib/designVariant";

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
const CLASSIC_TAB_BAR = 49;

// DESIGN PROTOTYPE (design/frame): the system tab bar (iOS 26 Liquid Glass),
// the mini player in its bottom accessory, and capture as the separate
// circle at the trailing end (the slot iOS gives a search tab).
export default function TabLayout() {
  const theme = useTheme();
  const { user } = useAuth();
  const { currentSong } = usePlayer();
  const { data: albumsBadge = 0 } = useQuery({
    queryKey: ["collectionsBadge", user?.id],
    queryFn: () => fetchAlbumsBadgeCount(user!.id),
    enabled: !!user,
    staleTime: 60_000,
    refetchInterval: 60_000,
    refetchIntervalInBackground: false,
  });

  const insets = useSafeAreaInsets();
  return (
    <View style={styles.root}>
    <NativeTabs
      tintColor={theme.colors.text}
      minimizeBehavior="onScrollDown"
      labelStyle={{ fontFamily: theme.fonts.bodyMedium, fontSize: 10 }}
    >
      {currentSong && HAS_ACCESSORY ? (
        <NativeTabs.BottomAccessory>
          <MiniPlayerAccessory />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={IOS_MAJOR >= 17 ? { default: "book.pages", selected: "book.pages.fill" } : { default: "book.closed", selected: "book.closed.fill" }} />
        <NativeTabs.Trigger.Label>Journal</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="albums">
        <NativeTabs.Trigger.Icon sf={{ default: "rectangle.stack", selected: "rectangle.stack.fill" }} />
        <NativeTabs.Trigger.Label>Albums</NativeTabs.Trigger.Label>
        {albumsBadge > 0 ? <NativeTabs.Trigger.Badge> </NativeTabs.Trigger.Badge> : null}
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="reflections">
        <NativeTabs.Trigger.Icon sf="memories" />
        <NativeTabs.Trigger.Label>Rediscover</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="capture" role="search" hidden={DESIGN.capture !== "slot"}>
        <NativeTabs.Trigger.Icon sf="plus" />
        <NativeTabs.Trigger.Label>Capture</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
    </NativeTabs>
    {!HAS_ACCESSORY && currentSong ? (
      <View pointerEvents="box-none" style={[styles.classicPlayer, { bottom: insets.bottom + CLASSIC_TAB_BAR }]}>
        <MiniPlayer />
      </View>
    ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  classicPlayer: { position: "absolute", left: 0, right: 0 },
});
