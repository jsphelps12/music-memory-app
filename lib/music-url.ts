import { getProvider } from "@/lib/providers";
import { libraryAccessStatus } from "@/modules/now-playing";
import { lookupItunesSong, normalizeTitle, searchItunes } from "@/lib/itunes";
import { rankSongResults } from "@/lib/musicSearch";
import { artistMatches, cleanYouTubeTitle, pickYouTubeMatch, searchQueryFor } from "@/lib/youtubeTitle";
import type { Song, MusicProviderType } from "@/types";

/**
 * A shared link this app can turn into a song. Short links and YouTube
 * albums keep their URL: they need a network round trip to say what's in
 * them.
 */
export type ParsedMusicUrl =
  | { service: "apple-music"; id: string }
  | { service: "spotify"; id: string }
  /** spotify.link / spotify.app.link: what the Spotify app shares. Resolves to open.spotify.com. */
  | { service: "spotify-short"; url: string }
  /** A YouTube or YouTube Music video id. */
  | { service: "youtube"; id: string }
  /** A YouTube Music album, as its music.youtube.com page. */
  | { service: "youtube-album"; url: string };

export interface SongLookupResult {
  song: Song | null;
  candidates?: Song[];
}

const YOUTUBE_HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com"]);
const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const SPOTIFY_SHORT_HOSTS = new Set(["spotify.link", "spotify.app.link"]);
const FETCH_TIMEOUT_MS = 8000;

/**
 * Extract the service and id from a shared music URL: Apple Music, Spotify
 * (open.spotify.com tracks and the app's short links), YouTube and YouTube
 * Music (videos, and albums: an `OLAK5uy_` playlist or a `MPREb_` browse
 * page). Returns null for anything else, a playlist or an artist included.
 */
export function parseMusicUrl(url: string): ParsedMusicUrl | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();

    // Apple Music: music.apple.com/us/album/name/albumId?i=songId
    // Apple Music direct: music.apple.com/us/song/name/songId
    if (host === "music.apple.com" || host === "geo.music.apple.com") {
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
    if (host === "open.spotify.com") {
      const trackMatch = parsed.pathname.match(/\/track\/([a-zA-Z0-9]+)/);
      if (trackMatch) {
        return { service: "spotify", id: trackMatch[1] };
      }
      return null;
    }

    // Spotify's share sheet: spotify.link/AbC123 (a Branch link).
    if (SPOTIFY_SHORT_HOSTS.has(host)) {
      const code = parsed.pathname.match(/^\/([A-Za-z0-9]+)\/?$/);
      return code ? { service: "spotify-short", url: `https://${host}/${code[1]}` } : null;
    }

    // youtu.be/VIDEO_ID
    if (host === "youtu.be" || host === "www.youtu.be") {
      const id = parsed.pathname.split("/")[1] ?? "";
      return YOUTUBE_VIDEO_ID.test(id) ? { service: "youtube", id } : null;
    }

    if (YOUTUBE_HOSTS.has(host)) {
      // watch?v=VIDEO_ID (a song in YouTube Music, a video on YouTube), with
      // or without the playlist it was playing from.
      if (parsed.pathname === "/watch") {
        const id = parsed.searchParams.get("v") ?? "";
        return YOUTUBE_VIDEO_ID.test(id) ? { service: "youtube", id } : null;
      }
      // An album is an auto-generated OLAK5uy_ playlist; any other playlist
      // is someone's mix and names no one song.
      if (parsed.pathname === "/playlist") {
        const list = parsed.searchParams.get("list") ?? "";
        return /^OLAK5uy_[A-Za-z0-9_-]+$/.test(list)
          ? { service: "youtube-album", url: `https://music.youtube.com/playlist?list=${list}` }
          : null;
      }
      const browse = parsed.pathname.match(/^\/browse\/(MPREb_[A-Za-z0-9_-]+)\/?$/);
      if (browse) {
        return { service: "youtube-album", url: `https://music.youtube.com/browse/${browse[1]}` };
      }
      return null;
    }

    return null;
  } catch {
    return null;
  }
}

// The query parameters that say which song: Apple Music's `i` (a song on an
// album page) and YouTube's `v` and `list`. Everything else on a shared link
// is tracking (`si`, `utm_*`, `feature`, `pp`, Branch's `_branch_*`) and goes.
const MEANINGFUL_PARAMS = new Set(["i", "v", "list"]);

/** A music URL without its tracking parameters or fragment. Unparseable input comes back as is. */
export function stripTrackingParams(url: string): string {
  try {
    const parsed = new URL(url);
    const kept: string[] = [];
    parsed.searchParams.forEach((value, key) => {
      if (MEANINGFUL_PARAMS.has(key)) kept.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    });
    return `${parsed.protocol}//${parsed.host}${parsed.pathname}${kept.length ? `?${kept.join("&")}` : ""}`;
  } catch {
    return url;
  }
}

