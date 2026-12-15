import * as Sentry from "@sentry/react-native";
import * as Crypto from "expo-crypto";
import { supabase } from "@/lib/supabase";
import { getProvider } from "@/lib/providers";
import { uploadMomentPhotos, deleteMomentPhotos, type UploadedMomentPhotos } from "@/lib/storage";
import { addMomentToAlbum } from "@/lib/albums";
import { Song, Album, Moment, type PersonLink } from "@/types";
import { syncMomentPeopleLinks } from "@/lib/momentPeopleLinks";
import { mapRowToMoment } from "@/lib/moments";
import { momentRowFields, songIdentityChanged, voiceColumns, type MomentFieldsInput } from "@/lib/momentRow";
import { buildPhotoColumns, newPhotoUris, type EditedPhoto, type PhotoColumns } from "@/lib/photoOrder";
import { refsColumn, type MediaRefs } from "@/lib/linkedMedia";
import { cloudIdsFor } from "@/modules/now-playing";
import { EMPTY_SONG_LOOKUP, songMetadataColumns, type SongLookup } from "@/lib/songMetadata";
import { writeMomentRow } from "@/lib/optionalColumns";
import type { CaptureSource } from "@/lib/captureSource";
import type { LocalVoice } from "@/lib/voice";
import { deleteVoice, uploadVoice } from "@/lib/voiceStorage";

/**
 * Write the moment's "Who was there" links (lib/momentPeopleLinks.ts) after
 * its row is saved. Never fails the save: a missing table (migration not
 * applied yet) is skipped, anything else goes to Sentry and the names stay
 * on the moment as plain text.
 */
async function savePeopleLinks(input: {
  momentId: string;
  ownerId: string;
  people: readonly string[];
  before: readonly PersonLink[];
  after: readonly PersonLink[];
}): Promise<void> {
  try {
    await syncMomentPeopleLinks(input);
  } catch (e) {
    Sentry.captureException(e, { tags: { area: "people_links" } });
  }
}

/** The time-of-day label a moment captured at `at` gets. Pure; tested. */
export function timeOfDay(at: Date): string {
  const hour = at.getHours();
  if (hour >= 5 && hour < 12) return "Morning";
  if (hour >= 12 && hour < 17) return "Afternoon";
  if (hour >= 17 && hour < 21) return "Evening";
  return "Late Night";
}

/**
 * The song's preview and catalog details (genre, release date, ids, length;
 * lib/songMetadata.ts). Never rejects: a failed lookup never fails a save, it
 * just leaves those columns null. Capture starts it when the song is picked
 * and hands the promise in. Providers without catalog details (Spotify) give
 * the preview only.
 */
export function lookupPreview(song: Song): Promise<SongLookup> {
  const provider = getProvider(song.provider);
  const lookup = provider.lookupSong
    ? provider.lookupSong(song)
    : provider.fetchPreviewUrl(song).then((previewUrl) => ({ ...EMPTY_SONG_LOOKUP, previewUrl }));
  return lookup.catch(() => EMPTY_SONG_LOOKUP);
}

export interface UploadedMedia {
  photos: UploadedMomentPhotos;
  /** The voice recording's storage path, or null with none. */
  voicePath: string | null;
}

/**
 * Upload a moment's photos and its voice recording side by side. All or
 * nothing: if either fails, whatever did upload is deleted again and the
 * first error is thrown, so a failed save leaves nothing behind.
 */
async function uploadMomentMedia(
  userId: string,
  momentId: string,
  photos: string[],
  linked: boolean[],
  voiceUri: string | null | undefined
): Promise<UploadedMedia> {
  const [photoResult, voiceResult] = await Promise.allSettled([
    uploadMomentPhotos(userId, photos, linked),
    voiceUri ? uploadVoice(userId, momentId, voiceUri) : Promise.resolve(null),
  ]);
  if (photoResult.status === "rejected") {
    if (voiceResult.status === "fulfilled") void deleteVoice([voiceResult.value]);
    throw photoResult.reason;
  }
  if (voiceResult.status === "rejected") {
    void deleteMomentPhotos(photoResult.value.photoPaths, photoResult.value.thumbnailPaths);
    throw voiceResult.reason;
  }
  return { photos: photoResult.value, voicePath: voiceResult.value };
}

