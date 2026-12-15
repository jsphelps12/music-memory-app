import AsyncStorage from "@react-native-async-storage/async-storage";
import { supabase } from "@/lib/supabase";
import { mapRowToMoment } from "@/lib/moments";
import { shapeForViewer } from "@/lib/momentView";
import { MOMENT_CARD_COLUMNS } from "@/lib/momentColumns";
import { ensureFullMedia, ensureFullMediaForAlbum, ensureFullMediaForAlbumMoments } from "@/lib/ensureFullMedia";
import { planAlbumAdd } from "@/lib/momentSelection";
import { fetchProfilesByIds } from "@/lib/friends";
import { fetchAllRows } from "@/lib/fetchAllRows";
import { isMissingFunctionError } from "@/lib/profile";
import {
  isMissingInviteBackend,
  mapPendingInvites,
  parseRespondStatus,
  pendingInviteCount,
  type AlbumInvite,
  type PendingInviteRow,
  type RespondStatus,
} from "@/lib/albumInvites";
import { Album, AlbumPreview, Moment } from "@/types";

// ─── Legacy AsyncStorage caches (removed) ────────────────────────────────────
// Two disk caches used to live here and both had become write-only:
//
//  * collections_cache_v1_*  — written by a launch prefetch, and its last reader
//    (the album-picker membership check) now fetches fresh instead. The launch
//    write was a wasted startup network request competing with the fetches the
//    first paint actually depends on.
//  * collection_moments_v1_* — never written by anything; only cleared.
//
// Both are cleaned up on sign-out below so upgrading users don't leave orphaned
// keys on disk. Don't reintroduce a cache without a reader.
const LEGACY_CACHE_PREFIXES = ["collections_cache_v1_", "collection_moments_v1_"];

export async function clearLegacyAlbumCaches(userId: string): Promise<void> {
  try {
    await AsyncStorage.multiRemove(LEGACY_CACHE_PREFIXES.map((p) => `${p}${userId}`));
  } catch {}
}

// ─── Rows and mapping ────────────────────────────────────────────────────────

/** The `collections` columns every Album is built from. */
const ALBUM_COLUMNS = "id, user_id, name, created_at, is_public, invite_code, cover_photo_url";

/** Covers live in the same public bucket as moment photos (lib/storage.ts). */
const COVER_BUCKET = "moment-photos";

/**
 * Rows fetched per album for its artwork mosaic. The mosaic shows 4 distinct
 * artworks; the headroom covers the same song added more than once.
 */
const ARTWORK_ROWS_PER_ALBUM = 12;
const ARTWORKS_PER_ALBUM = 4;

interface CollectionMomentRef {
  moment_id: string;
  added_at?: string;
}

export interface AlbumRow {
  id: string;
  user_id: string;
  name: string;
  created_at: string;
  is_public: boolean | null;
  invite_code: string | null;
  cover_photo_url: string | null;
  owner_last_viewed_at?: string | null;
  collection_moments?: CollectionMomentRef[] | null;
}

interface MemberRow {
  collection_id: string;
  joined_at: string;
  last_viewed_at?: string | null;
}

/**
 * The single collections row → Album mapping. Owned albums carry their
 * moment ids (the share sheet reads them to show which albums a moment is in);
 * joined albums carry the owner's name instead.
 */
export function mapAlbumRow(row: AlbumRow, role: "owner" | "member", ownerName?: string | null): Album {
  const refs = row.collection_moments ?? [];
  const album: Album = {
    id: row.id,
    userId: row.user_id,
    name: row.name,
    createdAt: row.created_at,
    momentCount: refs.length,
    isPublic: row.is_public ?? false,
    inviteCode: row.invite_code ?? undefined,
    role,
    coverPhotoUrl: row.cover_photo_url ?? undefined,
  };
  // Joined albums get their ids too when the query embedded collection_moments
  // (fetchJoinedRows does).
  if (role === "owner" || row.collection_moments) album.momentIds = refs.map((r) => r.moment_id);
  if (role === "member") album.ownerName = ownerName ?? undefined;
  return album;
}

/**
 * Which albums a moment is in, for the "Add to album" sheet and the share
 * sheet's "Shared with" chips. Read from collection_moments directly, so
 * it covers every album the user can see without loading the album list. (It
 * used to carry moment ids for owned albums only, so a joined shared album
 * looked unchecked and ticking it tried to add the moment a second time.)
 *
 * RLS limits the rows to albums the user can see.
 */
