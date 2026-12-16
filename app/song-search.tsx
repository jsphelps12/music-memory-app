import { useEffect, useMemo, useRef, useState } from "react";
import { usePostHog } from "posthog-react-native";
import {
  KeyboardAvoidingView,
  View,
  Text,
  FlatList,
  TouchableOpacity,
  ActivityIndicator,
  StyleSheet,
} from "react-native";
import { AppImage } from "@/components/AppImage";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Button } from "@/components/Button";
import { TextField } from "@/components/TextField";
import { Icon } from "@/components/Icon";
import * as Haptics from "expo-haptics";
import { useRouter, useLocalSearchParams } from "expo-router";
import { getProvider } from "@/lib/providers";
import { searchItunes, artworkUrlAtSize } from "@/lib/itunes";
import { rankSongResults } from "@/lib/musicSearch";
import { ErrorBanner } from "@/components/ErrorBanner";
import { spotifyFailureOf, spotifySearchFallbackNotice } from "@/lib/providers/spotifyErrors";
import { emitSongSelected } from "@/lib/songEvents";
import { useAuth } from "@/contexts/AuthContext";
import { usePlayerControls } from "@/contexts/PlayerContext";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { ArtworkPlaceholder } from "@/components/ArtworkPlaceholder";
import type { Song } from "@/types";
import { useListeningService } from "@/hooks/useListeningService";
import { asksForMusicAccess } from "@/lib/listeningService";

