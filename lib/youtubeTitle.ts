/**
 * A YouTube video's title and channel → the song it is, for a shared YouTube
 * or YouTube Music link (lib/music-url.ts). YouTube titles are noisy:
 * "Artist - Song (Official Video)", "Song (Lyrics)", "Artist 'Song' M/V",
 * "Artist - Topic" channels, "feat." in either half. The guesses are matched
 * against the Apple Music catalog strictly (pickYouTubeMatch): a share that
 * finds the wrong song is worse than one that opens song search.
 *
 * Pure, no native imports: importable from vitest.
 */
import { normalizeTitle, versionKey } from "@/lib/itunes";
import { normalizeForMatch } from "@/lib/musicSearch";

export interface SongGuess {
  title: string;
  /** Null when neither the title nor the channel names an artist. */
  artist: string | null;
}

// Words that only describe the upload, never the recording. Matched whole and
// lowercase, after punctuation is trimmed off the word.
const NOISE_WORDS = new Set([
  "official", "officiel", "officielle", "oficial", "ufficiale", "offizielles",
  "music", "video", "vídeo", "videoclip", "clip", "audio", "áudio",
  "lyric", "lyrics", "letra", "letras", "paroles", "testo",
  "visualizer", "visualiser", "hd", "hq", "uhd", "4k", "8k", "1080p", "720p", "60fps",
  "mv", "m/v", "explicit", "clean", "remaster", "remastered", "remasterizado",
  "full", "color", "coded", "eng", "rom", "han", "sub", "subs", "subtitulado",
  "español", "legendado", "traducida", "traducción", "tradução",
  "premiere", "exclusive", "new", "out", "now", "teaser", "animated",
  // Joiners that are left behind when the words around them go.
  "and", "&", "+", "/", "with", "w/", "con", "the", "a", "by", "|", "-",
]);

// The words that make a run of noise words safe to strip from the end of a
// title outside brackets: "Dynamite Official MV" loses "Official MV", but
// "Feel the Music" keeps its "Music".
const STRONG_NOISE = new Set([
  "official", "oficial", "officiel", "video", "videoclip", "audio", "lyric", "lyrics",
  "letra", "mv", "m/v", "visualizer", "visualiser", "hd", "hq", "4k",
  "remaster", "remastered",
]);

// A dash segment made only of these (and noise or digits) is the version of
// the song before it: "Song - Live", "Artist - Song - Acoustic Version". A
// longer one ("Live at Wembley") only counts as a third segment, so "Oasis -
// Live Forever" stays a song.
const VERSION_CORE_WORDS = new Set([
  "live", "acoustic", "remix", "mix", "demo", "instrumental", "edit", "version",
  "unplugged", "slowed", "stripped",
]);
const VERSION_ONLY_WORDS = new Set([
  ...VERSION_CORE_WORDS,
  "sped", "up", "reverb", "radio", "extended", "original", "single", "album", "session", "piano",
]);

const FEAT = /\b(?:feat\.?|ft\.?|featuring)(?=\s)/i;

function bareWord(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}\p{N}&+/|-]+|[^\p{L}\p{N}&+/|-]+$/gu, "");
}

/** Every word is noise (or a year / number): "Official Video", "4K Remaster", "2004 Remaster". */
function isNoise(text: string): boolean {
  const words = text.split(/\s+/).map(bareWord).filter(Boolean);
  return words.every((w) => NOISE_WORDS.has(w) || /^\d+$/.test(w));
}

/** Only noise, with at least one word that can't be part of a song name: safe to drop. */
function isDroppable(text: string): boolean {
  return isNoise(text) && text.split(/\s+/).some((w) => STRONG_NOISE.has(bareWord(w)));
}

function isVersionOnly(text: string): boolean {
  const words = text.split(/\s+/).map(bareWord).filter(Boolean);
  return words.some((w) => VERSION_CORE_WORDS.has(w)) &&
    words.every((w) => VERSION_ONLY_WORDS.has(w) || NOISE_WORDS.has(w) || /^\d+$/.test(w));
}

/** Names a version of the recording: "Live", "Acoustic", "Radio Edit", "Taylor's Version". */
function isVersion(text: string): boolean {
  return versionKey(`x (${text})`) !== "";
}

function withoutNoiseWords(text: string): string {
  return text
    .split(/\s+/)
    .filter((w) => {
      const b = bareWord(w);
      return b && !NOISE_WORDS.has(b);
    })
    .join(" ");
}