export async function fetchAlbumIdsContainingMoment(momentId: string): Promise<string[]> {
  const { data, error } = await supabase
    .from("collection_moments")
    .select("collection_id")
    .eq("moment_id", momentId);
  if (error) throw error;
  return [...new Set((data ?? []).map((r: { collection_id: string }) => r.collection_id))];
}

/** Thrown when an album doesn't exist or the user can no longer open it. */
export class AlbumNotFoundError extends Error {
  constructor(message = "Album not found.") {
    super(message);
    this.name = "AlbumNotFoundError";
  }
}

/** Thrown when an invite points at an album that can't be joined (gone or no longer shared). */
export class AlbumUnavailableError extends Error {
  constructor(message = "This album is no longer accepting new members.") {
    super(message);
    this.name = "AlbumUnavailableError";
  }
}

/**
 * Owner display names, keyed by user id. Names are decoration on a card, so a
 * failed lookup degrades to no name rather than failing the whole screen.
 */
async function fetchOwnerNames(ownerIds: string[]): Promise<Map<string, string | null>> {
  try {
    const profiles = await fetchProfilesByIds(ownerIds);
    return new Map([...profiles].map(([id, p]) => [id, p.display_name ?? null]));
  } catch (error) {
    if (__DEV__) console.warn("[albums] owner name lookup failed:", (error as Error)?.message);
    return new Map();
  }
}

// ─── Album lists ─────────────────────────────────────────────────────────────

export interface AlbumMember {
  userId: string;
  displayName: string | null;
  avatarUrl: string | null;
  username: string | null;
  joinedAt: string;
}

/** Owned albums and membership rows: independent, so one parallel round trip. */
async function fetchOwnedAndMemberRows(userId: string): Promise<{ owned: AlbumRow[]; members: MemberRow[] }> {
  const [ownedRes, memberRes] = await Promise.all([
    supabase
      .from("collections")
      .select(`${ALBUM_COLUMNS}, owner_last_viewed_at, collection_moments(moment_id, added_at)`)
      .eq("user_id", userId)
      .order("created_at", { ascending: true }),
    supabase
      .from("collection_members")
      .select("collection_id, joined_at, last_viewed_at")
      .eq("user_id", userId)
      .order("joined_at", { ascending: true }),
  ]);
  if (ownedRes.error) throw ownedRes.error;
  if (memberRes.error) throw memberRes.error;
  return { owned: (ownedRes.data ?? []) as AlbumRow[], members: (memberRes.data ?? []) as MemberRow[] };
}

/** Albums the user joined, with their owners' names (collections, then profiles). */
async function fetchJoinedRows(
  joinedIds: string[]
): Promise<{ joined: AlbumRow[]; ownerNames: Map<string, string | null> }> {
  if (joinedIds.length === 0) return { joined: [], ownerNames: new Map() };
  const { data, error } = await supabase
    .from("collections")
    .select(`${ALBUM_COLUMNS}, collection_moments(moment_id, added_at)`)
    .in("id", joinedIds)
    .order("created_at", { ascending: true });
  if (error) throw error;
  const joined = (data ?? []) as AlbumRow[];
  const ownerNames = await fetchOwnerNames(joined.map((r) => r.user_id));
  return { joined, ownerNames };
}

function toAlbums(owned: AlbumRow[], joined: AlbumRow[], ownerNames: Map<string, string | null>): Album[] {
  const ownedIds = new Set(owned.map((r) => r.id));
  return [
    ...owned.map((row) => mapAlbumRow(row, "owner")),
    ...joined.filter((row) => !ownedIds.has(row.id)).map((row) => mapAlbumRow(row, "member", ownerNames.get(row.user_id))),
  ];
}

export async function fetchAlbums(userId: string): Promise<Album[]> {
  const { owned, members } = await fetchOwnedAndMemberRows(userId);
  const { joined, ownerNames } = await fetchJoinedRows(members.map((m) => m.collection_id));
  return toAlbums(owned, joined, ownerNames);
}

export interface AlbumsOverview {
  albums: Album[];
  /** Shared albums' new-moment counts since the user last opened them. */
  newCounts: Record<string, number>;
  /** Up to four song artworks per album (see fetchAlbumArtworks); invited-to albums too. */
  artworks: Record<string, string[]>;
  /** Friends' invites waiting for Join / Not now, newest first (Albums → Shared). */
  invites: AlbumInvite[];
}

/**
 * Everything the Albums screen (and the You tab's album row) shows, in two
 * round trips on the critical path: owned + membership rows and pending
 * invites, then the joined albums (and their owners' names) alongside the
 * artworks and the inviters' names.
 */
