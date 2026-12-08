// What someone listens on (2026-12, 1.5). Asked once in onboarding and kept on
// this phone; changed from You → Music service. It is separate from the
// catalog the app searches (`preferredProvider`: Apple Music, or Spotify once
// connected). Only an Apple Music listener is asked for Music access; everyone
// else searches the open iTunes catalog with no prompt, and a moment's
// "Open in …" goes to the service they named.
//
// Pure: no React, no storage (lib/listeningServiceStore.ts keeps the choice).

import type { MusicProviderType } from "@/types";

export type ListeningService =
  | "apple_music"
  | "spotify"
  | "youtube_music"
  | "amazon_music"
  | "tidal"
  | "other";

/** In the order onboarding and You show them. */
export const LISTENING_SERVICES: readonly { type: ListeningService; label: string }[] = [
  { type: "apple_music", label: "Apple Music" },
  { type: "spotify", label: "Spotify" },
  { type: "youtube_music", label: "YouTube Music" },
  { type: "amazon_music", label: "Amazon Music" },
  { type: "tidal", label: "Tidal" },
  { type: "other", label: "Something else" },
];

export function isListeningService(value: unknown): value is ListeningService {
  return LISTENING_SERVICES.some((s) => s.type === value);
}

export function listeningServiceLabel(service: ListeningService): string {
  return LISTENING_SERVICES.find((s) => s.type === service)?.label ?? "Something else";
}

/**
 * Spotify sign-in for everyone. Spotify's Personal (development) tier lets
 * only five allowlisted accounts connect; everyone else's sign-in fails. Until
 * the app is approved for more, onboarding doesn't send a Spotify listener
 * into a sign-in that would fail: they search the open catalog and open songs
 * in Spotify. You → Music service still tries to connect (that's how the
 * allowlisted testers do), and falls back the same way when it fails.
 */
export const SPOTIFY_OPEN_TO_ALL = false;

/**
 * Before someone has answered (everyone who joined before 1.5): a connected
 * Spotify account means Spotify; otherwise Apple Music, which is what the app
 * assumed until now.
 */
export function defaultListeningService(preferredProvider: MusicProviderType): ListeningService {
  return preferredProvider === "spotify" ? "spotify" : "apple_music";
}

/** Only Apple Music listeners are asked for Music access. */
export function asksForMusicAccess(service: ListeningService): boolean {
  return service === "apple_music";
}

export interface OpenInSong {
  title: string;
  artistName: string;
  appleMusicId: string | null;
  spotifyId: string | null;
}

/** "Open in Spotify". Null for "Something else": there's nowhere to open. */
export function openInLabel(service: ListeningService): string | null {
  return service === "other" ? null : `Open in ${listeningServiceLabel(service)}`;
}

/**
 * Where "Open in …" goes: the song itself when we know its id in that
 * service, otherwise that service's search for title and artist. All are
 * https links, so the service's app opens them when it's installed (universal
 * links) and the browser does otherwise. Null for "Something else".
 */
export function openInUrl(service: ListeningService, song: OpenInSong): string | null {
  const query = [song.title, song.artistName].map((s) => s.trim()).filter(Boolean).join(" ");
  const q = encodeURIComponent(query);
  switch (service) {
    case "apple_music":
      return song.appleMusicId
        ? `https://music.apple.com/song/${encodeURIComponent(song.appleMusicId)}`
        : `https://music.apple.com/search?term=${q}`;
    case "spotify":
      return song.spotifyId
        ? `https://open.spotify.com/track/${encodeURIComponent(song.spotifyId)}`
        : `https://open.spotify.com/search/${q}`;
    case "youtube_music":
      return `https://music.youtube.com/search?q=${q}`;
    case "amazon_music":
      return `https://music.amazon.com/search/${q}`;
    case "tidal":
      return `https://tidal.com/search?q=${q}`;
    case "other":
      return null;
  }
}