/**
 * Brackets: "(feat. X)" and pure noise go; a version stays with its noise
 * words taken out ("(Official Live Video)" → "(Live)"); anything else goes
 * too, since the catalog match ignores brackets and search does better
 * without "(Prod. by X)" or a Korean name in parentheses.
 */
function cleanBrackets(text: string): string {
  return text.replace(/\s*[([【{]([^)\]】}]*)[)\]】}]\s*/g, (_m, inner: string) => {
    const content = inner.trim();
    if (!content || FEAT.test(`${content} `) || isNoise(content)) return " ";
    if (isVersion(content)) return ` (${withoutNoiseWords(content)}) `;
    return " ";
  });
}

/** "Song ft. X" / "Artist feat. X" → the part before the featured artist. */
function withoutFeat(text: string): string {
  const m = text.match(FEAT);
  if (!m || m.index === undefined || m.index === 0) return text;
  return text.slice(0, m.index).trim();
}

/** Drops a run of noise words from the end, if it has a strong one and leaves something. */
function withoutTrailingNoise(text: string): string {
  const words = text.split(/\s+/).filter(Boolean);
  let end = words.length;
  let strong = false;
  while (end > 0 && NOISE_WORDS.has(bareWord(words[end - 1]))) {
    if (STRONG_NOISE.has(bareWord(words[end - 1]))) strong = true;
    end -= 1;
  }
  if (!strong || end === 0) return text;
  return words.slice(0, end).join(" ");
}

function tidy(text: string): string {
  return text
    .replace(/\s+/g, " ")
    .replace(/^[\s\-–—|:,.]+|[\s\-–—|:,]+$/g, "")
    .trim();
}

function cleanPart(text: string): string {
  return tidy(withoutTrailingNoise(withoutFeat(tidy(text))));
}

// A quoted song name: "BTS 'Dynamite' Official MV", "BLACKPINK - 'Shut Down' M/V",
// "YOASOBI「アイドル」Official Music Video". Straight quotes need a space (or
// the edge) outside them so "Don't" or "Rock 'n' Roll" aren't read as quotes.
const CJK_QUOTED = /[「『]([^」』]+)[」』]/;
const QUOTED = /(?:^|\s)['‘"“]([^'‘’"“”]{2,}?)['’"”](?=\s|$)/;

function splitQuoted(text: string): { before: string; quoted: string; after: string } | null {
  const m = text.match(CJK_QUOTED) ?? text.match(QUOTED);
  if (!m || m.index === undefined) return null;
  return {
    before: text.slice(0, m.index),
    quoted: m[1].trim(),
    after: text.slice(m.index + m[0].length),
  };
}

/** The title half of a segment: a quoted song name wins over the words around it. */
function titleFrom(text: string): string {
  const q = splitQuoted(text);
  return cleanPart(q ? q.quoted : text);
}

/**
 * The artist a channel name stands for, or null for an empty one:
 * "Fleetwood Mac - Topic" → "Fleetwood Mac", "TaylorSwiftVEVO" → "Taylor
 * Swift", "Queen Official" → "Queen".
 */
export function artistFromChannel(channel: string | null | undefined): string | null {
  let c = (channel ?? "").trim();
  if (!c) return null;
  c = c.replace(/\s+-\s+Topic$/i, "");
  if (/VEVO$/.test(c) && c.length > 4) c = c.slice(0, -4).replace(/([a-z])([A-Z])/g, "$1 $2");
  c = c.replace(/\s*[-(]?\s*\bOfficial(?:\s+(?:Channel|Artist Channel|YouTube Channel))?\)?$/i, "");
  c = c.replace(/^Official\s+/i, "");
  c = tidy(c);
  return c || null;
}

export function isTopicChannel(channel: string | null | undefined): boolean {
  return /\s+-\s+Topic$/i.test((channel ?? "").trim());
}

function sameArtist(a: string, b: string): boolean {
  const ka = artistKey(a);
  const kb = artistKey(b);
  return !!ka && !!kb && (ka === kb || (Math.min(ka.length, kb.length) >= 4 && (ka.includes(kb) || kb.includes(ka))));
}

/**
 * The songs a YouTube title and channel could be, most likely first; empty
 * when there's no title left. "Artist - Song" gives the other reading too
 * ("Song - Artist" uploads exist), first when the channel names the right
 * half. A Topic channel's title is the catalog title already.
 */
