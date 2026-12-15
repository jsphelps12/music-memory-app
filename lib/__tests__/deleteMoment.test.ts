/**
 * Guest moments are deleted by the delete-guest-moments edge function, never
 * from the client, and its typed failures reach the user as readable errors.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";

const sb = await vi.hoisted(async () => {
  const { createSupabaseMock } = await import("./helpers/supabaseMock");
  return createSupabaseMock();
});
const invoke = vi.hoisted(() => vi.fn());
vi.mock("@/lib/supabase", () => ({ supabase: { ...sb.client, functions: { invoke } } }));
vi.mock("expo-file-system", () => ({ File: class {} }));
vi.mock("expo-crypto", () => ({ randomUUID: () => "uuid-1" }));
vi.mock("expo-image-manipulator", () => ({ manipulateAsync: vi.fn(), SaveFormat: { JPEG: "jpeg" } }));
vi.mock("@/lib/timelineRefresh", () => ({ markTimelineDeleted: vi.fn() }));

import { deleteGuestMoment, deleteMomentWithCleanup, guestDeleteErrorMessage, mediaToDelete } from "../deleteMoment";
import { friendlyError } from "../errors";

beforeEach(() => {
  sb.reset();
  invoke.mockReset();
});

const non2xx = (body: unknown) => ({
  message: "Edge Function returned a non-2xx status code",
  context: { json: async () => body },
});

describe("deleteGuestMoment", () => {
  it("calls the edge function and never deletes the row itself", async () => {
    invoke.mockResolvedValue({ data: { ok: true, deleted: 1 }, error: null });
    expect(await deleteGuestMoment("m1")).toEqual({ error: null });
    expect(invoke).toHaveBeenCalledWith("delete-guest-moments", { body: { momentId: "m1" } });
    expect(sb.queries).toHaveLength(0);
  });

  it("maps a forbidden body to a permission message", async () => {
    invoke.mockResolvedValue({ data: null, error: non2xx({ error: "forbidden" }) });
    const { error } = await deleteGuestMoment("m1");
    expect(friendlyError(error)).toBe("You don't have permission to do that.");
  });

  it("passes other failures through (photo cleanup failed is retryable)", async () => {
    const fnError = non2xx({ error: "cleanup_failed" });
    invoke.mockResolvedValue({ data: null, error: fnError });
    const { error } = await deleteGuestMoment("m1");
    expect(error).toBe(fnError);
  });
});

describe("guestDeleteErrorMessage", () => {
  it("knows forbidden and not_found only", () => {
    expect(guestDeleteErrorMessage({ error: "forbidden" })).toBe("permission denied");
    expect(guestDeleteErrorMessage({ error: "not_found" })).toBe("no rows found");
    expect(guestDeleteErrorMessage({ error: "cleanup_failed" })).toBeNull();
    expect(guestDeleteErrorMessage(null)).toBeNull();
  });
});

describe("mediaToDelete", () => {
  const snapshot = { photoUrls: ["u1/thumb_a.jpg"], photoThumbnails: ["u1/thumb_a.jpg"] };

  it("takes the deleted row's paths, which a stale copy doesn't have (an original uploaded at share time)", () => {
    const rows = [{ photo_urls: ["u1/full_a.jpg"], photo_thumbnails: ["u1/thumb_a.jpg"] }];
    expect(mediaToDelete(rows, snapshot)).toEqual({
      photoPaths: ["u1/full_a.jpg", "u1/thumb_a.jpg"],
      thumbnailPaths: ["u1/thumb_a.jpg"],
    });
  });

  it("falls back to the caller's copy when the delete returned no row", () => {
    expect(mediaToDelete([], snapshot)).toEqual({
      photoPaths: ["u1/thumb_a.jpg"],
      thumbnailPaths: ["u1/thumb_a.jpg"],
    });
  });

  it("tolerates null columns and drops duplicates", () => {
    const rows = [{ photo_urls: null, photo_thumbnails: null }];
    expect(mediaToDelete(rows, { photoUrls: [], photoThumbnails: [] })).toEqual({
      photoPaths: [],
      thumbnailPaths: [],
    });
  });
});

describe("deleteMomentWithCleanup", () => {
  const card = { id: "m1", photoUrls: ["u1/a.jpg"], photoThumbnails: ["u1/thumb_a.jpg"] };

  it("deletes the row, then the photos the delete handed back", async () => {
    sb.queueData([{ photo_urls: ["u1/a.jpg"], photo_thumbnails: ["u1/thumb_a.jpg"] }]);
    expect(await deleteMomentWithCleanup(card)).toEqual({ error: null });

    expect(sb.queries[0].chain.map((c) => c.method)).toEqual(["delete", "eq", "select"]);
    expect(sb.queries[0].chain[2].args).toEqual(["photo_urls, photo_thumbnails"]);
    await Promise.resolve();
    expect(sb.storage.buckets).toEqual(["moment-photos"]);
    expect(sb.storage.remove.mock.calls).toEqual([[["u1/a.jpg", "u1/thumb_a.jpg"]]]);
  });

  it("removes an original the screen's copy predates (uploaded when the moment was shared)", async () => {
    sb.queueData([{ photo_urls: ["u1/full_a.jpg"], photo_thumbnails: ["u1/thumb_a.jpg"] }]);
    await deleteMomentWithCleanup({ ...card, photoUrls: ["u1/thumb_a.jpg"] });
    await Promise.resolve();
    expect(sb.storage.remove.mock.calls).toEqual([[["u1/full_a.jpg", "u1/thumb_a.jpg"]]]);
  });

  it("uses the screen's copy when the delete returned no row", async () => {
    sb.queueData([]);
    await deleteMomentWithCleanup(card);
    await Promise.resolve();
    expect(sb.storage.remove.mock.calls).toEqual([[["u1/a.jpg", "u1/thumb_a.jpg"]]]);
  });

  it("a failed delete removes nothing from storage", async () => {
    const failure = { code: "42501", message: "permission denied" };
    sb.queueError(failure);
    expect(await deleteMomentWithCleanup(card)).toEqual({ error: failure });
    expect(sb.storage.remove).not.toHaveBeenCalled();
  });
});
