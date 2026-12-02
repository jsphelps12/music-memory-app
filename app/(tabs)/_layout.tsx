import { NativeTabs } from "expo-router/native-tabs";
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

  return (
    <NativeTabs
      tintColor={theme.colors.text}
      minimizeBehavior="onScrollDown"
      labelStyle={{ fontFamily: theme.fonts.bodyMedium, fontSize: 10 }}
    >
      {currentSong ? (
        <NativeTabs.BottomAccessory>
          <MiniPlayerAccessory />
        </NativeTabs.BottomAccessory>
      ) : null}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Icon sf={{ default: "book.pages", selected: "book.pages.fill" }} />
        <NativeTabs.Trigger.Label>Journal</NativeTabs.Trigger.Label>
      </NativeTabs.Trigger>
      <NativeTabs.Trigger name="albums">
        <NativeTabs.Trigger.Icon sf={{ default: "square.stack", selected: "square.stack.fill" }} />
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
  );
}