export interface SaveMomentInput extends MomentFieldsInput {
  userId: string;
  photos: string[];
  /**
   * Per photo, its Photos library id when it came from the library (picker,
   * suggestion strip, Last week). Those are linked, not uploaded (1.4): only
   * a thumbnail goes up, and the moment keeps the iCloud id.
   */
  photoAssetIds?: (string | null)[];
  /** Per photo, the length in ms when it's a video's poster (1.4): linked, never uploaded. */
  photoVideoDurations?: (number | null)[];
  selectedAlbum?: Album | null;
  /**
   * A preview lookup already started when the song was picked. Pass the
   * promise itself, not its result, so photo uploads don't wait on it.
   */
  prefetchedPreview?: Promise<SongLookup | null> | null;
  weatherResult?: { tempF: number; condition: string } | null;
  /** How the moment was captured (lib/captureSource.ts). */
  captureSource?: CaptureSource | null;
  /** Names in `people` linked to friends (written after the row; never blocks the save). */
  peopleLinks?: PersonLink[];
  /** A voice recording on this phone (lib/voice.ts): uploaded alongside the photos. */
  voiceUri?: string | null;
  voiceDurationMs?: number | null;
  /**
   * The moment's id, when the caller picked it (the offline outbox,
   * lib/outbox.ts): a retry of the same moment reuses it, so it can never
   * save twice. Left out, a new one is picked here.
   */
  momentId?: string;
  /**
   * When the moment was captured, as epoch ms, when that wasn't just now (the
   * outbox saving it later). Its time of day and created_at come from it.
   * Left out, they're now and the database's default.
   */
  capturedAt?: number;
}

/**
 * When the moment counts as captured, or null for "now". A time in the future
 * (the phone's clock moved since) counts as now. Pure; tested.
 */
export function captureTime(capturedAt: number | undefined, now: number): number | null {
  if (typeof capturedAt !== "number" || !Number.isFinite(capturedAt)) return null;
  return capturedAt < now ? capturedAt : null;
}

export interface SaveMomentResult {
  id: string;
  moment: Moment;
  secondaryFailures: string[];
}

/**
 * After a write reported an error, read the row back to learn whether it
 * landed anyway (a response can be lost after the database committed).
 * Returns the row, null when it is confirmed absent, or "unknown" when the
 * check itself failed.
 */
async function readBack(id: string): Promise<Record<string, any> | null | "unknown"> {
  const { data, error } = await supabase.from("moments").select("*").eq("id", id).maybeSingle();
  if (error) return "unknown";
  return data ?? null;
}

