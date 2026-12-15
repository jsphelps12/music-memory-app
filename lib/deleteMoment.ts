import { supabase } from "@/lib/supabase";
import { deleteMomentPhotos } from "@/lib/storage";
import { deleteVoice } from "@/lib/voiceStorage";
import { markTimelineDeleted } from "@/lib/timelineRefresh";
import type { Moment, MomentCardData } from "@/types";

/** The storage objects a deleted row pointed at. */
export interface DeletedMedia {
  photoPaths: string[];
  thumbnailPaths: string[];
  voicePaths: string[];
}

type DeletedRow = { photo_urls?: string[] | null; photo_thumbnails?: string[] | null; voice_path?: string | null };

/**
 * What to remove from storage after a delete: every path the deleted row held,
 * plus whatever the caller's copy of the moment holds. The row is the truth
 * (a screen loaded before a share doesn't know the original ensureFullMedia
 * uploaded since); the caller's copy only adds paths, for a delete that
 * returned no row. Duplicates are dropped. Pure; tested.
 */
export function mediaToDelete(
  rows: readonly DeletedRow[],
  snapshot: Pick<MomentCardData, "photoUrls" | "photoThumbnails"> & Pick<Partial<Moment>, "voicePath">
): DeletedMedia {
  const unique = (paths: (string | null | undefined)[]) => [...new Set(paths.filter((p): p is string => !!p))];
  return {
    photoPaths: unique([...rows.flatMap((r) => r.photo_urls ?? []), ...snapshot.photoUrls]),
    thumbnailPaths: unique([...rows.flatMap((r) => r.photo_thumbnails ?? []), ...snapshot.photoThumbnails]),
    voicePaths: unique([...rows.map((r) => r.voice_path), snapshot.voicePath]),
  };
}

/**
 * Delete a moment row plus everything that must go with it: the storage
 * objects (the photo bucket is public and URLs are guessable, so orphans
 * stay readable forever; the voice recording goes with its moment too) and
 * the timeline stale signal. The delete hands back the row's photo and voice
 * paths, so cleanup works from what the row held when it went, not from the
 * caller's possibly older copy (card rows don't carry `voice_path` at all).
 *
 * Callers own the confirmation UI, analytics capture, and query-cache
 * invalidation — those differ per screen.
 */
export async function deleteMomentWithCleanup(
  moment: Pick<MomentCardData, "id" | "photoUrls" | "photoThumbnails"> & Pick<Partial<Moment>, "voicePath">
): Promise<{ error: Error | null }> {
  const { data, error } = await supabase
    .from("moments")
    .delete()
    .eq("id", moment.id)
    .select("photo_urls, photo_thumbnails, voice_path");
  if (error) return { error };

  // Row is gone — now remove the objects, or they stay publicly readable at
  // their deterministic URLs forever.
  const media = mediaToDelete((data ?? []) as DeletedRow[], moment);
  void deleteMomentPhotos(media.photoPaths, media.thumbnailPaths);
  void deleteVoice(media.voicePaths);
  markTimelineDeleted(moment.id);
  return { error: null };
}

/**
 * The typed failures delete-guest-moments reports in its JSON body, mapped to
 * messages friendlyError() recognises.
 */
export function guestDeleteErrorMessage(body: unknown): string | null {
  const code = (body as { error?: unknown } | null)?.error;
  if (code === "forbidden") return "permission denied";
  if (code === "not_found") return "no rows found";
  return null;
}

/** On a non-2xx response functions-js puts the Response on `error.context`. */
async function readFunctionErrorBody(error: unknown): Promise<unknown> {
  const context = (error as { context?: { json?: () => Promise<unknown> } } | null)?.context;
  if (!context || typeof context.json !== "function") return null;
  try {
    return await context.json();
  } catch {
    return null;
  }
}

/**
 * An album owner removing a guest's contribution. Guest photos live outside
 * the owner's storage folder, so the owner's session can't remove them; the
 * delete-guest-moments edge function removes the photos and then the row with
 * the service role, after checking the caller owns the album. Never delete a
 * guest moment's row from the client: with the row gone there's nothing left
 * to clean the photos up from.
 */
export async function deleteGuestMoment(momentId: string): Promise<{ error: Error | null }> {
  const { data, error } = await supabase.functions.invoke("delete-guest-moments", {
    body: { momentId },
  });
  if (!error && !data?.error) return { error: null };
  const body = error ? await readFunctionErrorBody(error) : data;
  const message = guestDeleteErrorMessage(body);
  if (message) return { error: new Error(message) };
  return { error: error ?? new Error(String(data?.error ?? "Unknown error")) };
}
