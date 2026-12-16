import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePostHog } from "posthog-react-native";
import { View, Text, Pressable, TouchableOpacity, ActivityIndicator, StyleSheet, Platform } from "react-native";
import { AppImage } from "@/components/AppImage";
import { SongArtLight } from "@/components/ArtLight";
import * as Haptics from "expo-haptics";
import { Icon } from "@/components/Icon";
import { Button } from "@/components/Button";
import { SongMatchSheet } from "@/components/SongMatchSheet";
import { useMediaSessionNowPlaying } from "@/hooks/useMediaSessionNowPlaying";
import { useRouter } from "expo-router";
import { getNowPlaying, onNowPlayingChange } from "@/lib/now-playing";
import { getProvider } from "@/lib/providers";
import { identifyAudio, isIdentifyAvailable, stopShazamListening } from "@/modules/shazam-kit";
import { applyAppPlaybackMode } from "@/lib/audioMode";
import { usePlayerActions } from "@/contexts/PlayerContext";
import { onSongSelected } from "@/lib/songEvents";
import { lookupItunesSong } from "@/lib/itunes";
import { persistableArtworkUrl } from "@/lib/momentRow";
import type { SongPick } from "@/lib/captureSource";
import { ArtworkPlaceholder } from "@/components/ArtworkPlaceholder";
import { Song } from "@/types";
import { useTheme } from "@/hooks/useTheme";
import { useAuth } from "@/contexts/AuthContext";
import { useListeningService } from "@/hooks/useListeningService";
import { asksForMusicAccess } from "@/lib/listeningService";
import { Theme } from "@/constants/theme";

interface SongPickerSectionProps {
  song: Song | null;
  /** `pick`: how the song was chosen here, for the moment's capture_source. */
  onChange: (song: Song, pick: SongPick) => void;
  photos?: string[];
  /**
   * Pick up whatever the system player is playing when no song is chosen yet.
   * Off when another source is about to supply the song (share-intent
   * candidates), so the two can't race.
   */
  suggestNowPlaying?: boolean;
  /**
   * Android: offer Notification access, which is what lets the picker see
   * other apps' players, while the picker is empty (capture only, not
   * onboarding).
   */
  offerNowPlayingAccess?: boolean;
  /** Start listening on mount (the widget's Identify tile and control). */
  autoIdentify?: boolean;
  /**
   * The chosen song's cover lights the block (capture only; DESIGN.md, The
   * Cover Light Rule). Assumes capture's gutters (styles.light).
   */
  lit?: boolean;
}

// ShazamKit is iOS only: elsewhere there's no Identify button to offer.
const CAN_IDENTIFY = isIdentifyAvailable();

