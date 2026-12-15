import React, {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  useRef,
  useEffect,
  useLayoutEffect,
  useSyncExternalStore,
} from "react";
import { AppState } from "react-native";
import { createAudioPlayer, AudioPlayer } from "expo-audio";
import { applyAppPlaybackMode } from "@/lib/audioMode";
import { getProvider } from "@/lib/providers";
import { playbackMayAskForAccess } from "@/lib/listeningService";
import { listeningServiceSnapshot, loadListeningService } from "@/lib/listeningServiceStore";
import { libraryAccessStatus } from "@/modules/now-playing";
import type { MusicProvider } from "@/lib/providers";
import { Song } from "@/types";
import { DUCK_LEVEL, DUCK_MS, fadeVolume, RESTORE_MS } from "@/lib/audioMix";
import { createPlaybackStore, isSongPlaying, type PlaybackStore } from "@/lib/playbackStore";

/**
 * What changes only on discrete events (a song starts, pauses, stops, fails).
 * Safe for list rows to subscribe to.
 */
interface PlayerControls {
  currentSong: Song | null;
  isPlaying: boolean;
  isPreview: boolean;
  playError: boolean;
  playPreview: (song: Song, previewUrl: string) => Promise<void>;
  /**
   * `startAt` (seconds): where full playback begins, the moment's part of the
   * song (lib/songPart.ts). A 30 s preview always starts at its top.
   */
  playFull: (song: Song, previewUrl?: string, startAt?: number) => Promise<void>;
  pause: () => void;
  resume: () => void;
  stop: () => void;
  seekTo: (seconds: number) => void;
  /**
   * A video clip's sound is on (true) or off (false): a preview fades under it
   * and back (lib/audioMix.ts). Full playback runs in Apple's player, which
   * can't be turned down: callers pause and resume it themselves.
   */
  duck: (on: boolean) => void;
}

/** Updates on every playback tick (0.5-1s). Only progress UI should read it. */
interface PlayerProgress {
  playbackTime: number;
  playbackDuration: number;
}

type PlayerState = PlayerControls & PlayerProgress;

/** Never changes after mount: safe for every row of a long list. */
interface PlayerActions {
  playFull: PlayerControls["playFull"];
  pause: PlayerControls["pause"];
  stop: PlayerControls["stop"];
  /** The current song at call time, for event handlers. Not for render. */
  getCurrentSong: () => Song | null;
  store: PlaybackStore;
}

// Split so the per-tick progress updates re-render only the progress UI, and
// play/pause re-renders only what shows it. With one context, every mounted
// MomentCard re-rendered on every tick.
const PlayerContext = createContext<PlayerControls | undefined>(undefined);
const PlayerProgressContext = createContext<PlayerProgress | undefined>(undefined);
const PlayerActionsContext = createContext<PlayerActions | undefined>(undefined);