export async function fetchAlbumsOverview(userId: string): Promise<AlbumsOverview> {
  const [{ owned, members }, inviteRows] = await Promise.all([
    fetchOwnedAndMemberRows(userId),
    fetchPendingInviteRows(userId),
  ]);
  const joinedIds = members.map((m) => m.collection_id);
  const inAlbum = new Set([...owned.map((r) => r.id), ...joinedIds]);
  const pending = mapPendingInvites(inviteRows, inAlbum, new Map());
  // A joined album's cover isn't known yet, so ask for all of them; the
  // per-album limit keeps that cheap.
  const artworkIds = [
    ...owned.filter((r) => !r.cover_photo_url).map((r) => r.id),
    ...joinedIds,
    ...pending.filter((i) => !i.coverPhotoUrl).map((i) => i.collectionId),
  ];
  const [{ joined, ownerNames }, artworks, senderNames] = await Promise.all([
    fetchJoinedRows(joinedIds),
    fetchAlbumArtworks(artworkIds),
    pending.length > 0
      ? fetchOwnerNames(pending.map((i) => i.fromUserId))
      : Promise.resolve(new Map<string, string | null>()),
  ]);
  const activity = buildAlbumActivity(owned, joined, members, ownerNames);
  return {
    albums: toAlbums(owned, joined, ownerNames),
    newCounts: Object.fromEntries(activity.map((a) => [a.collectionId, a.newMomentCount])),
    artworks,
    invites: mapPendingInvites(inviteRows, inAlbum, senderNames),
  };
}

/**
 * The You tab's album row: albums with something new first, then the most
 * recently made, cut to `limit`. Derived from the overview so both screens can
 * share one query.
 */
export function selectAlbumsPreview(
  overview: Pick<AlbumsOverview, "albums" | "newCounts" | "artworks">,
  limit: number
) {
  const { albums, newCounts, artworks } = overview;
  const preview = [...albums]
    .sort(
      (a, b) =>
        (newCounts[b.id] ?? 0) - (newCounts[a.id] ?? 0) ||
        b.createdAt.localeCompare(a.createdAt)
    )
    .slice(0, limit);
  return { total: albums.length, preview, artworks, newCounts };
}

export async function createAlbum(userId: string, name: string, isShared = false): Promise<Album> {
  const { data, error } = await supabase
    .from("collections")
    .insert({ user_id: userId, name, is_public: isShared })
    .select(ALBUM_COLUMNS)
    .single();

  if (error) throw error;
  return mapAlbumRow(data as AlbumRow, "owner");
}

export async function convertAlbumToShared(id: string): Promise<void> {
  // Linked photos (1.4): members will see these moments, so upload the
  // originals of the caller's linked photos first.
  await ensureFullMediaForAlbumMoments(id);
  const { error } = await supabase
    .from("collections")
    .update({ is_public: true })
    .eq("id", id);
  if (error) throw error;
}

/**
 * Shared albums need a guest user before wedding guests can contribute. The
 * edge function is idempotent (it returns the existing one), so this is safe
 * to retry. `functions.invoke` doesn't throw on a non-2xx status; it returns
 * the error, so check it.
 */
export async function ensureAlbumGuestUser(collectionId: string): Promise<void> {
  const { error } = await supabase.functions.invoke("create-guest-user", {
    body: { collectionId },
  });
  if (error) throw error;
}

/** Whether an owned shared album still lacks its guest user (a failed or skipped setup). */
export async function albumNeedsGuestUser(collectionId: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("collections")
    .select("guest_user_id")
    .eq("id", collectionId)
    .maybeSingle();
  if (error) throw error;
  return !!data && !data.guest_user_id;
}

/** Best-effort removal of a cover image from the public bucket. */
async function removeCoverObject(path: string | null | undefined): Promise<void> {
  if (!path) return;
  const { error } = await supabase.storage.from(COVER_BUCKET).remove([path]);
  if (error && __DEV__) console.warn("[albums] failed to delete cover:", error.message);
}

/**
 * Delete an album and its cover image. The bucket is public, so the image has
 * to go with the row (CLAUDE.md). The cover is removed only once the row
 * delete has succeeded.
 *
 * An album with a guest user also holds guest contributions, which only the
 * server can clean up (rows and photos). That runs first, and a failure stops
 * the delete so it can be retried; deleting the album first would leave them
 * behind with nothing pointing at them.
 */