export function cleanYouTubeTitle(rawTitle: string, channel?: string | null): SongGuess[] {
  const channelArtist = artistFromChannel(channel);
  let text = (rawTitle ?? "")
    .replace(/#\p{L}[\p{L}\p{N}_]*/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!text) return [];

  if (isTopicChannel(channel)) {
    const title = tidy(withoutFeat(cleanBrackets(text)));
    return title ? [{ title, artist: channelArtist }] : [];
  }

  text = cleanBrackets(text);

  // Split on a spaced dash (any kind) or a spaced pipe; drop segments that
  // are only noise ("- Official Video", "| Lyrics") and fold a version-only
  // segment ("- Live", "- Acoustic") back into the one before it.
  const segments: string[] = [];
  for (const raw of text.split(/\s+[-–—‒―|]\s+/)) {
    const seg = tidy(raw);
    if (!seg || isDroppable(seg)) continue;
    const version = withoutNoiseWords(seg);
    if (segments.length > 0 && (isVersionOnly(seg) || (segments.length >= 2 && isVersion(version)))) {
      segments[segments.length - 1] += ` (${version})`;
      continue;
    }
    segments.push(seg);
  }
  if (segments.length === 0) return [];

  if (segments.length >= 2) {
    const left = segments[0];
    const right = segments.slice(1).join(" - ");
    const forward: SongGuess = { artist: cleanPart(left), title: titleFrom(right) };
    const guesses: SongGuess[] = [forward];
    if (segments.length === 2) {
      const swapped: SongGuess = { artist: cleanPart(right), title: titleFrom(left) };
      const channelNamesRight =
        !!channelArtist && sameArtist(channelArtist, swapped.artist ?? "") && !sameArtist(channelArtist, forward.artist ?? "");
      if (channelNamesRight) guesses.unshift(swapped);
      else guesses.push(swapped);
    }
    return guesses.filter((g) => g.title && g.artist);
  }

  const only = segments[0];
  const q = splitQuoted(only);
  if (q) {
    const before = cleanPart(q.before);
    const title = cleanPart(q.quoted);
    const artist = before && !isNoise(before) ? before : channelArtist;
    return title ? [{ title, artist }] : [];
  }
  const title = cleanPart(only);
  return title ? [{ title, artist: channelArtist }] : [];
}

/** Lowercase, no accents, letters and digits only: "Guns N' Roses" → "gunsnroses". */
export function artistKey(name: string): string {
  return normalizeForMatch(name).replace(/[^\p{L}\p{N}]/gu, "");
}

const ARTIST_SEPARATORS = /\s*(?:,|&|\+|\/|×|\s+x\s+|\bfeat\.?\s|\bft\.?\s|\bfeaturing\s|\band\s|\bwith\s)\s*/i;

/**
 * The catalog artist is the one asked for: the whole names contain each
 * other ("The Weeknd" / "Weeknd"), or one named artist on each side is the
 * same ("Calvin Harris & Rihanna" / "Rihanna").
 */
export function artistMatches(catalogArtist: string, wanted: string): boolean {
  if (sameArtist(catalogArtist, wanted)) return true;
  const parts = (s: string) => s.split(ARTIST_SEPARATORS).map(artistKey).filter((p) => p.length >= 3);
  const want = parts(wanted);
  const got = parts(catalogArtist);
  return want.some((w) => got.includes(w));
}

/**
 * The catalog song that is a guess's song, or null. Strict on purpose: the
 * title must normalize the same (brackets and " - suffix" ignored), name the
 * same version (live, remix, acoustic) and the artist must match. A guess
 * with no artist never matches: a title alone finds the wrong song too often.
 */
export function pickYouTubeMatch<T extends { title: string; artistName: string }>(
  songs: T[],
  guesses: SongGuess[]
): T | null {
  for (const guess of guesses) {
    if (!guess.artist) continue;
    const wantTitle = normalizeTitle(guess.title);
    if (!wantTitle) continue;
    const wantVersion = versionKey(guess.title);
    const hit = songs.find(
      (s) =>
        normalizeTitle(s.title) === wantTitle &&
        versionKey(s.title) === wantVersion &&
        artistMatches(s.artistName, guess.artist!)
    );
    if (hit) return hit;
  }
  return null;
}

/** What to type into catalog search for a guess. */
export function searchQueryFor(guess: SongGuess): string {
  return [guess.title, guess.artist].filter(Boolean).join(" ");
}
