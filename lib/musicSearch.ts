import { FavoriteArtist, FavoriteSong } from "@/types";
import { artworkUrlAtSize, searchItunesCatalog } from "@/lib/itunes";

/** Lowercase and strip diacritics so "Atardecér" matches "atardecer". */
export function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

/**
 * Re-rank provider search results so typed-title matches surface first.
 *
 * Both Apple Music and Spotify return popularity-weighted catalog order — the
 * Apple Music app adds its own "Top Results" layer that the catalog API does
 * not expose, which is how an exact title like "otro atardecer" ends up 10th.
 * Exact title match ranks first, then title-prefix, then the provider's
 * original order (stable within each tier).
 */
export function rankSongResults<T extends { title: string }>(
  query: string,
  songs: T[]
): T[] {
  const q = normalizeForMatch(query);
  if (!q) return songs;

  const tier = (title: string): number => {
    const t = normalizeForMatch(title);
    if (t === q) return 0;
    if (t.startsWith(q)) return 1;
    return 2;
  };

  return songs
    .map((song, index) => ({ song, index, tier: tier(song.title) }))
    .sort((a, b) => a.tier - b.tier || a.index - b.index)
    .map(({ song }) => song);
}

export async function searchItunesArtists(query: string): Promise<FavoriteArtist[]> {
  if (!query.trim()) return [];
  try {
    return (await searchItunesCatalog(query, "musicArtist", 10)).map((r: any) => ({
      id: String(r.artistId),
      name: r.artistName,
      artworkUrl: null,
    }));
  } catch {
    return [];
  }
}

/** Ranked like song search (rankSongResults): a typed title comes first. */
export async function searchItunesSongs(query: string): Promise<FavoriteSong[]> {
  if (!query.trim()) return [];
  try {
    const songs: FavoriteSong[] = (await searchItunesCatalog(query, "song", 10)).map((r: any) => ({
      id: String(r.trackId),
      title: r.trackName,
      artist: r.artistName,
      artworkUrl: artworkUrlAtSize(r.artworkUrl100 as string | undefined, 200) ?? null,
    }));
    return rankSongResults(query, songs);
  } catch {
    return [];
  }
}