export async function deleteAlbum(id: string): Promise<void> {
  const { data: album, error: lookupError } = await supabase
    .from("collections")
    .select("guest_user_id")
    .eq("id", id)
    .maybeSingle();
  if (lookupError) throw lookupError;
  if (album?.guest_user_id) {
    const { error: cleanupError } = await supabase.functions.invoke("delete-guest-moments", {
      body: { collectionId: id },
    });
    if (cleanupError) throw cleanupError;
  }

  const { data, error } = await supabase
    .from("collections")
    .delete()
    .eq("id", id)
    .select("cover_photo_url");
  if (error) throw error;
  await Promise.all((data ?? []).map((row: any) => removeCoverObject(row.cover_photo_url)));
}

export async function addMomentToAlbum(
  collectionId: string,
  momentId: string,
  addedByUserId: string
): Promise<void> {
  // Linked photos (1.4): a shared album's members see the originals; a
  // private album doesn't need them uploaded.
  await ensureFullMediaForAlbum(collectionId, momentId, addedByUserId);
  const { error } = await supabase
    .from("collection_moments")
    .insert({ collection_id: collectionId, moment_id: momentId, added_by_user_id: addedByUserId });
  // Already in the album (the primary key is the pair): what was asked for.
  // A retried save whose first try landed adds it a second time.
  if (error && error.code !== "23505") throw error;
}

// Keeps each `.in()` filter's URL well short of request-line limits.
const BULK_ID_CHUNK = 100;

/**
 * Select mode's Add to album: every moment not already in the album, in one
 * insert. Shared albums get the moments' linked originals uploaded first, as
 * addMomentToAlbum does. Throws on any failure, adding none (the insert is
 * one statement), so the selection can be kept and retried.
 */
export async function addMomentsToAlbum(
  collectionId: string,
  momentIds: readonly string[],
  addedByUserId: string
): Promise<{ added: string[]; skipped: string[] }> {
  const existing: string[] = [];
  for (let i = 0; i < momentIds.length; i += BULK_ID_CHUNK) {
    const { data, error } = await supabase
      .from("collection_moments")
      .select("moment_id")
      .eq("collection_id", collectionId)
      .in("moment_id", momentIds.slice(i, i + BULK_ID_CHUNK));
    if (error) throw error;
    for (const r of (data ?? []) as { moment_id: string }[]) existing.push(r.moment_id);
  }
  const { toAdd, skipped } = planAlbumAdd(momentIds, existing);
  if (toAdd.length === 0) return { added: [], skipped };

  const { data: album, error: albumError } = await supabase
    .from("collections")
    .select("is_public")
    .eq("id", collectionId)
    .maybeSingle();
  if (albumError) throw albumError;
  if (album?.is_public) {
    for (const id of toAdd) await ensureFullMedia(id, addedByUserId);
  }

  const { error } = await supabase
    .from("collection_moments")
    .insert(toAdd.map((id) => ({ collection_id: collectionId, moment_id: id, added_by_user_id: addedByUserId })));
  if (error) throw error;
  return { added: toAdd, skipped };
}

export async function removeMomentFromAlbum(collectionId: string, momentId: string): Promise<void> {
  const { error } = await supabase
    .from("collection_moments")
    .delete()
    .eq("collection_id", collectionId)
    .eq("moment_id", momentId);
  if (error) throw error;
}

/**
 * The album screen's select mode: take these moments out of the album, a
 * chunk per statement. Returns the ids actually removed: the delete policy
 * skips rows this user may not remove without an error, so the caller learns
 * what went from the rows that come back. Throws on a failed request.
 */
export async function removeMomentsFromAlbum(
  collectionId: string,
  momentIds: readonly string[]
): Promise<string[]> {
  const removed: string[] = [];
  for (let i = 0; i < momentIds.length; i += BULK_ID_CHUNK) {
    const { data, error } = await supabase
      .from("collection_moments")
      .delete()
      .eq("collection_id", collectionId)
      .in("moment_id", momentIds.slice(i, i + BULK_ID_CHUNK))
      .select("moment_id");
    if (error) throw error;
    for (const r of (data ?? []) as { moment_id: string }[]) removed.push(r.moment_id);
  }
  return removed;
}

// ─── Invites ─────────────────────────────────────────────────────────────────

/**
 * A lightweight preview of a shared album for the join screen. Returns null
 * only when no shared album has this code; any other failure (offline, a
 * timeout) throws so the screen can offer a retry instead of calling a working
 * link dead.
 */
