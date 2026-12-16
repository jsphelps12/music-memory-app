/**
 * Now playing on Android: another app's media session (title, artist, the
 * player's package) → the Apple Music catalog song it is. Music apps send
 * clean metadata; YouTube and browsers send a video's title and channel,
 * cleaned the way a shared YouTube link is (lib/youtubeTitle.ts).
 *
 * Conservative on purpose, like the share paths: only a catalog song with
 * the same title, version and artist goes straight into capture. Anything
 * less sure comes back as candidates to pick from, or as a search to run,
 * never as a guess. Everything here runs on the phone; the only request is
 * the catalog search, which carries just the song's name and artist.
 *
 * Pure apart from the injected search: importable from vitest.
 */
import { normalizeTitle, versionKey } from "@/lib/itunes";
import { artistMatches, cleanYouTubeTitle, searchQueryFor, type SongGuess } from "@/lib/youtubeTitle";
import type { Song } from "@/types";

/** The fields of modules/media-sessions' track that matching reads. */
export interface PlayingTrack {
  title: string;
  artist: string;
  durationMs: number;
  packageName: string;
  appLabel?: string | null;
}

/** music: song metadata. video/browser: a video's title and its channel. */
type PlayerKind = "music" | "video" | "browser";

const PLAYERS: Record<string, { name: string; kind: PlayerKind }> = {
  "com.spotify.music": { name: "Spotify", kind: "music" },
  "com.google.android.apps.youtube.music": { name: "YouTube Music", kind: "music" },
  "com.apple.android.music": { name: "Apple Music", kind: "music" },
  "com.amazon.mp3": { name: "Amazon Music", kind: "music" },
  "com.aspiro.tidal": { name: "Tidal", kind: "music" },
  "deezer.android.app": { name: "Deezer", kind: "music" },
  "com.pandora.android": { name: "Pandora", kind: "music" },
  "com.qobuz.music": { name: "Qobuz", kind: "music" },
  "com.bandcamp.android": { name: "Bandcamp", kind: "music" },
  "com.shazam.android": { name: "Shazam", kind: "music" },
  "com.anghami": { name: "Anghami", kind: "music" },
  "com.soundcloud.android": { name: "SoundCloud", kind: "video" },
  "com.audiomack": { name: "Audiomack", kind: "video" },
  "com.google.android.youtube": { name: "YouTube", kind: "video" },
  "com.android.chrome": { name: "Chrome", kind: "browser" },
  "com.chrome.beta": { name: "Chrome", kind: "browser" },
  "org.mozilla.firefox": { name: "Firefox", kind: "browser" },
  "com.sec.android.app.sbrowser": { name: "Samsung Internet", kind: "browser" },
  "com.microsoft.emmx": { name: "Edge", kind: "browser" },
  "com.brave.browser": { name: "Brave", kind: "browser" },
  "com.opera.browser": { name: "Opera", kind: "browser" },
  "com.duckduckgo.mobile.android": { name: "DuckDuckGo", kind: "browser" },
};

/**
 * The player's name for "Playing in …": a known app's own name, else the
 * label Android gave, else null (the UI then says "Playing now").
 */
export function playerName(packageName: string, appLabel?: string | null): string | null {
  return PLAYERS[packageName]?.name ?? (appLabel?.trim() || null);
}

/** Unknown players are treated like video: their titles may carry noise. */
function playerKind(packageName: string): PlayerKind {
  return PLAYERS[packageName]?.kind ?? "video";
}

function sameGuess(a: SongGuess, b: SongGuess): boolean {
  return a.title.toLowerCase() === b.title.toLowerCase() && (a.artist ?? "").toLowerCase() === (b.artist ?? "").toLowerCase();
}

/**
 * The songs a playing track could be, most likely first. A music app's
 * title and artist are the song; a video's are cleaned (and "Artist - Song"
 * read both ways). Empty when there's no title.
 */
export function guessesFor(track: PlayingTrack): SongGuess[] {
  const title = track.title.trim();
  if (!title) return [];
  const artist = track.artist.trim() || null;
  const direct: SongGuess = { title, artist };
  const cleaned = cleanYouTubeTitle(title, artist);
  const ordered = playerKind(track.packageName) === "music" && artist ? [direct, ...cleaned] : [...cleaned, direct];
  const out: SongGuess[] = [];
  for (const g of ordered) if (g.title && !out.some((o) => sameGuess(o, g))) out.push(g);
  return out;
}

