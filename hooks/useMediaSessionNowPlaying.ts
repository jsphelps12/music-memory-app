import { useCallback, useEffect, useRef, useState } from "react";
import { AppState } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  addPlayingTrackListener,
  getPlayingTrack,
  hasMediaAccess,
  isMediaSessionsAvailable,
  openMediaAccessSettings,
  type MediaSessionTrack,
} from "@/modules/media-sessions";
import { matchPlayingTrack, playerName, type NowPlayingMatch } from "@/lib/nowPlayingMatch";
import { searchItunes } from "@/lib/itunes";
import { rankSongResults } from "@/lib/musicSearch";
import type { Song } from "@/types";

/**
 * "Not now" on the Notification access offer in capture. Device-wide, like
 * the access itself: it's about this phone, not the account.
 */
const PROMPT_DISMISSED_KEY = "media_access_prompt_dismissed_v1";

/** unavailable: iOS, or a build without the module. */
export type MediaAccess = "unavailable" | "granted" | "denied";

export interface PlayingNow {
  track: MediaSessionTrack;
  /** "Spotify", "Chrome"…, or null for an app with no name to show. */
  source: string | null;
  /** Null while the catalog search runs. */
  match: NowPlayingMatch | null;
}

function readAccess(): MediaAccess {
  if (!isMediaSessionsAvailable()) return "unavailable";
  return hasMediaAccess() ? "granted" : "denied";
}

/** The open iTunes catalog: Android has no MusicKit, and it needs no permission. */
async function searchCatalog(query: string): Promise<Song[]> {
  return rankSongResults(query, await searchItunes(query, 25));
}

/**
 * Now playing on Android (modules/media-sessions): what Spotify, YouTube
 * Music, a browser or any other player is playing, matched to the catalog.
 * Watches only while `enabled` (an empty song picker) and access is granted;
 * access is checked again whenever the app comes back to the front, so
 * turning it on in Settings takes effect on return. Nothing is stored: the
 * track is matched and forgotten.
 */
export function useMediaSessionNowPlaying(enabled: boolean) {
  const [access, setAccess] = useState<MediaAccess>(readAccess);
  const [playing, setPlaying] = useState<PlayingNow | null>(null);
  const [promptDismissed, setPromptDismissed] = useState<boolean | null>(null);
  const handledKey = useRef<string | null>(null);

  useEffect(() => {
    if (access === "unavailable") return;
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") setAccess(readAccess());
    });
    return () => sub.remove();
  }, [access]);

  useEffect(() => {
    if (access !== "denied") return;
    let cancelled = false;
    AsyncStorage.getItem(PROMPT_DISMISSED_KEY)
      .then((v) => !cancelled && setPromptDismissed(v === "1"))
      .catch(() => !cancelled && setPromptDismissed(false));
    return () => {
      cancelled = true;
    };
  }, [access]);

  useEffect(() => {
    if (!enabled || access !== "granted") {
      handledKey.current = null;
      setPlaying(null);
      return;
    }
    let cancelled = false;
    const handle = async (track: MediaSessionTrack | null) => {
      const key = track ? `${track.packageName}|${track.title}|${track.artist}` : "";
      // The first read and the watcher's first event name the same track.
      if (cancelled || key === handledKey.current) return;
      handledKey.current = key;
      if (!track) {
        setPlaying(null);
        return;
      }
      const source = playerName(track.packageName, track.appLabel);
      setPlaying({ track, source, match: null });
      const match = await matchPlayingTrack(track, searchCatalog);
      if (!cancelled && handledKey.current === key) setPlaying({ track, source, match });
    };
    void getPlayingTrack().then(handle);
    const sub = addPlayingTrackListener((t) => void handle(t));
    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [enabled, access]);

  const dismissPrompt = useCallback(() => {
    setPromptDismissed(true);
    AsyncStorage.setItem(PROMPT_DISMISSED_KEY, "1").catch(() => {});
  }, []);

  return {
    access,
    playing,
    /** Whether to offer Notification access: not granted, and not turned down. */
    offerAccess: access === "denied" && promptDismissed === false,
    openSettings: openMediaAccessSettings,
    dismissPrompt,
  };
}