export async function fetchAlbumByInviteCode(inviteCode: string): Promise<AlbumPreview | null> {
  const { data: album, error } = await supabase
    .from("collections")
    .select("id, user_id, name, is_public, invite_code, collection_moments(moment_id)")
    .eq("invite_code", inviteCode)
    .eq("is_public", true)
    .maybeSingle();

  if (error) throw error;
  if (!album) return null;

  const ownerNames = await fetchOwnerNames([album.user_id]);

  return {
    id: album.id,
    name: album.name,
    ownerId: album.user_id,
    ownerName: ownerNames.get(album.user_id) ?? null,
    momentCount: (album.collection_moments ?? []).length,
    isPublic: album.is_public,
    inviteCode: album.invite_code,
  };
}

/** Postgres error codes the join insert can fail with. */
const UNIQUE_VIOLATION = "23505";
const RLS_VIOLATION = "42501";

/**
 * Add the current user to a shared album and return it. Only shared albums can
 * be joined; if the album stopped being shared after the preview loaded, the
 * insert is refused and this throws AlbumUnavailableError. Joining an album
 * you're already in is treated as success.
 */
export async function joinAlbum(inviteCode: string, userId: string): Promise<Album> {
  const preview = await fetchAlbumByInviteCode(inviteCode);
  if (!preview) throw new AlbumUnavailableError();

  const { error } = await supabase
    .from("collection_members")
    .insert({ collection_id: preview.id, user_id: userId });

  if (error) {
    if (error.code === RLS_VIOLATION) throw new AlbumUnavailableError();
    if (error.code !== UNIQUE_VIOLATION) throw error;
  }

  return {
    id: preview.id,
    userId: preview.ownerId,
    name: preview.name,
    createdAt: new Date().toISOString(),
    momentCount: preview.momentCount,
    isPublic: preview.isPublic,
    inviteCode: preview.inviteCode,
    role: "member",
    ownerName: preview.ownerName ?? undefined,
  };
}

// ─── Invites from the friend picker (album basics, 2026-11-20) ───────────────
// The owner invites a friend from the share sheet; the friend answers in
// Albums → Shared. Server side: 20261121010000_album_invites.sql. Until it's
// applied, reads come back empty / unavailable and the UI hides itself
// (isMissingInviteBackend in lib/albumInvites.ts).

const INVITES_TABLE = "collection_friend_invites";

/** The user's pending invite rows with their albums; empty when the server has no invites yet. */
async function fetchPendingInviteRows(userId: string): Promise<PendingInviteRow[]> {
  const { data, error } = await supabase
    .from(INVITES_TABLE)
    .select("collection_id, from_user, created_at, collections(id, name, cover_photo_url, is_public)")
    .eq("to_user", userId)
    .eq("status", "pending")
    .order("created_at", { ascending: false });
  if (error) {
    if (isMissingInviteBackend(error)) return [];
    throw error;
  }
  return (data ?? []) as unknown as PendingInviteRow[];
}

/**
 * How many invites are waiting (the Albums tab dot). Leaves out albums the
 * user already joined some other way, as the Shared pane does.
 */
export async function fetchPendingAlbumInviteCount(userId: string): Promise<number> {
  const [rows, memberRes] = await Promise.all([
    fetchPendingInviteRows(userId),
    supabase.from("collection_members").select("collection_id").eq("user_id", userId),
  ]);
  if (rows.length === 0) return 0;
  if (memberRes.error) throw memberRes.error;
  const joined = new Set(((memberRes.data ?? []) as { collection_id: string }[]).map((r) => r.collection_id));
  return pendingInviteCount(rows, joined);
}

/**
 * Who the owner has already invited to this album (pending, or answered Not
 * now; the owner isn't told which). null when the server has no invites yet:
 * the share sheet then hides "Invite friends".
 */
export async function fetchAlbumInviteeIds(collectionId: string): Promise<Set<string> | null> {
  // Through an RPC: the owner may know who was asked, not who said Not now.
  const { data, error } = await supabase.rpc("get_album_invitee_ids", { p_collection_id: collectionId });
  if (error) {
    if (isMissingInviteBackend(error)) return null;
    throw error;
  }
  return new Set(((data ?? []) as string[]).filter((id) => typeof id === "string"));
}

/**
 * Invite one friend to a shared album (owner only), then push them. The
 * server skips non-friends, members and anyone already invited, so
 * "already_invited" covers all of those. The push is best-effort on top: a
 * failed push doesn't undo or misreport the invite, and notify-social sends at
 * most one per invite.
 */