/** How long after a song starts a dropped seek to its part is retried. */
const PART_SEEK_WINDOW_MS = 4000;

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [currentSong, setCurrentSong] = useState<Song | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [playbackTime, setPlaybackTime] = useState(0);
  const [playbackDuration, setPlaybackDuration] = useState(0);
  const [playError, setPlayError] = useState(false);
  const [isPreview, setIsPreview] = useState(false);

  // expo-audio player ref — used only for 30-sec preview fallback playback
  const soundRef = useRef<AudioPlayer | null>(null);
  // Tracks which provider is currently driving full playback (null = preview or stopped)
  const activeProviderRef = useRef<MusicProvider | null>(null);
  // Unsubscribe function for the active provider's state listener
  const providerUnsubRef = useRef<(() => void) | null>(null);
  // Generation counter to discard stale playback requests. Every action that
  // changes what should be playing bumps it: playFull, playPreview, stop, and
  // pause while a playFull is still pending.
  const playGenRef = useRef(0);
  // Generation of the playFull still awaiting authorize()/play(), if any.
  const pendingFullGenRef = useRef<number | null>(null);
  // Ducking under a video clip (1.4): the preview's current volume and the
  // running fade.
  const volumeRef = useRef(1);
  const fadeTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    // Fire-and-forget: if the audio session can't be configured, preview
    // playback still works, it just won't play through the silent switch.
    void applyAppPlaybackMode();
    return () => {
      unloadSound();
      providerUnsubRef.current?.();
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const unloadSound = useCallback(async () => {
    if (soundRef.current) {
      try {
        soundRef.current.pause();
        soundRef.current.remove();
      } catch {}
      soundRef.current = null;
    }
  }, []);

  const stopProvider = useCallback(() => {
    if (activeProviderRef.current) {
      activeProviderRef.current.stop();
      providerUnsubRef.current?.();
      providerUnsubRef.current = null;
      activeProviderRef.current = null;
    }
  }, []);

  const playPreview = useCallback(async (song: Song, previewUrl: string) => {
    // Supersedes any playFull still waiting on authorize()/play().
    const gen = ++playGenRef.current;
    pendingFullGenRef.current = null;
    await unloadSound();
    if (gen !== playGenRef.current) return;
    stopProvider();
    setPlayError(false);
    setPlaybackTime(0);
    setPlaybackDuration(0);
    try {
      // expo-audio positions are SECONDS (expo-av's were ms) — no /1000 here.
      const player = createAudioPlayer({ uri: previewUrl });
      soundRef.current = player;
      // Starts at the ducked level if a clip's sound is on.
      try {
        player.volume = volumeRef.current;
      } catch {}
      setCurrentSong(song);
      setIsPlaying(true);
      setIsPreview(true);

      player.addListener("playbackStatusUpdate", (status) => {
        if (status.currentTime != null) setPlaybackTime(status.currentTime);
        if (status.duration) setPlaybackDuration(status.duration);
        if (status.didJustFinish) {
          setIsPlaying(false);
          setCurrentSong(null);
          setPlaybackTime(0);
          setPlaybackDuration(0);
          unloadSound();
        }
      });
      player.play();
    } catch {
      setIsPlaying(false);
      setCurrentSong(null);
      setPlayError(true);
    }
  }, [unloadSound, stopProvider]);

  const playFull = useCallback(async (song: Song, previewUrl?: string, startAt?: number) => {
    const gen = ++playGenRef.current;
    pendingFullGenRef.current = gen;
    await unloadSound();
    stopProvider();
    setPlayError(false);
    setPlaybackTime(0);
    setPlaybackDuration(0);

    const provider = getProvider(song.provider);
    // Spotify is only ever signed into from Me → Music Service. Playback must
    // not start an OAuth sheet: moment detail autoplays, so an Apple Music user
    // opening a Spotify moment someone shared with them would get a Spotify
    // login popping up unprompted. Not signed in → straight to the preview.
    // The same goes for Music access (1.5): only someone who listens on
    // Apple Music is asked for it. Anyone else plays full songs only if they
    // already allowed it, and otherwise hears the preview.
    // The answer is read at sign-in; a tap right after launch waits for it.
    let answer = listeningServiceSnapshot();
    if (answer.userId && !answer.loaded) {
      await loadListeningService(answer.userId).catch(() => null);
      answer = listeningServiceSnapshot();
    }
    const authorized = await (song.provider === "spotify"
      ? provider.isAvailable()
      : playbackMayAskForAccess(answer)
        ? provider.authorize()
        : Promise.resolve(libraryAccessStatus() === "authorized")
    ).catch(() => false);

    if (gen !== playGenRef.current) return;

    // Moments saved without a preview (every Spotify moment before the iTunes
    // fallback) get one looked up on demand rather than failing outright.
    const fallbackToPreview = async () => {
      let url = previewUrl;
      if (!url) {
        try {
          url = (await provider.fetchPreviewUrl(song)) ?? undefined;
        } catch {
          url = undefined;
        }
      }
      if (gen !== playGenRef.current) return;
      if (url) {
        await playPreview(song, url);
      } else {
        pendingFullGenRef.current = null;
        setCurrentSong(null);
        setIsPlaying(false);
        setPlayError(true);
      }
    };

    if (!authorized) {
      await fallbackToPreview();
      return;
    }

    try {
      await provider.play(song);
      if (gen !== playGenRef.current) {
        // Stopped, paused or replaced by a preview while play() was in flight,
        // but the system player has started anyway: stop it. A newer playFull
        // replaces the queue itself, and stopping here could cut that one off.
        if (pendingFullGenRef.current === null) provider.stop();
        return;
      }
      pendingFullGenRef.current = null;

      activeProviderRef.current = provider;
      setCurrentSong(song);
      setIsPlaying(true);
      setIsPreview(false);

      // The part of the song. A seek sent as the track loads can be dropped,
      // so for the first few seconds a report from well before the part
      // seeks again (twice at most); after that, a scrub back is the
      // listener's own and is left alone.
      const seekTarget = startAt && startAt > 0 ? startAt : null;
      const seekUntil = Date.now() + PART_SEEK_WINDOW_MS;
      let seekRetries = 0;
      if (seekTarget != null) {
        provider.seekTo(seekTarget);
        setPlaybackTime(seekTarget);
      }

      // The provider is a shared singleton, so a listener only counts while its
      // own unsubscribe is the current one. Anything else is orphaned.
      let unsub: (() => void) | null = null;
      unsub = provider.onStateChange((state) => {
        if (activeProviderRef.current !== provider) return;
        if (unsub && providerUnsubRef.current !== unsub) return;
        setIsPlaying(state.isPlaying);
        if (
          seekTarget != null &&
          state.isPlaying &&
          seekRetries < 2 &&
          Date.now() < seekUntil &&
          state.positionMs < (seekTarget - 2) * 1000
        ) {
          seekRetries++;
          provider.seekTo(seekTarget);
          return;
        }
        if (state.positionMs > 0) setPlaybackTime(state.positionMs / 1000);
        if (state.durationMs > 0) setPlaybackDuration(state.durationMs / 1000);
        if (!state.isPlaying && state.positionMs === 0 && state.durationMs === 0) {
          // Playback stopped (track ended or SDK disconnected)
          setCurrentSong(null);
          setIsPlaying(false);
          setPlaybackTime(0);
          setPlaybackDuration(0);
          activeProviderRef.current = null;
          // Remove the native listeners as well, or they pile up on the singleton.
          providerUnsubRef.current?.();
          providerUnsubRef.current = null;
        }
      });
      if (activeProviderRef.current === provider) {
        providerUnsubRef.current = unsub;
      } else {
        // The synchronous seed emit already reported a stop.
        unsub();
      }
    } catch {
      if (gen !== playGenRef.current) return;
      activeProviderRef.current = null;
      // Free Spotify account, Spotify app missing, connect timed out: all land
      // here and degrade to the 30-second preview.
      await fallbackToPreview();
    }
  }, [playPreview, unloadSound, stopProvider]);

  const pause = useCallback(() => {
    // A playFull still waiting on authorize()/play() would otherwise start the
    // song after this pause, for example with the app already in the background.
    if (pendingFullGenRef.current !== null) {
      playGenRef.current++;
      pendingFullGenRef.current = null;
    }
    if (activeProviderRef.current) {
      activeProviderRef.current.pause();
    } else if (soundRef.current) {
      try { soundRef.current.pause(); } catch {}
    }
    setIsPlaying(false);
  }, []);

  // Pause when the app leaves the foreground. This is a memories app, not a
  // music player — audio continuing after the user switches away reads as a
  // bug (beta feedback, 2026-07). Previews already stop on suspension (no
  // background audio mode configured), but provider playback drives the system player,
  // which would otherwise keep going indefinitely. "inactive" is deliberately
  // excluded: it fires on Control Center pulls and the app switcher peek,
  // where stopping would be wrong.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "background") pause();
    });
    return () => sub.remove();
  }, [pause]);

  const resume = useCallback(() => {
    if (activeProviderRef.current) {
      activeProviderRef.current.resume();
    } else if (soundRef.current) {
      try { soundRef.current.play(); } catch {}
    }
    setIsPlaying(true);
  }, []);

  const stop = useCallback(async () => {
    // Cancels a playFull still waiting on authorize()/play().
    playGenRef.current++;
    pendingFullGenRef.current = null;
    stopProvider();
    await unloadSound();
    setCurrentSong(null);
    setIsPlaying(false);
    setIsPreview(false);
    setPlaybackTime(0);
    setPlaybackDuration(0);
    setPlayError(false);
  }, [stopProvider, unloadSound]);

  const seekTo = useCallback((seconds: number) => {
    if (activeProviderRef.current) {
      activeProviderRef.current.seekTo(seconds);
    } else if (soundRef.current) {
      // expo-audio seeks in seconds (expo-av took ms)
      soundRef.current.seekTo(seconds).catch(() => {});
    }
    setPlaybackTime(seconds);
  }, []);

  const duck = useCallback(
    (on: boolean) => {
      const target = on ? DUCK_LEVEL : 1;
      // Full playback runs in Apple's player, which can't be turned down. Still
      // record the level, so a preview ducked before full playback started
      // isn't left at the ducked volume for every preview after it.
      if (activeProviderRef.current) {
        if (fadeTimerRef.current) clearInterval(fadeTimerRef.current);
        fadeTimerRef.current = null;
        volumeRef.current = target;
        return;
      }
      const ms = on ? DUCK_MS : RESTORE_MS;
      const from = volumeRef.current;
      const start = Date.now();
      if (fadeTimerRef.current) clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = setInterval(() => {
        const elapsed = Date.now() - start;
        const v = fadeVolume(from, target, elapsed, ms);
        volumeRef.current = v;
        try {
          if (soundRef.current) soundRef.current.volume = v;
        } catch {}
        if (elapsed >= ms && fadeTimerRef.current) {
          clearInterval(fadeTimerRef.current);
          fadeTimerRef.current = null;
        }
      }, 30);
    },
    []
  );

  useEffect(
    () => () => {
      if (fadeTimerRef.current) clearInterval(fadeTimerRef.current);
    },
    []
  );

  const controlsValue = useMemo<PlayerControls>(
    () => ({ currentSong, isPlaying, isPreview, playError, playPreview, playFull, pause, resume, stop, seekTo, duck }),
    [currentSong, isPlaying, isPreview, playError, playPreview, playFull, pause, resume, stop, seekTo, duck]
  );
  const progressValue = useMemo<PlayerProgress>(
    () => ({ playbackTime, playbackDuration }),
    [playbackTime, playbackDuration]
  );

  // For list rows: which song is playing, as a store they select from, and
  // the actions, which never change. Neither re-renders a row unless its own
  // song starts or stops.
  const [playbackStore] = useState(createPlaybackStore);
  useLayoutEffect(() => {
    playbackStore.set({ currentSong, isPlaying });
  }, [playbackStore, currentSong, isPlaying]);
  const actionsValue = useMemo<PlayerActions>(
    () => ({ playFull, pause, stop, getCurrentSong: () => playbackStore.get().currentSong, store: playbackStore }),
    [playFull, pause, stop, playbackStore]
  );

  return (
    <PlayerContext.Provider value={controlsValue}>
      <PlayerProgressContext.Provider value={progressValue}>
        <PlayerActionsContext.Provider value={actionsValue}>
          {children}
        </PlayerActionsContext.Provider>
      </PlayerProgressContext.Provider>
    </PlayerContext.Provider>
  );
}

