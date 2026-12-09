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
 * Whether the app offers Spotify sign-in at all (onboarding and You → Music
 * service). Off since 2026-12-08: Spotify's Personal tier serves only five
 * allowlisted accounts and needs the app owner to have Premium, which lapsed,
 * so a sign-in would fail for everyone. A Spotify listener searches the open
 * catalog and opens songs in Spotify. Turn on once the app has Spotify's
 * Business tier (needs a registered company) or the owner has Premium again
 * and wants to test with allowlisted accounts.
 */
export const SPOTIFY_SIGN_IN = false;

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

/**
 * Whether playing a song may show the system Apple Music prompt. Only once the
 * account's answer is read: an Apple Music listener, or someone who never
 * answered (accounts from before 1.5, who were always asked). Until it's read,
 * never: a prompt can't be taken back.
 */
export function playbackMayAskForAccess(answer: { loaded: boolean; service: ListeningService | null }): boolean {
  if (!answer.loaded) return false;
  return answer.service === null || asksForMusicAccess(answer.service);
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