export async function inviteFriendToAlbum(
  collectionId: string,
  friendId: string
): Promise<"invited" | "already_invited"> {
  const { data, error } = await supabase.rpc("invite_to_album", {
    p_collection_id: collectionId,
    p_friend_ids: [friendId],
  });
  if (error) throw error;
  if (typeof data !== "number" || data < 1) return "already_invited";
  void supabase.functions
    .invoke("notify-social", {
      body: { type: "album_invite", toUserId: friendId, collectionId },
    })
    .catch(() => {});
  return "invited";
}

/**
 * Join / Not now on an invite. Join adds the user as a member through the
 * same rule as joining by link. "unavailable": the album is gone or no longer
 * shared; "no_invite": the invite was withdrawn or already used.
 */
export async function respondToAlbumInvite(collectionId: string, accept: boolean): Promise<RespondStatus> {
  const { data, error } = await supabase.rpc("respond_to_album_invite", {
    p_collection_id: collectionId,
    p_accept: accept,
  });
  if (error) throw error;
  return parseRespondStatus(data);
}

// Remove the current user from a shared album
export async function leaveAlbum(collectionId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("collection_members")
    .delete()
    .eq("collection_id", collectionId)
    .eq("user_id", userId);
  if (error) throw error;
}

/**
 * Every member of an album, in join order (owner use only). Paged past the
 * row cap; throws when the members or their names don't load, so the sheet
 * shows an error instead of "No one else has joined yet".
 */
export async function fetchAlbumMembers(collectionId: string): Promise<AlbumMember[]> {
  const data = await fetchAllRows<any>((from, to) =>
    supabase
      .from("collection_members")
      .select("user_id, joined_at")
      .eq("collection_id", collectionId)
      .order("joined_at", { ascending: true })
      .order("user_id", { ascending: true })
      .range(from, to)
  );
  if (data.length === 0) return [];

  const profiles = await fetchProfilesByIds(data.map((r: any) => r.user_id));

  return data.map((r: any) => {
    const profile = profiles.get(r.user_id);
    return {
      userId: r.user_id,
      displayName: profile?.display_name ?? null,
      avatarUrl: profile?.avatar_url ?? null,
      username: profile?.username ?? null,
      joinedAt: r.joined_at,
    };
  });
}

// Remove a specific member from an album (owner use only)
export async function removeAlbumMember(collectionId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("collection_members")
    .delete()
    .eq("collection_id", collectionId)
    .eq("user_id", userId);
  if (error) throw error;
}

// ─── Shared-album activity ───────────────────────────────────────────────────

export interface SharedAlbumActivity {
  collectionId: string;
  name: string;
  role: 'owner' | 'member';
  ownerName?: string;
  inviteCode?: string;
  totalMoments: number;
  newMomentCount: number;
  latestAddedAt: string | null;
  coverPhotoUrl?: string;
}

function activityFor(
  row: AlbumRow,
  role: "owner" | "member",
  lastViewed: string | null,
  ownerName?: string | null
): SharedAlbumActivity {
  const moments = row.collection_moments ?? [];
  const newCount = lastViewed
    ? moments.filter((m) => (m.added_at ?? "") > lastViewed).length
    : moments.length;
  const latest = moments.reduce<string | null>(
    (max, m) => (m.added_at && (!max || m.added_at > max) ? m.added_at : max),
    null
  );
  return {
    collectionId: row.id,
    name: row.name,
    role,
    ...(role === "member" ? { ownerName: ownerName ?? undefined } : {}),
    inviteCode: row.invite_code ?? undefined,
    totalMoments: moments.length,
    newMomentCount: newCount,
    latestAddedAt: latest,
    coverPhotoUrl: row.cover_photo_url ?? undefined,
  };
}

/**
 * Shared albums the user is in, with new-moment counts since their last visit.
 * "New" = added_at > last_viewed_at (members) or > owner_last_viewed_at
 * (owners), falling back to joined_at / created_at when never viewed. Owned
 * albums count only while shared: nobody else can add to a personal one.
 * Sorted by most recent addition; joined albums with nothing in them are left
 * out, and an album that's both owned and joined counts once, as owned.
 */
