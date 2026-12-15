import { getProvider } from "@/lib/providers";
import { libraryAccessStatus } from "@/modules/now-playing";
import { searchItunes } from "@/lib/itunes";
import { rankSongResults } from "@/lib/musicSearch";
import type { Song, MusicProviderType } from "@/types";

interface ParsedMusicUrl {
  service: "apple-music" | "spotify";
  id: string;
}

export interface SongLookupResult {
  song: Song | null;
  candidates?: Song[];
}

/**
 * Extract service and track ID from an Apple Music or Spotify URL.
 * Returns null for non-music URLs.
 */
export function parseMusicUrl(url: string): ParsedMusicUrl | null {
  try {
    const parsed = new URL(url);

    // Apple Music: music.apple.com/us/album/name/albumId?i=songId
    // Apple Music direct: music.apple.com/us/song/name/songId
    if (
      parsed.hostname === "music.apple.com" ||
      parsed.hostname === "geo.music.apple.com"
    ) {
      // Song ID from ?i= query param (album link with specific song)
      const songIdParam = parsed.searchParams.get("i");
      if (songIdParam) {
        return { service: "apple-music", id: songIdParam };
      }

      // Direct song URL: /us/song/song-name/1234567
      const songMatch = parsed.pathname.match(/\/song\/[^/]+\/(\d+)/);
      if (songMatch) {
        return { service: "apple-music", id: songMatch[1] };
      }

      // Album URL without ?i= — try to get the album ID at least
      const albumMatch = parsed.pathname.match(/\/album\/[^/]+\/(\d+)/);
      if (albumMatch) {
        return { service: "apple-music", id: albumMatch[1] };
      }

      return null;
    }

    // Spotify: open.spotify.com/track/trackId or /intl-xx/track/trackId
    if (parsed.hostname === "open.spotify.com") {
      const trackMatch = parsed.pathname.match(/\/track\/([a-zA-Z0-9]+)/);
      if (trackMatch) {
        return { service: "spotify", id: trackMatch[1] };
      }
      return null;
    }

    return null;
  } catch {
    return null;
  }
}

/**
 * Look up an Apple Music song by its iTunes/Apple Music ID.
 */
async function lookupAppleMusicSong(id: string): Promise<Song | null> {
  try {
    const response = await fetch(`https://itunes.apple.com/lookup?id=${id}`);
    const json = await response.json();
    const result = json.results?.[0];
    if (!result || !result.trackId) return null;

    return {
      id: String(result.trackId),
      title: result.trackName ?? "",
      artistName: result.artistName ?? "",
      albumName: result.collectionName ?? "",
      artworkUrl: result.artworkUrl100?.replace("100x100", "600x600") ?? "",
      provider: "apple_music" as const,
      appleMusicId: String(result.trackId),
      spotifyId: null,
      durationMs: result.trackTimeMillis ?? 0,
    };
  } catch {
    return null;
  }
}

/**
 * Look up a Spotify track natively — returns a Song with provider='spotify'.
 * Used when the user's preferred provider is Spotify.
 */
async function lookupSpotifyNative(spotifyId: string): Promise<SongLookupResult> {
  const song = await getProvider("spotify").lookupById(spotifyId);
  return { song };
}

/** The artist from a Spotify track page's `music:musician_description` meta tag, or "". */
export function spotifyArtistFromHtml(html: string): string {
  const m = html.match(/<meta[^>]+name="music:musician_description"[^>]+content="([^"]*)"/i);
  return m ? decodeHtmlEntities(m[1]).trim() : "";
}

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");
}

async function spotifyArtistFromPage(spotifyUrl: string): Promise<string> {
  try {
    const res = await fetch(spotifyUrl);
    if (!res.ok) return "";
    return spotifyArtistFromHtml(await res.text());
  } catch {
    return "";
  }
}

/**
 * Look up a Spotify track via oEmbed, then cross-search Apple Music.
 * Used when the user's preferred provider is Apple Music.
 * Returns the best match or multiple candidates if ambiguous.
 */
async function lookupSpotifyViaAppleMusic(spotifyId: string): Promise<SongLookupResult> {
  try {
    const spotifyUrl = `https://open.spotify.com/track/${spotifyId}`;
    const oembedResponse = await fetch(
      `https://open.spotify.com/oembed?url=${encodeURIComponent(spotifyUrl)}`
    );

    if (!oembedResponse.ok) return { song: null };

    const oembed = await oembedResponse.json();
    const title: string = oembed.title ?? "";
    // oEmbed stopped naming the artist (checked 2026-12-08); the track page
    // still does, and without it a title alone often finds the wrong song.
    const artist: string = oembed.author_name || (await spotifyArtistFromPage(spotifyUrl));

    if (!title) return { song: null };

    const query = artist ? `${title} ${artist}` : title;
    // MusicKit's catalog needs Music access, which only Apple Music listeners
    // are asked for (1.5), and a catalog request can ask for it on its own:
    // use it only once access is allowed. The open iTunes catalog has the
    // same songs and ids.
    let results =
      libraryAccessStatus() === "authorized"
        ? await getProvider("apple_music")
            .search(query)
            .catch(() => [] as Song[])
        : [];
    if (results.length === 0) results = rankSongResults(query, await searchItunes(query));

    if (results.length === 0) return { song: null };

    const titleLower = title.toLowerCase();
    const exactMatch = results.find((s) => s.title.toLowerCase() === titleLower);
    if (exactMatch) return { song: exactMatch };
    if (results.length === 1) return { song: results[0] };
    return { song: results[0], candidates: results.slice(0, 5) };
  } catch {
    return { song: null };
  }
}

/**
 * Resolve a shared music URL to a Song object.
 * For Spotify URLs:
 *   - preferredProvider='spotify'  → returns a native Spotify Song
 *   - preferredProvider='apple_music' (default) → cross-searches Apple Music via oEmbed
 */
export async function lookupSongFromUrl(
  url: string,
  preferredProvider: MusicProviderType = 'apple_music'
): Promise<SongLookupResult> {
  const parsed = parseMusicUrl(url);
  if (!parsed) return { song: null };

  if (parsed.service === "apple-music") {
    const song = await lookupAppleMusicSong(parsed.id);
    return { song };
  }

  // Spotify URL
  if (preferredProvider === 'spotify') {
    // A lapsed or unapproved Spotify session makes the native lookup come back
    // empty; the shared song is still identifiable without Spotify auth, via
    // oEmbed + Apple Music, the same path Apple Music users take.
    const native = await lookupSpotifyNative(parsed.id).catch(() => ({ song: null }));
    if (native.song) return native;
  }
  return lookupSpotifyViaAppleMusic(parsed.id);
}

/**
 * Try to extract a music URL from free-form text.
 * Looks for Apple Music or Spotify URLs within the text.
 */
export function extractMusicUrl(text: string): string | null {
  const urlPattern =
    /https?:\/\/(music\.apple\.com|geo\.music\.apple\.com|open\.spotify\.com)\S+/i;
  const match = text.match(urlPattern);
  return match ? match[0] : null;
}