export async function saveMoment(input: SaveMomentInput): Promise<SaveMomentResult> {
  Sentry.addBreadcrumb({
    category: "moment",
    message: "save_moment started",
    level: "info",
    data: { photoCount: input.photos.length, song: input.song.title, hasAlbum: !!input.selectedAlbum, hasVoice: !!input.voiceUri },
  });

  // The preview lookup and the uploads run side by side; neither waits on the other.
  const previewPromise: Promise<SongLookup> = input.prefetchedPreview
    ? input.prefetchedPreview.then((p) => p ?? EMPTY_SONG_LOOKUP).catch(() => EMPTY_SONG_LOOKUP)
    : lookupPreview(input.song);
  // Linked photos: library photos whose iCloud id resolves keep a reference
  // and upload only a thumbnail. Anything else (camera, shared in) uploads.
  const assetIds = input.photoAssetIds ?? [];
  const cloud = await cloudIdsFor(assetIds.filter((id): id is string => !!id));
  const durations = input.photoVideoDurations ?? [];
  const refs: MediaRefs = input.photos.map((_, i) => {
    const cloudId = assetIds[i] ? cloud[assetIds[i]!] : undefined;
    const durationMs = durations[i];
    if (durationMs != null) {
      // A video is only ever linked; without an iCloud id it can't be kept.
      if (!cloudId) throw new Error("A video couldn't be linked to your Photos library. Remove it and try again.");
      return { cloudId, kind: "video", durationMs, full: false };
    }
    return cloudId ? { cloudId, kind: "photo", full: false } : null;
  });
  // The id is chosen here (or by the caller), not by the database, so a
  // failed insert can be checked: if the row exists after all, the save
  // succeeded. That includes a retry of a save that already landed, whose
  // insert fails on the existing id (Postgres 23505). It also lets the voice
  // recording's path name its moment before the row exists.
  const id = input.momentId ?? Crypto.randomUUID();
  const [preview, media] = await Promise.all([
    previewPromise,
    uploadMomentMedia(input.userId, id, input.photos, refs.map(Boolean), input.voiceUri),
  ]);
  const uploaded = media.photos;
  const voicePath = media.voicePath;
  const capturedAt = captureTime(input.capturedAt, Date.now());

  Sentry.addBreadcrumb({ category: "moment", message: "preview_url + photos ready", level: "info", data: { photoCount: uploaded.photoPaths.length, hasVoice: !!voicePath } });

  const {
    data: insertedRow,
    error: insertError,
    droppedCaptureSource,
  } = await writeMomentRow<Record<string, any>>(
    {
      id,
      user_id: input.userId,
      ...momentRowFields(input, preview.albumName),
      song_preview_url: preview.previewUrl,
      ...songMetadataColumns(preview),
      capture_source: input.captureSource ?? null,
      photo_urls: uploaded.photoPaths,
      photo_thumbnails: uploaded.thumbnailPaths,
      media_refs: refsColumn(refs),
      ...voiceColumns(voicePath, input.voiceDurationMs),
      time_of_day: timeOfDay(capturedAt != null ? new Date(capturedAt) : new Date()),
      // A queued save keeps when it was captured; otherwise the database's now().
      ...(capturedAt != null ? { created_at: new Date(capturedAt).toISOString() } : {}),
      weather_temp_f: input.weatherResult?.tempF ?? null,
      weather_condition: input.weatherResult?.condition ?? null,
      // No visibility write (Social Architecture v2): the column still exists
      // for stranded build-7 binaries and takes its 'private' DB default here.
      // Privacy is the absence of grant rows, not this column.
    },
    (row) => supabase.from("moments").insert(row).select("*").single()
  );
  if (droppedCaptureSource) {
    Sentry.addBreadcrumb({ category: "moment", message: "insert retried without capture_source", level: "warning" });
  }

  let inserted = insertedRow;
  if (insertError) {
    const existing = await readBack(id);
    if (existing === null) {
      // Confirmed not saved: nothing points at these photos or the recording.
      void deleteMomentPhotos(uploaded.photoPaths, uploaded.thumbnailPaths);
      if (voicePath) void deleteVoice([voicePath]);
      throw insertError;
    }
    // Unknown: keep the photos rather than risk breaking a saved moment.
    if (existing === "unknown") throw insertError;
    // Saved. On a retry of a save that had already landed, the row points at
    // the first attempt's photos, so this attempt's uploads are unused.
    const stored: string[] = existing.photo_urls ?? [];
    if (!uploaded.photoPaths.every((p) => stored.includes(p))) cleanUpUnusedUploads(uploaded, existing);
    inserted = existing;
  }

  Sentry.addBreadcrumb({ category: "moment", message: "db insert success", level: "info", data: { id } });

  const secondaryFailures: string[] = [];
  const secondaryOps: Promise<void>[] = [];

  // This attempt's recording isn't the one the row points at (a retry of a
  // save that had already landed keeps the first attempt's): nothing will
  // ever read it.
  if (voicePath && inserted?.voice_path !== voicePath) void deleteVoice([voicePath]);

  if (input.selectedAlbum) {
    secondaryOps.push(
      addMomentToAlbum(input.selectedAlbum.id, id, input.userId).catch((e) => {
        Sentry.captureException(e);
        secondaryFailures.push("couldn't be added to the album");
      })
    );
  }

  if (input.peopleLinks?.length) {
    secondaryOps.push(
      savePeopleLinks({
        momentId: id,
        ownerId: input.userId,
        people: input.people,
        before: [],
        after: input.peopleLinks,
      })
    );
  }

  await Promise.all(secondaryOps);

  return { id, moment: mapRowToMoment(inserted!), secondaryFailures };
}

export interface UpdateMomentInput extends MomentFieldsInput {
  momentId: string;
  userId: string;
  /** The song as stored, to tell whether the preview needs replacing. */
  originalSong: Song;
  /** Photo and thumbnail paths on the row when the editor loaded it. */
  originalPhotos: string[];
  originalThumbnails: string[];
  /**
   * Every photo in the editor's strip, in on-screen order: stored photos the
   * user kept and local photos to upload, interleaved however they arranged
   * them. Saved in exactly this order; the first is the cover.
   */
  photos: EditedPhoto[];
  /**
   * "Who was there" links: what was stored when the editor loaded, and what
   * it has now. Leave `peopleLinks` out to keep the stored links untouched
   * (e.g. they didn't load).
   */
  originalPeopleLinks?: PersonLink[];
  peopleLinks?: PersonLink[];
  /**
   * The voice recording (lib/voice.ts voiceEditFor): leave out to keep the
   * stored one as it is, a take on this phone to add or replace it, null to
   * remove it.
   */
  voice?: LocalVoice | null;
  /** The recording's path on the row when the editor loaded it. */
  originalVoicePath?: string | null;
}

/**
 * Save an edited moment through the same column mapping as saveMoment.
 * Photos are written in the editor's order (lib/photoOrder.ts). Uploads added
 * photos and a new recording first and deletes them again if the update
 * doesn't land; deletes removed photos and a replaced or removed recording
 * only after it does. The stored preview URL and song details are replaced
 * only when the song changed, so a text edit can't lose them to a flaky
 * lookup.
 */