export function buildAlbumActivity(
  owned: AlbumRow[],
  joined: AlbumRow[],
  members: MemberRow[],
  ownerNames: Map<string, string | null>
): SharedAlbumActivity[] {
  const memberMap = new Map(members.map((r) => [r.collection_id, r]));
  const ownedActivity = owned
    .filter((row) => row.is_public)
    .map((row) => activityFor(row, "owner", row.owner_last_viewed_at ?? row.created_at ?? null));
  const joinedActivity = joined.map((row) => {
    const membership = memberMap.get(row.id);
    return activityFor(
      row,
      "member",
      membership?.last_viewed_at ?? membership?.joined_at ?? null,
      ownerNames.get(row.user_id)
    );
  });

  const seen = new Set<string>();
  return [...ownedActivity, ...joinedActivity]
    .filter((c) => {
      if (seen.has(c.collectionId)) return false;
      seen.add(c.collectionId);
      return c.role === 'owner' || c.totalMoments > 0;
    })
    .sort((a, b) => {
      if (!a.latestAddedAt) return 1;
      if (!b.latestAddedAt) return -1;
      return b.latestAddedAt.localeCompare(a.latestAddedAt);
    });
}

export async function fetchSharedAlbumActivity(userId: string): Promise<SharedAlbumActivity[]> {
  const { owned, members } = await fetchOwnedAndMemberRows(userId);
  const { joined, ownerNames } = await fetchJoinedRows(members.map((m) => m.collection_id));
  return buildAlbumActivity(owned, joined, members, ownerNames);
}

// Mark a shared album as viewed now — clears its new-moment badge.
export async function markAlbumViewed(
  collectionId: string,
  userId: string,
  role: 'owner' | 'member'
): Promise<void> {
  const now = new Date().toISOString();
  if (role === 'owner') {
    const { error } = await supabase
      .from("collections")
      .update({ owner_last_viewed_at: now })
      .eq("id", collectionId)
      .eq("user_id", userId);
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("collection_members")
      .update({ last_viewed_at: now })
      .eq("collection_id", collectionId)
      .eq("user_id", userId);
    if (error) throw error;
  }
}

// ─── Album detail ────────────────────────────────────────────────────────────

// Fetch all moments across all contributors in a shared album via a single
// server-side join (get_shared_collection_moments RPC), avoiding 3 serial queries.
// Other people's moments come back as the shared view (no place, people or
// link token); with the viewer's id that's applied on the device too.
export async function fetchSharedAlbumMoments(collectionId: string, viewerId?: string): Promise<Moment[]> {
  const { data, error } = await supabase.rpc("get_shared_collection_moments", {
    p_collection_id: collectionId,
  });
  if (error) throw error;
  return (data ?? []).map((row: any) => {
    const mapped = mapRowToMoment(row);
    const moment = viewerId ? shapeForViewer(mapped, viewerId) : mapped;
    moment.contributorName = row.contributor_name ?? null;
    return moment;
  });
}

/** Newest first; undated moments last, then by when they were written. */
export function compareAlbumMoments(a: Moment, b: Moment): number {
  if (a.momentDate !== b.momentDate) {
    if (!a.momentDate) return 1;
    if (!b.momentDate) return -1;
    return b.momentDate.localeCompare(a.momentDate);
  }
  return (b.createdAt ?? "").localeCompare(a.createdAt ?? "");
}

/**
 * A personal album's moments, read through its collection_moments rows so the
 * request doesn't grow with the album (an `.in("id", …)` list would).
 */
async function fetchPersonalAlbumMoments(collectionId: string): Promise<Moment[]> {
  const { data, error } = await supabase
    .from("collection_moments")
    .select(`moments(${MOMENT_CARD_COLUMNS})`)
    .eq("collection_id", collectionId);
  if (error) throw error;
  return (data ?? [])
    .map((r: any) => r.moments)
    .filter(Boolean)
    .map(mapRowToMoment)
    .sort(compareAlbumMoments);
}

export interface AlbumDetail {
  album: Album;
  moments: Moment[];
}

/**
 * One album and its moments for the detail screen, in two round trips: the
 * album row and the user's membership together, then the moments and (for a
 * joined album) the owner's name together. Throws AlbumNotFoundError only when
 * the album is gone or the user isn't its owner or a member; anything else
 * (offline, a timeout) throws the original error so the screen can retry.
 */