/**
 * How far a music app's length may be from the catalog song's before the
 * match counts as unsure (a different edit or live take with the same name).
 * Videos have intros and outros, so their length isn't checked.
 */
export const DURATION_TOLERANCE_MS = 20_000;

/** How many songs the "Select the right match" sheet offers. */
export const MAX_CANDIDATES = 5;

export type NowPlayingMatch =
  /** Sure: goes straight into capture. */
  | { kind: "match"; song: Song }
  /** Close songs found, none sure: the person picks (or searches `query`). */
  | { kind: "unsure"; candidates: Song[]; query: string }
  /** Nothing close: offer song search with `query`. */
  | { kind: "none"; query: string };

function strictHits(songs: Song[], guess: SongGuess): Song[] {
  if (!guess.artist) return [];
  const wantTitle = normalizeTitle(guess.title);
  if (!wantTitle) return [];
  const wantVersion = versionKey(guess.title);
  return songs.filter(
    (s) =>
      normalizeTitle(s.title) === wantTitle &&
      versionKey(s.title) === wantVersion &&
      artistMatches(s.artistName, guess.artist!)
  );
}

function closeness(song: Song, durationMs: number): number {
  return durationMs > 0 && song.durationMs > 0 ? Math.abs(song.durationMs - durationMs) : 0;
}

/**
 * Picks the catalog song for a playing track from search results. Pure.
 * - A sure match: same title, version and artist (lib/youtubeTitle.ts's
 *   rule); of several, the one titled exactly as played, then the closest
 *   in length. A music app's length must also be within
 *   DURATION_TOLERANCE_MS.
 * - Otherwise the results that share the title or the artist, as candidates.
 */
export function pickNowPlayingMatch(track: PlayingTrack, results: Song[]): NowPlayingMatch {
  const guesses = guessesFor(track);
  const query = guesses[0] ? searchQueryFor(guesses[0]) : track.title.trim();
  if (guesses.length === 0 || results.length === 0) return { kind: "none", query };

  const checkLength = playerKind(track.packageName) === "music" && track.durationMs > 0;
  for (const guess of guesses) {
    const hits = strictHits(results, guess);
    if (hits.length === 0) continue;
    // The title exactly as the player has it first ("Song" over "Song (2022
    // Remaster)" or "Song (Pianoforte)", which match once brackets are
    // ignored), then the closest length.
    const exact = (s: Song) => (s.title.trim().toLowerCase() === guess.title.trim().toLowerCase() ? 0 : 1);
    const best = [...hits].sort(
      (a, b) => exact(a) - exact(b) || closeness(a, track.durationMs) - closeness(b, track.durationMs)
    )[0];
    if (!checkLength || best.durationMs <= 0 || closeness(best, track.durationMs) <= DURATION_TOLERANCE_MS) {
      return { kind: "match", song: best };
    }
    break;
  }

  const titles = new Set(guesses.map((g) => normalizeTitle(g.title)).filter(Boolean));
  const artists = guesses.map((g) => g.artist).filter((a): a is string => !!a);
  const seen = new Set<string>();
  const candidates = results.filter((s) => {
    const close = titles.has(normalizeTitle(s.title)) || artists.some((a) => artistMatches(s.artistName, a));
    if (!close || seen.has(s.id)) return false;
    seen.add(s.id);
    return true;
  });
  if (candidates.length === 0) return { kind: "none", query };
  return { kind: "unsure", candidates: candidates.slice(0, MAX_CANDIDATES), query };
}

/**
 * Searches the catalog for a playing track and picks its song. The first
 * guess's search is usually enough; the second guess (a video title read the
 * other way round) is searched only when the first finds no sure match. A
 * failed search counts as no results.
 */
export async function matchPlayingTrack(
  track: PlayingTrack,
  search: (query: string) => Promise<Song[]>
): Promise<NowPlayingMatch> {
  const guesses = guessesFor(track);
  if (guesses.length === 0) return { kind: "none", query: track.title.trim() };
  const queries = [...new Set(guesses.slice(0, 2).map(searchQueryFor))];
  let results: Song[] = [];
  for (const query of queries) {
    const found = await search(query).catch(() => [] as Song[]);
    results = [...results, ...found.filter((s) => !results.some((r) => r.id === s.id))];
    const picked = pickNowPlayingMatch(track, results);
    if (picked.kind === "match") return picked;
  }
  return pickNowPlayingMatch(track, results);
}