export default function SongSearchScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  // Paper on the warm-ink preview badge, in either theme.
  const overArtworkInk = theme.isDark ? theme.colors.text : theme.colors.background;
  const posthog = usePostHog();
  // `query`: start with a search already typed (Android's now playing, when
  // the playing song couldn't be matched for sure).
  const { photos, query: initialQuery } = useLocalSearchParams<{ photos?: string; query?: string }>();
  const { preferredProvider } = useAuth();
  const provider = getProvider(preferredProvider);
  const listening = useListeningService();
  // Only an Apple Music listener is asked for Music access (1.5); everyone
  // else searches the open catalog with no prompt (lib/listeningService.ts).
  const asksAccess = asksForMusicAccess(listening.service);
  const [query, setQuery] = useState(initialQuery ?? "");
  const [results, setResults] = useState<Song[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  // Set when Spotify search failed and iTunes results are shown instead.
  const [fallbackNotice, setFallbackNotice] = useState("");
  // No Apple Music access (the person said no, or never uses Apple Music):
  // search the iTunes catalog instead, which needs no permission. Same songs
  // and ids, so the moment is no different. This used to be a full-screen
  // "Music access is required" dead end, and half the people who opened
  // search never typed (retention diagnosis, 2026-12-08).
  // Until the stored answer is read, search iTunes too: never MusicKit (which
  // can ask for access) for someone who may not listen on Apple Music.
  const [itunesOnly, setItunesOnly] = useState(preferredProvider !== "spotify" && (!listening.loaded || !asksAccess));
  const [retryKey, setRetryKey] = useState(0);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Controls only: this screen draws no progress, and with it the whole
  // screen re-rendered on every playback tick.
  const player = usePlayerControls();
  const stopPlayback = player.stop;
  const [previewLoadingId, setPreviewLoadingId] = useState<string | null>(null);
  const [previewUnavailable, setPreviewUnavailable] = useState<Record<string, boolean>>({});
  // Preview URLs are fetched per song on first tap; cache so replays are instant.
  const previewUrlCache = useRef(new Map<string, string | null>());
  // Only tear down playback we started — entering and cancelling out of this
  // screen must not kill full playback the user had going beforehand.
  const startedPreviewRef = useRef(false);

  useEffect(() => {
    return () => {
      if (startedPreviewRef.current) void stopPlayback();
    };
  }, [stopPlayback]);

  async function handlePreviewPress(song: Song) {
    if (player.isPreview && player.currentSong?.id === song.id) {
      if (player.isPlaying) player.pause();
      else player.resume();
      return;
    }
    if (previewUnavailable[song.id] || previewLoadingId) return;

    Haptics.selectionAsync();
    setPreviewLoadingId(song.id);
    try {
      let url = previewUrlCache.current.get(song.id);
      if (url === undefined) {
        // By the song's provider, not the user's: fallback results are
        // Apple Music songs even for a Spotify user.
        url = await getProvider(song.provider).fetchPreviewUrl(song);
        previewUrlCache.current.set(song.id, url);
      }
      if (!url) {
        setPreviewUnavailable((prev) => ({ ...prev, [song.id]: true }));
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
        return;
      }
      startedPreviewRef.current = true;
      await player.playPreview(song, url);
      posthog.capture("song_preview_played", { provider: song.provider });
    } finally {
      setPreviewLoadingId(null);
    }
  }

  useEffect(() => {
    // The full-screen "Music access" gate below is about Apple Music
    // permission. Spotify has no equivalent: its failures surface per search,
    // with fallback results, so a lapsed Spotify session never dead-ends here
    // on a screen telling the user to fix an Apple setting.
    if (preferredProvider === "spotify") {
      setItunesOnly(false);
      return;
    }
    // Wait for the stored answer before deciding whether to ask.
    if (!listening.loaded) return;
    if (!asksAccess) {
      setItunesOnly(true);
      return;
    }
    // A refusal can come back as false or as a thrown error; both search
    // iTunes and both are recorded.
    const answer = (granted: boolean) => {
      setItunesOnly(!granted);
      posthog.capture("music_access_result", { granted, where: "song_search" });
    };
    provider
      .isAvailable()
      .then(answer)
      .catch(() => answer(false));
    // posthog and provider are stable for a given preferredProvider.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [preferredProvider, listening.loaded, asksAccess]);

  useEffect(() => {
    if (timerRef.current) clearTimeout(timerRef.current);

    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      setLoading(false);
      setError("");
      return;
    }

    setLoading(true);
    setError("");
    // A response that lands after the query changed (or the screen closed)
    // belongs to an older search: drop it, or it would replace the newer
    // results and clear the spinner while the current request is in flight.
    let stale = false;
    timerRef.current = setTimeout(async () => {
      try {
        const songs = itunesOnly
          ? rankSongResults(trimmed, await searchItunes(trimmed))
          : await provider.search(trimmed);
        if (stale) return;
        setResults(songs);
        setFallbackNotice("");
        posthog.capture("song_searched", {
          query_length: trimmed.length,
          result_count: songs.length,
          provider: preferredProvider,
          catalog: itunesOnly ? "itunes" : preferredProvider,
        });
      } catch (e) {
        // Spotify failing must not stop someone capturing a moment: answer
        // from iTunes (no auth needed) and say why.
        if (preferredProvider === "spotify") {
          const reason = spotifyFailureOf(e);
          try {
            const songs = await searchItunes(trimmed);
            if (stale) return;
            setResults(songs);
            setFallbackNotice(spotifySearchFallbackNotice(reason));
            posthog.capture("song_search_fallback", { reason, result_count: songs.length });
            return;
          } catch {
            // fall through to the error state
          }
        } else if (!itunesOnly) {
          // Apple Music search failing (access withdrawn, a MusicKit error)
          // answers from iTunes too, without a notice: same catalog.
          try {
            const songs = await searchItunes(trimmed);
            if (stale) return;
            setResults(songs);
            posthog.capture("song_search_fallback", { reason: "apple_music_error", result_count: songs.length });
            return;
          } catch {
            // fall through to the error state
          }
        }
        if (stale) return;
        setResults([]);
        setError("Something went wrong. Try again.");
      } finally {
        if (!stale) setLoading(false);
      }
    }, 300);

    return () => {
      stale = true;
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [query, retryKey, preferredProvider, itunesOnly]);

  function handleSelect(song: Song) {
    if (startedPreviewRef.current) {
      startedPreviewRef.current = false;
      void player.stop();
    }
    Haptics.selectionAsync();
    posthog.capture("song_selected", { song_title: song.title, song_artist: song.artistName });
    emitSongSelected(song);
    router.back();
  }

  return (
    // The results end where the keyboard starts.
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      {/* IOS search: the field and Cancel on one row. */}
      <View style={[styles.searchRow, { paddingTop: insets.top + 8 }]}>
        <TextField
          testID="song-search-input"
          icon="search"
          containerStyle={styles.searchFieldRow}
          shape="search"
          placeholder="Search for a song"
          accessibilityLabel="Search for a song"
          // Uncontrolled on purpose: no `value` prop. Nothing ever sets this
          // text except typing, and a controlled input lets a stale value from a
          // busy JS thread (re-rendering results mid-word) overwrite keystrokes
          // native already accepted. E2E typed "Bohemian Rhapsody" and got
          // "Bdy" and "Bohemian Rhapysod". Native owns the text; we only listen.
          // A `query` param only seeds it.
          defaultValue={initialQuery}
          onChangeText={setQuery}
          autoFocus
          autoCorrect={false}
          autoCapitalize="words"
          returnKeyType="search"
        />
        <Button label="Cancel" variant="text" size="pill" onPress={() => router.back()} />
      </View>

      {!!fallbackNotice && (
        <ErrorBanner message={fallbackNotice} onDismiss={() => setFallbackNotice("")} />
      )}

      {loading ? (
        <View style={styles.topState}>
          <ActivityIndicator color={theme.colors.textSecondary} />
        </View>
      ) : error ? (
        <View style={styles.centered}>
          <Text style={styles.errorText}>{error}</Text>
          <Button
            label="Try again"
            onPress={() => setRetryKey((k) => k + 1)}
            fullWidth={false}
            align="center"
            style={styles.centeredButton}
          />
        </View>
      ) : results.length === 0 && query.trim().length >= 2 ? (
        <View style={styles.topState}>
          <Text style={styles.emptyText}>No results for "{query.trim()}"</Text>
          <Text style={styles.emptySubtext}>Try a different search</Text>
        </View>
      ) : results.length === 0 ? (
        null
      ) : (
        <FlatList
          data={results}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          renderItem={({ item, index }) => (
            <TouchableOpacity
              // Indexed so the E2E flow can tap the first result deterministically
              // without depending on which song the Apple Music catalog returns.
              testID={`song-search-result-${index}`}
              style={[styles.row, index === 0 && styles.rowTop]}
              onPress={() => handleSelect(item)}
              activeOpacity={0.7}
            >
              <TouchableOpacity
                testID={`song-search-preview-${index}`}
                onPress={() => handlePreviewPress(item)}
                activeOpacity={0.7}
                disabled={!!previewUnavailable[item.id]}
              >
                {item.artworkUrl ? (
                  <AppImage
                    source={{ uri: artworkUrlAtSize(item.artworkUrl, 160) }}
                    style={index === 0 ? styles.artworkTop : styles.artwork}
                  />
                ) : (
                  <ArtworkPlaceholder style={index === 0 ? styles.artworkTop : styles.artwork} />
                )}
                {previewUnavailable[item.id] ||
                !(previewLoadingId === item.id || (player.isPreview && player.currentSong?.id === item.id)) ? null : (
                  <View style={styles.previewBadge}>
                    {previewLoadingId === item.id ? (
                      <ActivityIndicator size={10} color={overArtworkInk} />
                    ) : (
                      <Icon
                        name={
                          player.isPreview &&
                          player.currentSong?.id === item.id &&
                          player.isPlaying
                            ? "pause"
                            : "play"
                        }
                        size={11}
                        color={overArtworkInk}
                      />
                    )}
                  </View>
                )}
              </TouchableOpacity>
              <View style={styles.songInfo}>
                {index === 0 ? <Text style={styles.topLabel}>Top result</Text> : null}
                <Text style={styles.songTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.songArtist} numberOfLines={1}>
                  {item.artistName}
                </Text>
              </View>
            </TouchableOpacity>
          )}
        />
      )}
    </KeyboardAvoidingView>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    searchField: {
      marginHorizontal: theme.spacing.lg,
      marginBottom: theme.spacing.md,
    },
    searchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: theme.spacing.sm,
      paddingLeft: theme.spacing.lg,
      paddingRight: theme.spacing.sm,
      marginBottom: theme.spacing.md,
    },
    searchFieldRow: {
      flex: 1,
    },
    topState: {
      alignItems: "center",
      paddingTop: theme.spacing["2xl"],
      paddingHorizontal: theme.spacing.xl,
    },
    centered: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      padding: theme.spacing.xl,
    },
    emptyText: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
      textAlign: "center",
    },
    errorText: {
      ...theme.typography.body,
      color: theme.colors.destructive,
      textAlign: "center",
    },
    centeredButton: {
      marginTop: theme.spacing.lg,
    },
    emptySubtext: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      color: theme.colors.textTertiary,
      textAlign: "center",
      marginTop: theme.spacing.sm,
    },
    hintText: {
      ...theme.typography.body,
      color: theme.colors.textTertiary,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      paddingHorizontal: theme.spacing.lg,
      paddingVertical: 10,
    },
    artwork: {
      width: 48,
      height: 48,
      borderRadius: theme.radii.sm,
    },
    rowTop: {
      paddingBottom: theme.spacing.lg,
    },
    artworkTop: {
      width: 80,
      height: 80,
      borderRadius: theme.radii.md,
    },
    topLabel: {
      ...theme.typography.meta,
      color: theme.colors.textSecondary,
      marginBottom: 2,
    },
    // Over artwork, so warm ink rather than a theme surface.
    previewBadge: {
      position: "absolute",
      bottom: 2,
      right: 2,
      width: 18,
      height: 18,
      borderRadius: 9,
      backgroundColor: theme.overImage.badge,
      alignItems: "center",
      justifyContent: "center",
    },
    songInfo: {
      flex: 1,
      marginLeft: theme.spacing.md,
    },
    songTitle: {
      ...theme.typography.bodyStrong,
      color: theme.colors.text,
    },
    songArtist: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      color: theme.colors.textSecondary,
      marginTop: 2,
    },
  });
}
