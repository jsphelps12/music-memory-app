import { useMemo } from "react";
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useQuery } from "@tanstack/react-query";
import * as Haptics from "expo-haptics";
import { AppImage } from "@/components/AppImage";
import { ArtworkPlaceholder } from "@/components/ArtworkPlaceholder";
import { BottomSheet } from "@/components/BottomSheet";
import { IconButton } from "@/components/IconButton";
import { useAuth } from "@/contexts/AuthContext";
import { useIsSongPlaying, usePlayerActions } from "@/contexts/PlayerContext";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { supabase } from "@/lib/supabase";
import { MOMENT_CARD_COLUMNS } from "@/lib/momentColumns";
import { mapRowToMoment } from "@/lib/moments";
import { artworkUrlAtSize } from "@/lib/itunes";
import { monthDay, parseDay } from "@/lib/formatDate";
import { playbackSongId } from "@/lib/playbackStore";
import { partStartSeconds } from "@/lib/songPart";
import type { Moment, Song } from "@/types";

const STALE_TIME = 2 * 60 * 1000;
const ART = 48;

/** What the calendar already knows about a day's moments; the rest is fetched. */
export interface PeekMoment {
  id: string;
  momentDate: string | null;
  songArtworkUrl: string;
  songTitle: string;
  songArtist: string;
}

/** The day's moments in full, in the calendar's order. Throws on failure. */
async function fetchDayMoments(ids: string[]): Promise<Moment[]> {
  const { data, error } = await supabase.from("moments").select(MOMENT_CARD_COLUMNS).in("id", ids);
  if (error) throw error;
  const byId = new Map((data ?? []).map((row) => {
    const m = mapRowToMoment(row);
    return [m.id, m] as const;
  }));
  return ids.map((id) => byId.get(id)).filter((m): m is Moment => !!m);
}

interface Props {
  /** The day's moments; null when closed. */
  moments: PeekMoment[] | null;
  onClose: () => void;
  onClosed?: () => void;
  /** A row was tapped: open that moment (after the sheet has closed). */
  onOpen: (momentId: string) => void;
}

/**
 * A long-press on a calendar day: a quick pick with that day's moments, the
 * cover, the song, the first lines of the words and a play button. Tapping a
 * row opens the moment. (The native context menu only lifts the day itself;
 * a preview of its own would need native code.)
 */
export function DayPeekSheet({ moments, onClose, onClosed, onOpen }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { user } = useAuth();
  const ids = moments?.map((m) => m.id) ?? [];
  const { data, isPending } = useQuery({
    queryKey: ["dayPeek", user?.id, ids.join(",")],
    queryFn: () => fetchDayMoments(ids),
    enabled: !!user && ids.length > 0,
    staleTime: STALE_TIME,
  });
  const full = new Map((data ?? []).map((m) => [m.id, m]));
  const date = moments?.[0]?.momentDate;

  return (
    <BottomSheet
      visible={!!moments}
      onClose={onClose}
      onClosed={onClosed}
      title={date ? monthDay(parseDay(date), new Date()) : undefined}
    >
      <View style={styles.list}>
        {(moments ?? []).map((m) => (
          <PeekRow key={m.id} peek={m} moment={full.get(m.id) ?? null} loading={isPending} onOpen={onOpen} styles={styles} />
        ))}
      </View>
    </BottomSheet>
  );
}

function PeekRow({
  peek,
  moment,
  loading,
  onOpen,
  styles,
}: {
  peek: PeekMoment;
  moment: Moment | null;
  loading: boolean;
  onOpen: (id: string) => void;
  styles: Styles;
}) {
  const theme = useTheme();
  const player = usePlayerActions();
  const songId = playbackSongId({ spotifyId: moment?.songSpotifyId, appleMusicId: moment?.songAppleMusicId });
  const playing = useIsSongPlaying(songId);
  const canPlay = !!moment && !!(moment.songPreviewUrl || moment.songAppleMusicId || moment.songSpotifyId);

  const play = () => {
    if (!moment) return;
    Haptics.selectionAsync();
    if (playing) {
      player.pause();
      return;
    }
    const song: Song = {
      id: moment.songSpotifyId ?? moment.songAppleMusicId ?? "",
      title: moment.songTitle,
      artistName: moment.songArtist,
      albumName: moment.songAlbumName,
      artworkUrl: moment.songArtworkUrl ?? "",
      provider: moment.songProvider ?? "apple_music",
      appleMusicId: moment.songAppleMusicId ?? null,
      spotifyId: moment.songSpotifyId ?? null,
      durationMs: 0,
    };
    void player.playFull(song, moment.songPreviewUrl || undefined, partStartSeconds(moment.songPartMs));
  };

  const words = moment?.reflectionText?.trim();

  return (
    <TouchableOpacity
      style={styles.row}
      onPress={() => onOpen(peek.id)}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${peek.songTitle}, ${peek.songArtist}`}
      accessibilityHint="Opens the moment"
    >
      {peek.songArtworkUrl ? (
        <AppImage source={{ uri: artworkUrlAtSize(peek.songArtworkUrl, ART * 3) }} style={styles.art} contentFit="cover" />
      ) : (
        <ArtworkPlaceholder style={styles.art} />
      )}
      <View style={styles.text}>
        <Text style={styles.title} numberOfLines={1}>
          {peek.songTitle}
        </Text>
        <Text style={styles.artist} numberOfLines={1}>
          {peek.songArtist}
        </Text>
        {words ? (
          <Text style={styles.words} numberOfLines={2}>
            {words}
          </Text>
        ) : loading && !moment ? (
          <ActivityIndicator style={styles.wordsSpinner} size="small" color={theme.colors.textSecondary} />
        ) : null}
      </View>
      {canPlay ? (
        <IconButton
          name={playing ? "pause" : "play"}
          size={20}
          variant="filled"
          onPress={play}
          accessibilityLabel={playing ? "Pause" : "Play"}
        />
      ) : null}
    </TouchableOpacity>
  );
}

type Styles = ReturnType<typeof createStyles>;

function createStyles(theme: Theme) {
  return StyleSheet.create({
    list: {
      paddingHorizontal: theme.spacing.xl,
      paddingBottom: theme.spacing.sm,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.md,
      paddingVertical: theme.spacing.sm,
    },
    art: {
      width: ART,
      height: ART,
      borderRadius: theme.radii.sm,
    },
    text: {
      flex: 1,
    },
    title: {
      fontFamily: theme.fonts.bodySemibold,
      fontSize: theme.fontSize.sm,
      color: theme.colors.text,
    },
    artist: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
      marginTop: 1,
    },
    // What they wrote, in the reading face.
    words: {
      fontFamily: theme.fonts.reading,
      fontSize: theme.fontSize.sm,
      lineHeight: 19,
      color: theme.colors.text,
      marginTop: theme.spacing.xs,
    },
    wordsSpinner: {
      alignSelf: "flex-start",
      marginTop: theme.spacing.xs,
    },
  });
}
