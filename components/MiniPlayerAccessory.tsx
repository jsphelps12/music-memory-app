import { useMemo } from "react";
import { useCoverColor } from "@/hooks/useCoverColors";
import { progressColor } from "@/lib/coverColor";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { NativeTabs } from "expo-router/native-tabs";
import { AppImage } from "@/components/AppImage";
import { ArtLight } from "@/components/ArtLight";
import { Icon } from "@/components/Icon";
import { usePlayer } from "@/contexts/PlayerContext";
import { useTheme } from "@/hooks/useTheme";
import { useArtLightStrength } from "@/hooks/useArtLightStrength";
import { artworkUrlAtSize } from "@/lib/itunes";
import { Theme } from "@/constants/theme";

// The mini player inside the tab bar's
// bottom accessory (the glass capsule Apple Music uses). The system draws
// the glass; this draws the song on it, lit by its cover. "inline" is the
// smaller form beside a minimized tab bar.
export function MiniPlayerAccessory() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const placement = NativeTabs.BottomAccessory.usePlacement();
  const { currentSong, isPlaying, isPreview, playbackTime, playbackDuration, pause, resume, stop } = usePlayer();
  const lightStrength = useArtLightStrength(currentSong?.artworkUrl, "mini", !isPlaying);
  // The progress line in the song's colour, visible on its track (lib/coverColor.ts).
  const lineColor = progressColor(useCoverColor(currentSong?.artworkUrl)?.primary, theme.colors.divider);
  if (!currentSong) return null;
  const inline = placement === "inline";
  const fill = playbackDuration > 0 ? Math.min(1, playbackTime / playbackDuration) : 0;

  return (
    <View style={styles.root}>
      {currentSong.artworkUrl ? (
        <ArtLight uri={currentSong.artworkUrl} strength={lightStrength * 0.8} surface="transparent" fadeEdges={false} />
      ) : null}
      <View style={styles.row}>
        {currentSong.artworkUrl ? (
          <AppImage
            source={{ uri: artworkUrlAtSize(currentSong.artworkUrl, 96) }}
            style={inline ? styles.artSmall : styles.art}
            contentFit="cover"
          />
        ) : null}
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {currentSong.title}
          </Text>
          {inline ? null : (
            <Text style={styles.artist} numberOfLines={1}>
              {currentSong.artistName}
              {isPreview ? "  ·  Preview" : ""}
            </Text>
          )}
        </View>
        <TouchableOpacity
          onPress={isPlaying ? pause : resume}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pause" : "Play"}
        >
          <Icon name={isPlaying ? "pause" : "play"} size={20} color={theme.colors.text} />
        </TouchableOpacity>
        {inline ? null : (
          <TouchableOpacity onPress={stop} style={styles.btn} accessibilityRole="button" accessibilityLabel="Stop">
            <Icon name="close" size={17} color={theme.colors.textSecondary} />
          </TouchableOpacity>
        )}
      </View>
      {inline ? null : (
        <View style={styles.track} pointerEvents="none">
          <View style={[styles.fill, lineColor ? { backgroundColor: lineColor } : null, { width: `${fill * 100}%` }]} />
        </View>
      )}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    root: {
      flex: 1,
      justifyContent: "center",
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: 8,
      paddingRight: 4,
      gap: 10,
    },
    art: {
      width: 32,
      height: 32,
      borderRadius: 7,
    },
    artSmall: {
      width: 26,
      height: 26,
      borderRadius: 6,
    },
    info: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      ...theme.typography.bodyStrong,
      fontSize: 14,
      lineHeight: 17,
      color: theme.colors.text,
    },
    artist: {
      ...theme.typography.meta,
      fontSize: 12,
      lineHeight: 15,
      color: theme.colors.textSecondary,
    },
    btn: {
      width: 38,
      height: 38,
      alignItems: "center",
      justifyContent: "center",
    },
    track: {
      position: "absolute",
      left: 18,
      right: 18,
      bottom: 3,
      height: 2,
      borderRadius: 1,
      backgroundColor: theme.colors.divider,
      overflow: "hidden",
    },
    fill: {
      height: 2,
      backgroundColor: theme.colors.text,
    },
  });
}
