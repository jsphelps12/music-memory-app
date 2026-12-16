import { useCallback, useMemo, useRef } from "react";
import { useCoverColor } from "@/hooks/useCoverColors";
import { progressColor } from "@/lib/coverColor";
import { View, Text, TouchableOpacity, StyleSheet, PanResponder } from "react-native";
import { AppImage } from "@/components/AppImage";
import { ArtLight } from "@/components/ArtLight";
import { Icon } from "@/components/Icon";
import { usePlayer } from "@/contexts/PlayerContext";
import { useTheme } from "@/hooks/useTheme";
import { useArtLightStrength } from "@/hooks/useArtLightStrength";
import { songTime } from "@/lib/formatDate";
import { artworkUrlAtSize } from "@/lib/itunes";
import { Theme } from "@/constants/theme";

// 40pt artwork at 3x; songs carry the 600px detail image.
const ARTWORK_PX = 120;
// Night, not pure black, for the float shadow in both themes.

export function MiniPlayer() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const { currentSong, isPlaying, isPreview, playbackTime, playbackDuration, pause, resume, stop, seekTo } = usePlayer();
  const lightStrength = useArtLightStrength(currentSong?.artworkUrl, "mini", !isPlaying);
  // The progress line in the song's colour, visible on its track (lib/coverColor.ts).
  const lineColor = progressColor(useCoverColor(currentSong?.artworkUrl)?.primary, theme.colors.divider);
  const barWidthRef = useRef(1);
  const playbackDurationRef = useRef(playbackDuration);
  playbackDurationRef.current = playbackDuration;
  const seekToRef = useRef(seekTo);
  seekToRef.current = seekTo;

  // True once the drag has committed to scrubbing. Until then the responder is
  // held loosely: a parent can take it back, and nothing has been seeked.
  const scrubbingRef = useRef(false);

  const seekToTouch = useCallback((locationX: number) => {
    const ratio = Math.max(0, Math.min(1, locationX / barWidthRef.current));
    seekToRef.current(ratio * playbackDurationRef.current);
  }, []);

  // The track is a 28pt band around a 3px bar, so a finger lands in it easily
  // by accident. Granting the responder is fine; seeking on the grant is not —
  // that made merely touching down jump playback, and would hijack any drag
  // that was only passing through on its way to scrolling a parent list. The
  // seek is deferred until the drag proves horizontal, or until a lift proves
  // it was a tap.
  const panResponder = useRef(PanResponder.create({
    onStartShouldSetPanResponder: () => playbackDurationRef.current > 0,
    onPanResponderTerminationRequest: () => !scrubbingRef.current,
    onPanResponderGrant: () => { scrubbingRef.current = false; },
    onPanResponderMove: (e, g) => {
      if (!scrubbingRef.current) {
        if (Math.abs(g.dx) <= 12 || Math.abs(g.dx) <= Math.abs(g.dy)) return;
        scrubbingRef.current = true;
      }
      seekToTouch(e.nativeEvent.locationX);
    },
    onPanResponderRelease: (e, g) => {
      // A lift that never became a scrub is a tap-to-seek.
      if (!scrubbingRef.current && Math.abs(g.dx) < 10 && Math.abs(g.dy) < 10) {
        seekToTouch(e.nativeEvent.locationX);
      }
      scrubbingRef.current = false;
    },
    onPanResponderTerminate: () => { scrubbingRef.current = false; },
  })).current;

  if (!currentSong) return null;

  const fillPct = playbackDuration > 0 ? Math.min(100, (playbackTime / playbackDuration) * 100) : 0;

  return (
    // Phase 1: a floating card above the tab bar, not a full-width band.
    <View style={styles.card}>
      {/* The playing song's cover lights the card (lib/artLight.ts). */}
      {currentSong.artworkUrl ? (
        <View style={styles.lightClip}>
          <ArtLight uri={currentSong.artworkUrl} strength={lightStrength} surface={theme.colors.elevated} fadeEdges={false} />
        </View>
      ) : null}
      <View style={styles.mainRow}>
        {currentSong.artworkUrl ? (
          <AppImage source={{ uri: artworkUrlAtSize(currentSong.artworkUrl, ARTWORK_PX) }} style={styles.artwork} contentFit="cover" />
        ) : (
          <View style={[styles.artwork, styles.artworkEmpty]} />
        )}
        <View style={styles.info}>
          <Text style={styles.title} numberOfLines={1}>
            {currentSong.title}
          </Text>
          <View style={styles.artistRow}>
            <Text style={styles.artist} numberOfLines={1}>
              {currentSong.artistName}
            </Text>
            {isPreview && <Text style={styles.previewBadge}>Preview</Text>}
          </View>
        </View>
        <TouchableOpacity
          onPress={isPlaying ? pause : resume}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? "Pause" : "Play"}
        >
          <Icon name={isPlaying ? "pause" : "play"} size={22} color={theme.colors.text} />
        </TouchableOpacity>
        <TouchableOpacity
          onPress={stop}
          style={styles.btn}
          accessibilityRole="button"
          accessibilityLabel="Stop"
        >
          <Icon name="close" size={20} color={theme.colors.textSecondary} />
        </TouchableOpacity>
      </View>
      {playbackDuration > 0 && (
        <View style={styles.scrubRow}>
          <Text style={styles.time}>{songTime(playbackTime * 1000)}</Text>
          <View
            style={styles.trackWrapper}
            onLayout={(e) => { barWidthRef.current = e.nativeEvent.layout.width; }}
            {...panResponder.panHandlers}
          >
            <View style={styles.track}>
              <View style={[styles.fill, lineColor ? { backgroundColor: lineColor } : null, { width: `${fillPct}%` }]} />
            </View>
          </View>
          <Text style={styles.time}>{songTime(playbackDuration * 1000)}</Text>
        </View>
      )}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    // A raised surface that floats over the page, so it keeps a soft shadow
    // (DESIGN.md: shadow is for things that float).
    card: {
      marginHorizontal: 10,
      marginBottom: theme.spacing.sm,
      borderRadius: theme.radii.button,
      backgroundColor: theme.colors.elevated,
      ...theme.shadows.float,
    },
    lightClip: {
      position: "absolute", top: 0, left: 0, right: 0, bottom: 0,
      borderRadius: theme.radii.button,
      overflow: "hidden",
    },
    mainRow: {
      height: 60,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: 10,
      paddingRight: 4,
      gap: 12,
    },
    artwork: {
      width: 40,
      height: 40,
      borderRadius: 6,
    },
    artworkEmpty: {
      backgroundColor: theme.colors.artworkPlaceholder,
    },
    info: {
      flex: 1,
      minWidth: 0,
    },
    title: {
      ...theme.typography.bodyStrong,
      fontSize: theme.fontSize.sm,
      lineHeight: 19,
      color: theme.colors.text,
    },
    artistRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    artist: {
      ...theme.typography.meta,
      flexShrink: 1,
      color: theme.colors.textSecondary,
      marginTop: 1,
    },
    // A quiet Meta word, not an upper-case tracked badge.
    previewBadge: {
      ...theme.typography.meta,
      color: theme.colors.textTertiary,
      marginTop: 1,
    },
    btn: {
      width: 44,
      height: 44,
      alignItems: "center",
      justifyContent: "center",
    },
    scrubRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: 12,
      paddingBottom: 6,
      marginTop: -6,
      gap: 8,
    },
    trackWrapper: {
      flex: 1,
      height: 24,
      justifyContent: "center",
    },
    track: {
      height: 3,
      borderRadius: 2,
      overflow: "hidden",
      backgroundColor: theme.colors.divider,
    },
    fill: {
      height: 3,
      borderRadius: 2,
      backgroundColor: theme.colors.text,
    },
    time: {
      ...theme.typography.meta,
      fontSize: 11,
      lineHeight: 14,
      color: theme.colors.textSecondary,
      minWidth: 30,
    },
  });
}