export function SongPickerSection({
  song,
  onChange,
  photos = [],
  suggestNowPlaying = true,
  offerNowPlayingAccess = false,
  autoIdentify = false,
  lit = false,
}: SongPickerSectionProps) {
  const router = useRouter();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const posthog = usePostHog();
  const { preferredProvider } = useAuth();
  const { getCurrentSong, stop: stopPlayback } = usePlayerActions();
  const listening = useListeningService();

  // The song we filled in from the system player, so the header can say
  // "Playing now" until the user picks something else.
  const [fromNowPlaying, setFromNowPlaying] = useState<Song | null>(null);
  // Android: the player it came from ("Spotify"), for "Playing now in Spotify".
  const [nowPlayingSource, setNowPlayingSource] = useState<string | null>(null);
  const [isShazaming, setIsShazaming] = useState(false);
  const [shazamError, setShazamError] = useState("");
  const songRef = useRef(song);
  songRef.current = song;

  useEffect(() => onSongSelected((s) => onChange(s, "search")), [onChange]);

  // A song chosen any other way makes an earlier Identify failure moot.
  useEffect(() => {
    if (song) setShazamError("");
  }, [song]);

  // Phase 1 (2026-10): the playing song is the default, not a banner to
  // accept. It only fills an empty picker and stops listening once a song is
  // set, so the track changing mid-entry never swaps the song under the user.
  const applyNowPlaying = useCallback(async (nowPlaying: Song) => {
    onChange(nowPlaying, "now_playing");
    setFromNowPlaying(nowPlaying);
    // Artwork from the system player can be the image itself (a data: URI
    // from older binaries) rather than a link; swap in the catalog URL, which
    // is what gets saved and shared.
    const needsArtwork = !persistableArtworkUrl(nowPlaying.artworkUrl);
    if (nowPlaying.appleMusicId && !needsArtwork) return;
    try {
      let match: Song | null | undefined;
      if (nowPlaying.appleMusicId) {
        match = await lookupItunesSong(nowPlaying.appleMusicId);
      } else {
        // The system player sometimes reports a track without a catalog id;
        // look it up so the preview and the Apple Music link work.
        const query = [nowPlaying.title, nowPlaying.artistName].filter(Boolean).join(" ");
        const results = await getProvider('apple_music').search(query);
        match = results.find((r) => r.title.toLowerCase() === nowPlaying.title.toLowerCase());
      }
      if (match && songRef.current === nowPlaying) {
        const resolved = {
          ...nowPlaying,
          appleMusicId: nowPlaying.appleMusicId ?? match.appleMusicId,
          durationMs: match.durationMs || nowPlaying.durationMs,
          artworkUrl: needsArtwork ? match.artworkUrl : nowPlaying.artworkUrl,
        };
        onChange(resolved, "now_playing");
        setFromNowPlaying(resolved);
      }
    } catch {}
  }, [onChange]);

  useEffect(() => {
    // MPMusicPlayerController only reflects Apple Music system player, and
    // someone who listens elsewhere isn't asked for Music access (1.5).
    if (song || !suggestNowPlaying || preferredProvider !== 'apple_music' || !listening.loaded || !asksForMusicAccess(listening.service)) return;

    let cancelled = false;
    const use = (nowPlaying: Song | null) => {
      if (!cancelled && nowPlaying && !songRef.current) applyNowPlaying(nowPlaying);
    };
    getNowPlaying().then(use);
    const subscription = onNowPlayingChange(use);

    return () => {
      cancelled = true;
      subscription.remove();
    };
  }, [song, suggestNowPlaying, preferredProvider, applyNowPlaying, listening.loaded, listening.service]);

  // Android (modules/media-sessions): any app's player, not just Apple
  // Music, so no listening-service gate. Same rule as above: it fills an
  // empty picker only, and only with a sure catalog match; an unsure one is
  // offered below the song row instead.
  const android = useMediaSessionNowPlaying(Platform.OS === "android" && suggestNowPlaying && !song);
  const androidMatch = android.playing?.match;
  useEffect(() => {
    if (androidMatch?.kind !== "match" || songRef.current) return;
    setNowPlayingSource(android.playing?.source ?? null);
    void applyNowPlaying(androidMatch.song);
  }, [androidMatch, android.playing?.source, applyNowPlaying]);
  // The close songs offered for what's playing, kept while the sheet is up
  // (picking one fills the picker, which stops the watching above).
  const [matches, setMatches] = useState<{ candidates: Song[]; query: string; source: string | null } | null>(null);
  const [showMatches, setShowMatches] = useState(false);
  const searchAfterClose = useRef(false);

  const handleIdentify = async () => {
    if (isShazaming) {
      stopShazamListening().catch(() => {});
      setIsShazaming(false);
      return;
    }
    posthog.capture("shazam_used");
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    setIsShazaming(true);
    setShazamError("");
    // Listening takes the audio session for recording, which silences a
    // song playing here while the player would still say it's playing.
    // Stop it first so the two agree.
    if (getCurrentSong()) await stopPlayback();
    try {
      const result = await identifyAudio();
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);

      if (preferredProvider === 'spotify') {
        // Shazam returns Apple Music IDs — cross-search Spotify to find the spotifyId
        try {
          const query = [result.title, result.artist].filter(Boolean).join(" ");
          const results = await getProvider('spotify').search(query);
          const match = results.find((r) => r.title.toLowerCase() === result.title.toLowerCase()) ?? results[0];
          if (match) {
            onChange(match, "identify");
            return;
          }
        } catch {}
      }

      // Asking to identify is the choice, so the match goes straight in;
      // "Different song" is right there if it's wrong.
      onChange(
        {
          id: result.appleMusicId,
          title: result.title,
          artistName: result.artist,
          albumName: "",
          artworkUrl: result.artworkUrl,
          provider: 'apple_music',
          appleMusicId: result.appleMusicId,
          spotifyId: null,
          durationMs: 0,
        },
        "identify"
      );
    } catch (e: any) {
      const code = e?.code ?? "";
      if (code !== "CANCELLED") {
        setShazamError(
          code === "TIMEOUT"
            ? "Couldn't identify the song. Try again."
            : "Microphone error. Check permissions."
        );
      }
    } finally {
      setIsShazaming(false);
      // Listening switches the shared audio session to record-only, and
      // binaries before the native fix don't switch it back, which leaves
      // previews silent. Re-apply the app's playback mode.
      void applyAppPlaybackMode();
    }
  };

  // Once, on mount, and only into an empty picker.
  const autoIdentifyRan = useRef(false);
  useEffect(() => {
    if (!autoIdentify || !CAN_IDENTIFY || autoIdentifyRan.current || songRef.current) return;
    autoIdentifyRan.current = true;
    void handleIdentify();
    // handleIdentify is recreated each render; this is a one-shot.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoIdentify]);

  const goToSongSearch = (query?: string) =>
    router.push({ pathname: "/song-search", params: { photos: JSON.stringify(photos), ...(query ? { query } : {}) } });

  // What's playing elsewhere couldn't be matched for sure: pick from the
  // close songs, or search for it.
  const unsurePlaying =
    !song && androidMatch && androidMatch.kind !== "match" ? { playing: android.playing!, match: androidMatch } : null;
  const findPlaying = () => {
    if (!unsurePlaying) return;
    const { match, playing } = unsurePlaying;
    if (match.kind === "unsure") {
      setMatches({ candidates: match.candidates, query: match.query, source: playing.source });
      setShowMatches(true);
    } else {
      goToSongSearch(match.query);
    }
  };
  const playingLabel = (source: string | null) => (source ? `Playing in ${source}` : "Playing now");

  const isPlayingNow = !!song && song === fromNowPlaying;
  const subtitle = song ? [song.artistName, song.albumName].filter(Boolean).join(" · ") : "";

  return (
    <View>
      {/* The chosen song's own light (DESIGN.md, The Cover Light Rule): from
          the cover, fading out before the divider so the page stays plain.
          Cross-fades on a different song, fades out with none. */}
      {lit ? (
        <View pointerEvents="none" style={styles.light}>
          <SongArtLight uri={song?.artworkUrl} role="capture" surface={theme.colors.background} />
        </View>
      ) : null}
      <View style={styles.headRow}>
        <View style={styles.headMain}>
      {song ? (
            <Pressable
              testID="create-change-song"
              style={({ pressed }) => [styles.songRow, pressed && styles.pressed]}
              onPress={() => goToSongSearch()}
              accessibilityRole="button"
              accessibilityLabel={`${song.title} by ${song.artistName}${isPlayingNow ? ", playing now" : ""}. Change song`}
            >
              {song.artworkUrl ? (
                <AppImage source={{ uri: song.artworkUrl }} style={styles.artwork} />
              ) : (
                <ArtworkPlaceholder style={styles.artwork} />
              )}
              <View style={styles.songInfo}>
                <Text style={styles.songTitle} numberOfLines={2}>{song.title}</Text>
                {/* Listening shows in place of the subtitle, so nothing below moves. */}
                {isShazaming ? (
                  <Text style={styles.songArtist} numberOfLines={1}>Listening…</Text>
                ) : subtitle ? (
                  <Text style={styles.songArtist} numberOfLines={1}>{subtitle}</Text>
                ) : null}
                {/* A quiet meta line, not an eyebrow: the dot is the view's one
                    terracotta signal. */}
                {isPlayingNow ? (
                  <View style={styles.playingRow}>
                    <View style={styles.liveDot} />
                    <Text style={styles.playingText}>{nowPlayingSource ? `Playing now in ${nowPlayingSource}` : "Playing now"}</Text>
                  </View>
                ) : null}
              </View>
            </Pressable>
          ) : (
            <Pressable
              testID="create-select-song"
              style={({ pressed }) => [styles.songRow, pressed && styles.pressed]}
              onPress={() => goToSongSearch()}
              accessibilityRole="button"
              accessibilityLabel="Choose a song"
            >
              <View style={[styles.artwork, styles.emptyArtwork]}>
                <Icon name="musical-notes-outline" size={26} color={theme.colors.textTertiary} />
              </View>
              <View style={styles.songInfo}>
                <Text style={styles.songTitle}>Choose a song</Text>
                <Text style={styles.songArtist}>
                  {isShazaming ? "Listening…" : CAN_IDENTIFY ? "Search, or identify what's playing nearby" : "Search for it"}
                </Text>
              </View>
            </Pressable>
          )}
        </View>
        {/* The song row changes the song;
            Identify is one round button beside it. */}
        {CAN_IDENTIFY ? (
        <TouchableOpacity
          testID="create-identify"
          onPress={handleIdentify}
          style={styles.identify}
          accessibilityRole="button"
          accessibilityLabel={isShazaming ? "Listening. Tap to stop" : "Identify the song playing nearby"}
        >
          {isShazaming ? (
            <ActivityIndicator size="small" color={theme.colors.textSecondary} />
          ) : (
            <Icon name="pulse" size={20} color={theme.colors.text} fixedSize />
          )}
        </TouchableOpacity>
        ) : null}
      </View>


      {shazamError ? <Text style={styles.shazamError}>{shazamError}</Text> : null}

      {unsurePlaying ? (
        <View style={styles.offer} testID="now-playing-unsure">
          <View style={styles.offerText}>
            <View style={styles.playingRow}>
              <View style={styles.liveDot} />
              <Text style={styles.playingText}>{playingLabel(unsurePlaying.playing.source)}</Text>
            </View>
            <Text style={styles.offerTitle} numberOfLines={2}>
              {[unsurePlaying.playing.track.title, unsurePlaying.playing.track.artist].filter(Boolean).join(" · ")}
            </Text>
          </View>
          <Button
            testID="now-playing-find"
            label="Find it"
            variant="secondary"
            size="pill"
            align="center"
            onPress={findPlaying}
            accessibilityHint={unsurePlaying.match.kind === "unsure" ? "Choose the song from close matches" : "Search for the song"}
          />
        </View>
      ) : !song && offerNowPlayingAccess && suggestNowPlaying && android.offerAccess ? (
        <View style={styles.offer} testID="now-playing-access">
          <View style={styles.offerText}>
            <Text style={styles.offerTitle}>See what's playing in Spotify, YouTube Music and other apps</Text>
            <Text style={styles.offerNote}>
              Android calls this Notification access. Soundtracks only looks at what's playing, and it stays on your phone.
            </Text>
            <View style={styles.offerButtons}>
              <Button
                testID="now-playing-allow"
                label="Turn on"
                variant="secondary"
                size="pill"
                onPress={android.openSettings}
                accessibilityHint="Opens Notification access in Settings"
              />
              <Button testID="now-playing-not-now" label="Not now" variant="text" size="pill" tone="secondary" onPress={android.dismissPrompt} />
            </View>
          </View>
        </View>
      ) : null}

      {matches ? (
        <SongMatchSheet
          visible={showMatches}
          onClose={() => setShowMatches(false)}
          note={`We couldn't be sure which song is ${matches.source ? `playing in ${matches.source}` : "playing"}.`}
          candidates={matches.candidates}
          onSelect={(picked) => {
            Haptics.selectionAsync();
            setShowMatches(false);
            setNowPlayingSource(matches.source);
            setFromNowPlaying(picked);
            onChange(picked, "now_playing");
          }}
          onSearch={() => {
            searchAfterClose.current = true;
            setShowMatches(false);
          }}
          onClosed={() => {
            if (!searchAfterClose.current) return;
            searchAfterClose.current = false;
            goToSongSearch(matches.query);
          }}
        />
      ) : null}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    // Out to the screen edges and up to the top of the scroll view, past
    // capture's xl gutter and md top padding (app/create.tsx scrollContent).
    light: {
      position: "absolute",
      top: -theme.spacing.md,
      bottom: 0,
      left: -theme.spacing.xl,
      right: -theme.spacing.xl,
    },
    songRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.md,
    },
    pressed: { opacity: 0.7 },
    artwork: {
      width: 72,
      height: 72,
      borderRadius: theme.radii.sm,
    },
    emptyArtwork: {
      backgroundColor: theme.colors.fill,
      alignItems: "center",
      justifyContent: "center",
    },
    songInfo: {
      flex: 1,
    },
    songTitle: {
      ...theme.typography.title,
      color: theme.colors.text,
    },
    songArtist: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
    playingRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      marginTop: theme.spacing.xs,
    },
    liveDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: theme.colors.accent, // design-lint-ignore: the playing-now dot, this view's one signal
    },
    playingText: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
    },
    headRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.md,
    },
    headMain: {
      flex: 1,
    },
    identify: {
      width: 44,
      height: 44,
      borderRadius: 22,
      backgroundColor: theme.colors.fill,
      alignItems: "center",
      justifyContent: "center",
    },
    // Android: what's playing in another app, unsure; or the access offer.
    offer: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.md,
      marginTop: theme.spacing.lg,
      paddingTop: theme.spacing.md,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: theme.colors.divider,
    },
    offerText: {
      flex: 1,
    },
    offerTitle: {
      ...theme.typography.body,
      color: theme.colors.text,
      marginTop: 2,
    },
    offerNote: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
      marginTop: theme.spacing.xs,
    },
    offerButtons: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.sm,
      marginTop: theme.spacing.md,
    },
    shazamError: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      color: theme.colors.destructive,
      marginTop: theme.spacing.sm,
    },
  });
}
