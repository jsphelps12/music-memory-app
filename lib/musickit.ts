import {
  Auth,
  MusicKit,
  Player,
  MusicItem,
  CatalogSearchType,
  PlaybackStatus,
} from "@lomray/react-native-apple-music";
import type { ISong, IPlaybackState } from "@lomray/react-native-apple-music";
import { Platform } from "react-native";

import type { Song } from "@/types";

// MusicKit is iOS-only. Elsewhere the native module is absent: report "not
// authorized" instead of letting the library log an error, and make catalog
// calls throw so callers fall back to the iTunes path they already have.
const MUSICKIT = Platform.OS === "ios";

export async function requestMusicAuthorization(): Promise<boolean> {
  if (!MUSICKIT) return false;
  const status = await Auth.authorize();
  return status === "authorized";
}

export async function searchSongs(query: string): Promise<Song[]> {
  if (!query.trim()) return [];
  if (!MUSICKIT) throw new Error("musickit_unavailable");

  const result = await MusicKit.catalogSearch(query, [
    CatalogSearchType.SONGS,
  ]);
  const songs: (ISong & { albumName?: string })[] = result?.songs ?? [];

  return songs.map((item) => ({
    id: item.id,
    title: item.title,
    artistName: item.artistName,
    albumName: item.albumName ?? "",
    artworkUrl: item.artworkUrl ?? "",
    provider: "apple_music" as const,
    appleMusicId: item.id,
    spotifyId: null,
    // MusicKit gives the length in seconds; Song.durationMs is milliseconds.
    durationMs: item.duration ? Math.round(item.duration * 1000) : 0,
  }));
}

export async function playAppleMusic(appleMusicId: string): Promise<number> {
  if (!MUSICKIT) throw new Error("musickit_unavailable");
  Player.pause();
  await MusicKit.setPlaybackQueue(appleMusicId, MusicItem.SONG);

  return new Promise<number>((resolve, reject) => {
    let settled = false;
    const done = (durationOrFail: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      stateSub.remove();
      songSub.remove();
      if (durationOrFail < 0) { Player.pause(); reject(new Error("apple_music_playback_failed")); }
      else resolve(durationOrFail);
    };

    const timeout = setTimeout(() => done(-1), 2500);

    const stateSub = Player.addListener("onPlaybackStateChange", (state: IPlaybackState) => {
      if (state.playbackStatus === PlaybackStatus.PLAYING) {
        const playingId = state.currentSong?.id;
        if (playingId && playingId !== appleMusicId) {
          done(-1);
        } else {
          done(state.currentSong?.duration ?? 0);
        }
      } else if (
        state.playbackStatus === PlaybackStatus.STOPPED ||
        state.playbackStatus === PlaybackStatus.INTERRUPTED
      ) {
        done(-1);
      }
    });

    const songSub = Player.addListener("onCurrentSongChange", (song: ISong) => {
      if (song.id && song.id !== appleMusicId) {
        done(-1);
      } else {
        done(song.duration ?? 0);
      }
    });

    Player.play();
  });
}