export async function updateMoment(input: UpdateMomentInput): Promise<Moment> {
  const songChanged = songIdentityChanged(input.originalSong, input.song);

  // New library photos link instead of uploading (1.4), as in saveMoment.
  const added = input.photos.flatMap((p) => (p.kind === "new" ? [p] : []));
  const cloud = await cloudIdsFor(added.flatMap((p) => (p.assetId ? [p.assetId] : [])));
  const newRefs: MediaRefs = added.map((p) => {
    const cloudId = p.assetId ? cloud[p.assetId] : undefined;
    if (p.durationMs != null) {
      if (!cloudId) throw new Error("A video couldn't be linked to your Photos library. Remove it and try again.");
      return { cloudId, kind: "video", durationMs: p.durationMs, full: false };
    }
    return cloudId ? { cloudId, kind: "photo", full: false } : null;
  });

  const [preview, media] = await Promise.all([
    songChanged ? lookupPreview(input.song) : Promise.resolve(null),
    uploadMomentMedia(
      input.userId,
      input.momentId,
      newPhotoUris(input.photos),
      newRefs.map(Boolean),
      input.voice?.uri ?? null
    ),
  ]);
  const uploaded = media.photos;
  const newVoicePath = media.voicePath;

  let columns: PhotoColumns;
  try {
    columns = buildPhotoColumns(
      input.photos,
      uploaded,
      { photos: input.originalPhotos, thumbnails: input.originalThumbnails },
      newRefs
    );
  } catch (e) {
    // Nothing references these uploads yet.
    void deleteMomentPhotos(uploaded.photoPaths, uploaded.thumbnailPaths);
    if (newVoicePath) void deleteVoice([newVoicePath]);
    throw e;
  }

  const { data: updatedRow, error: updateError } = await writeMomentRow<Record<string, any>>(
    {
      ...momentRowFields(input, preview?.albumName ?? null),
      // A new song gets its own preview and details (null where the lookup
      // has none, so the old song's genre can't stay behind).
      ...(preview ? { song_preview_url: preview.previewUrl, ...songMetadataColumns(preview) } : {}),
      photo_urls: columns.photo_urls,
      photo_thumbnails: columns.photo_thumbnails,
      media_refs: refsColumn(columns.media_refs),
      // Only when the recording changed: a plain edit never touches it.
      ...(input.voice !== undefined ? voiceColumns(newVoicePath, input.voice?.durationMs) : {}),
    },
    (row) => supabase.from("moments").update(row).eq("id", input.momentId).select("*").single()
  );

  let updated = updatedRow;
  if (updateError) {
    // Only new uploads are at stake. Their paths are fresh (UUIDs, and the
    // time for a recording), so finding them on the row proves this update
    // committed after all.
    if (uploaded.photoPaths.length === 0 && !newVoicePath) throw updateError;
    const existing = await readBack(input.momentId);
    if (existing === "unknown") throw updateError;
    const stored: string[] = existing?.photo_urls ?? [];
    const landed =
      !!existing &&
      uploaded.photoPaths.every((p) => stored.includes(p)) &&
      (!newVoicePath || existing.voice_path === newVoicePath);
    if (!landed) {
      cleanUpUnusedUploads(uploaded, existing);
      if (newVoicePath && existing?.voice_path !== newVoicePath) void deleteVoice([newVoicePath]);
      throw updateError;
    }
    updated = existing;
  }

  // The recording: whichever of the new and the old the row no longer points
  // at goes (a new one the row doesn't have is unused; the old one stays then).
  if (input.voice !== undefined) {
    const storedVoice: string | null = updated?.voice_path ?? null;
    if (newVoicePath && storedVoice !== newVoicePath) {
      void deleteVoice([newVoicePath]);
    } else if (input.originalVoicePath && storedVoice !== input.originalVoicePath) {
      void deleteVoice([input.originalVoicePath]);
    }
  }

  // The row no longer points at removed photos, but they'd stay publicly
  // readable at their known URLs.
  const { photos: gonePhotos, thumbnails: goneThumbs } = columns.removed;
  if (gonePhotos.length || goneThumbs.length) {
    void deleteMomentPhotos(gonePhotos, goneThumbs);
  }

  if (input.peopleLinks) {
    await savePeopleLinks({
      momentId: input.momentId,
      ownerId: input.userId,
      people: input.people,
      before: input.originalPeopleLinks ?? [],
      after: input.peopleLinks,
    });
  }

  return mapRowToMoment(updated!);
}

/** Delete just-uploaded photos the stored row doesn't reference. */
function cleanUpUnusedUploads(uploaded: UploadedMomentPhotos, row: Record<string, any> | null) {
  const referenced = new Set<string>([...(row?.photo_urls ?? []), ...(row?.photo_thumbnails ?? [])]);
  const unused = [...uploaded.photoPaths, ...uploaded.thumbnailPaths].filter((p) => !referenced.has(p));
  if (unused.length) void deleteMomentPhotos(unused);
}