/**
 * Stable playback actions for list rows. The value never changes, so a row
 * using it doesn't re-render on play/pause; pair it with useIsSongPlaying.
 */
export function usePlayerActions(): PlayerActions {
  const context = useContext(PlayerActionsContext);
  if (context === undefined) {
    throw new Error("usePlayerActions must be used within a PlayerProvider");
  }
  return context;
}

/**
 * Whether `songId` (playbackSongId of the moment) is the song playing now.
 * The caller re-renders only when this answer changes.
 */
export function useIsSongPlaying(songId: string | null | undefined): boolean {
  const { store } = usePlayerActions();
  return useSyncExternalStore(store.subscribe, () => isSongPlaying(store.get(), songId));
}

/**
 * Playback state and actions without the per-tick progress. Use this in list
 * rows and anything else that doesn't draw a progress bar.
 */
export function usePlayerControls(): PlayerControls {
  const context = useContext(PlayerContext);
  if (context === undefined) {
    throw new Error("usePlayerControls must be used within a PlayerProvider");
  }
  return context;
}

/** playbackTime and playbackDuration only. The caller re-renders on every tick. */
export function usePlayerProgress(): PlayerProgress {
  const context = useContext(PlayerProgressContext);
  if (context === undefined) {
    throw new Error("usePlayerProgress must be used within a PlayerProvider");
  }
  return context;
}

/**
 * Everything, progress included, so the caller re-renders on every playback
 * tick. Prefer usePlayerControls, with usePlayerProgress in a small child that
 * draws the progress.
 */
export function usePlayer(): PlayerState {
  const controls = usePlayerControls();
  const progress = usePlayerProgress();
  return useMemo(() => ({ ...controls, ...progress }), [controls, progress]);
}