async function fetchWithTimeout(url: string): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timeout);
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

/** The content of a page's `<meta property|name="…" content="…">`, decoded, or "". */
export function metaContent(html: string, name: string): string {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const m =
    html.match(new RegExp(`<meta[^>]+(?:property|name)="${escaped}"[^>]+content="([^"]*)"`, "i")) ??
    html.match(new RegExp(`<meta[^>]+content="([^"]*)"[^>]+(?:property|name)="${escaped}"`, "i"));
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
 * Apple Music catalog songs for a query, best first, or [] on failure.
 * MusicKit's catalog needs Music access, which only Apple Music listeners
 * are asked for (1.5), and a catalog request can ask for it on its own: use
 * it only once access is allowed. The open iTunes catalog has the same songs
 * and ids.
 */
async function searchCatalog(query: string): Promise<Song[]> {
  let results =
    libraryAccessStatus() === "authorized"
      ? await getProvider("apple_music")
          .search(query)
          .catch(() => [] as Song[])
      : [];
  if (results.length === 0) results = rankSongResults(query, await searchItunes(query).catch(() => [] as Song[]));
  return results;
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
    const results = await searchCatalog(query);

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
 * The open.spotify.com URL a Spotify short link (spotify.link/…) stands for,
 * or null. Branch, which serves those links, redirects an iPhone straight to
 * open.spotify.com, and fetch follows it (`response.url` is where it ended).
 * When it answers with its own page instead, that page names the real URL in
 * its og:url / al:web:url tags or the redirect script. A link it sends to the
 * App Store (an expired link, a Jam) resolves to nothing. Never throws.
 */
export async function resolveSpotifyShortLink(shortUrl: string): Promise<string | null> {
  try {
    const res = await fetchWithTimeout(shortUrl);
    const finalHost = hostOf(res.url);
    if (finalHost === "open.spotify.com") return stripTrackingParams(res.url);
    if (!res.ok || !SPOTIFY_SHORT_HOSTS.has(finalHost ?? "")) return null;
    return spotifyUrlFromShortLinkHtml(await res.text());
  } catch {
    return null;
  }
}

function hostOf(url: string | null | undefined): string | null {
  try {
    return url ? new URL(url).hostname.toLowerCase() : null;
  } catch {
    return null;
  }
}

/**
 * The open.spotify.com URL a Spotify short link's own page points to, or
 * null: its og:url or al:web:url tag, else the first open.spotify.com URL in
 * the page (Branch's redirect script). Tracking parameters are dropped.
 */
export function spotifyUrlFromShortLinkHtml(html: string): string | null {
  for (const tag of ["og:url", "al:web:url"]) {
    const url = metaContent(html, tag);
    if (hostOf(url) === "open.spotify.com") return stripTrackingParams(url);
  }
  const m = decodeHtmlEntities(html).match(/https:\/\/open\.spotify\.com\/[^\s"'<>\\]+/);
  return m ? stripTrackingParams(m[0]) : null;
}

async function youtubeOembed(pageUrl: string): Promise<{ title: string; author: string } | null> {
  try {
    const res = await fetchWithTimeout(
      `https://www.youtube.com/oembed?url=${encodeURIComponent(pageUrl)}&format=json`
    );
    if (!res.ok) return null;
    const json = await res.json();
    return { title: String(json.title ?? ""), author: String(json.author_name ?? "") };
  } catch {
    return null;
  }
}

/**
 * A YouTube or YouTube Music video → its Apple Music song. The oEmbed title
 * and channel are cleaned into guesses (lib/youtubeTitle.ts) and only a
 * catalog song with the same title, version and artist counts. Anything less
 * sure comes back empty, which is what a Spotify song that can't be found
 * does: capture opens song search.
 */
async function lookupYouTubeSong(videoId: string): Promise<SongLookupResult> {
  const oembed = await youtubeOembed(`https://www.youtube.com/watch?v=${videoId}`);
  if (!oembed?.title) return { song: null };
  const guesses = cleanYouTubeTitle(oembed.title, oembed.author);
  if (guesses.length === 0) return { song: null };
  const results = await searchCatalog(searchQueryFor(guesses[0]));
  return { song: pickYouTubeMatch(results, guesses) };
}

/**
 * A YouTube Music album page's name and artist, from its og tags: og:title
 * is the album, og:description reads "Album • Artist" ("EP • …", "Single •
 * …"). Null for any other page.
 */
export function youtubeAlbumFromHtml(html: string): { album: string; artist: string } | null {
  const album = metaContent(html, "og:title");
  const parts = metaContent(html, "og:description").split(/\s+•\s+/);
  if (!album || parts.length < 2 || !/^(album|ep|single|mixtape)$/i.test(parts[0])) return null;
  return { album, artist: parts[1] };
}

/** How many of an album's songs the share hands capture to choose from. */
const ALBUM_CANDIDATES = 10;

/**
 * A YouTube Music album → its songs in the Apple Music catalog, to pick
 * from (an album names no one song). Only songs on an album of the same name
 * by the same artist count; none found opens song search, as above.
 */
async function lookupYouTubeAlbum(albumUrl: string): Promise<SongLookupResult> {
  let info: { album: string; artist: string } | null = null;
  try {
    const res = await fetchWithTimeout(albumUrl);
    if (res.ok) info = youtubeAlbumFromHtml(await res.text());
  } catch {}
  if (!info) return { song: null };
  const wantAlbum = normalizeTitle(info.album);
  if (!wantAlbum) return { song: null };
  const results = await searchCatalog(`${info.album} ${info.artist}`);
  // One row per song: the catalog often has the album twice (the original
  // and a deluxe edition), with every song on both.
  const seen = new Set<string>();
  const tracks = results.filter((s) => {
    if (normalizeTitle(s.albumName) !== wantAlbum || !artistMatches(s.artistName, info.artist)) return false;
    const key = normalizeTitle(s.title);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (tracks.length === 0) return { song: null };
  if (tracks.length === 1) return { song: tracks[0] };
  return { song: tracks[0], candidates: tracks.slice(0, ALBUM_CANDIDATES) };
}

async function lookupSpotify(
  spotifyId: string,
  preferredProvider: MusicProviderType
): Promise<SongLookupResult> {
  if (preferredProvider === "spotify") {
    // A lapsed or unapproved Spotify session makes the native lookup come back
    // empty; the shared song is still identifiable without Spotify auth, via
    // oEmbed + Apple Music, the same path Apple Music users take.
    const native = await lookupSpotifyNative(spotifyId).catch(() => ({ song: null }));
    if (native.song) return native;
  }
  return lookupSpotifyViaAppleMusic(spotifyId);
}

/**
 * Resolve a shared music URL to a Song object.
 * For Spotify URLs (short links are resolved first):
 *   - preferredProvider='spotify'  → returns a native Spotify Song
 *   - preferredProvider='apple_music' (default) → cross-searches Apple Music via oEmbed
 * YouTube and YouTube Music links always come back as Apple Music songs.
 */
export async function lookupSongFromUrl(
  url: string,
  preferredProvider: MusicProviderType = "apple_music"
): Promise<SongLookupResult> {
  const parsed = parseMusicUrl(url);
  if (!parsed) return { song: null };

  switch (parsed.service) {
    case "apple-music":
      return { song: await lookupItunesSong(parsed.id) };
    case "spotify":
      return lookupSpotify(parsed.id, preferredProvider);
    case "spotify-short": {
      const resolved = await resolveSpotifyShortLink(parsed.url);
      const track = resolved ? parseMusicUrl(resolved) : null;
      return track?.service === "spotify" ? lookupSpotify(track.id, preferredProvider) : { song: null };
    }
    case "youtube":
      return lookupYouTubeSong(parsed.id);
    case "youtube-album":
      return lookupYouTubeAlbum(parsed.url);
  }
}

// Trailing characters that end a sentence rather than the URL:
// "… https://youtu.be/abc." or "(https://…)".
const TRAILING_PUNCTUATION = /[.,;:!?)\]}>'"’”]+$/;

/**
 * The first music URL in free-form text, without tracking parameters, or
 * null. Shares often wrap the link in words: "Listen to X on YouTube Music
 * https://…", Spotify's "Song · Artist https://open.spotify.com/…?si=…".
 * URLs the app can't read (a playlist, a web page) are skipped.
 */
export function extractMusicUrl(text: string): string | null {
  for (const match of text.matchAll(/https?:\/\/[^\s<>"“”]+/gi)) {
    const candidate = match[0].replace(TRAILING_PUNCTUATION, "");
    if (parseMusicUrl(candidate)) return stripTrackingParams(candidate);
  }
  return null;
}

/**
 * The music URL in a share: its link if that's one the app reads, else the
 * first one in its text. Null when there's none.
 */
export function musicUrlFromShare(webUrl?: string | null, text?: string | null): string | null {
  return (webUrl ? extractMusicUrl(webUrl) : null) ?? (text ? extractMusicUrl(text) : null);
}