export async function fetchAlbumDetail(id: string, userId: string): Promise<AlbumDetail> {
  const [albumRes, memberRes] = await Promise.all([
    supabase.from("collections").select(ALBUM_COLUMNS).eq("id", id).maybeSingle(),
    supabase
      .from("collection_members")
      .select("collection_id")
      .eq("collection_id", id)
      .eq("user_id", userId)
      .maybeSingle(),
  ]);
  if (albumRes.error) throw albumRes.error;
  if (memberRes.error) throw memberRes.error;

  const row = albumRes.data as AlbumRow | null;
  if (!row) throw new AlbumNotFoundError();
  const role = row.user_id === userId ? "owner" : memberRes.data ? "member" : null;
  // Shared albums are readable by anyone with the id; this screen is for
  // their owner and members.
  if (!role) throw new AlbumNotFoundError();

  const [moments, ownerNames] = await Promise.all([
    row.is_public ? fetchSharedAlbumMoments(id, userId) : fetchPersonalAlbumMoments(id),
    role === "member" ? fetchOwnerNames([row.user_id]) : Promise.resolve(new Map<string, string | null>()),
  ]);

  const album = mapAlbumRow(row, role, ownerNames.get(row.user_id));
  album.momentCount = moments.length;
  album.momentIds = moments.map((m) => m.id);
  return { album, moments };
}

// ─── Covers ──────────────────────────────────────────────────────────────────

/**
 * The id to hand uploadAlbumCover for a new cover. A fresh name per upload
 * means a changed cover gets a new URL; reusing one path kept serving the old
 * image from the image and CDN caches.
 */
export function albumCoverKey(collectionId: string, now: number = Date.now()): string {
  return `${collectionId}-${now.toString(36)}`;
}

/**
 * Point an album at a new cover (or none) and delete the object it replaces.
 * The old object goes only after the row update succeeds, so a failed update
 * never leaves the album pointing at a deleted image.
 */
export async function updateAlbumCover(
  collectionId: string,
  path: string | null,
  previousPath?: string | null
): Promise<void> {
  const { error } = await supabase
    .from("collections")
    .update({ cover_photo_url: path })
    .eq("id", collectionId);
  if (error) throw error;
  if (previousPath && previousPath !== path) await removeCoverObject(previousPath);
}

export async function renameAlbum(collectionId: string, name: string): Promise<void> {
  const { error } = await supabase
    .from("collections")
    .update({ name })
    .eq("id", collectionId);
  if (error) throw error;
}

/**
 * Up to four distinct song artworks per album, most recently added first: the
 * album's face when it has no cover photo (Phase 1, replacing the gradient
 * placeholder). Members can read these rows through the collection RLS.
 *
 * The embedded rows are limited per album on the server, so a large shared
 * album costs the same as a small one.
 */
/**
 * Up to four song artworks per album, newest added first, through
 * get_album_artworks (20261123000000): albums you own, have joined, or have
 * an open invite to. DB-2 makes moments owner-only, so other people's
 * moments in a shared album can't be read from the table. Until that
 * function is on the database, the direct read it replaces.
 */
export async function fetchAlbumArtworks(albumIds: string[]): Promise<Record<string, string[]>> {
  if (albumIds.length === 0) return {};
  const { data, error } = await supabase.rpc("get_album_artworks", { p_collection_ids: albumIds });
  if (isMissingFunctionError(error)) return fetchAlbumArtworksDirect(albumIds);
  if (error) throw error;
  const byAlbum: Record<string, string[]> = {};
  for (const row of (data ?? []) as { collection_id: string; artwork_urls: string[] | null }[]) {
    const urls = (row.artwork_urls ?? []).filter(Boolean).slice(0, ARTWORKS_PER_ALBUM);
    if (urls.length > 0) byAlbum[row.collection_id] = urls;
  }
  return byAlbum;
}

/** The read get_album_artworks replaces; only until that function is applied. */
async function fetchAlbumArtworksDirect(albumIds: string[]): Promise<Record<string, string[]>> {
  const { data, error } = await supabase
    .from("collections")
    .select("id, collection_moments(added_at, moments(song_artwork_url))")
    .in("id", albumIds)
    .order("added_at", { referencedTable: "collection_moments", ascending: false })
    .limit(ARTWORK_ROWS_PER_ALBUM, { referencedTable: "collection_moments" });
  if (error) throw error;
  return pickAlbumArtworks((data ?? []) as any[]);
}

/** Up to four distinct artwork URLs per album, keeping the rows' order. */
export function pickAlbumArtworks(
  rows: { id: string; collection_moments?: { moments?: { song_artwork_url?: string | null } | null }[] | null }[]
): Record<string, string[]> {
  const byAlbum: Record<string, string[]> = {};
  for (const row of rows) {
    const list: string[] = [];
    for (const cm of row.collection_moments ?? []) {
      const url = cm.moments?.song_artwork_url;
      if (!url || list.includes(url)) continue;
      list.push(url);
      if (list.length === ARTWORKS_PER_ALBUM) break;
    }
    if (list.length > 0) byAlbum[row.id] = list;
  }
  return byAlbum;
}
