/**
 * The optional-column fallback is gone: the song details, part-of-song and
 * voice columns are applied everywhere (20261120 to 20261124), so a missing
 * column fails the write instead of silently dropping data. What's kept is
 * the capture_source CHECK fallback: a new way into capture can ship over the
 * air before its value's migration.
 */
import { describe, it, expect, vi } from "vitest";
import { isCaptureSourceCheckError, isMissingColumnError, withoutColumns, writeMomentRow } from "../optionalColumns";

const PG_MISSING = { code: "42703", message: 'column "song_genre" of relation "moments" does not exist' };
const PGRST_MISSING = {
  code: "PGRST204",
  message: "Could not find the 'capture_source' column of 'moments' in the schema cache",
};

describe("isMissingColumnError", () => {
  it("recognises Postgres and PostgREST missing-column errors", () => {
    expect(isMissingColumnError(PG_MISSING)).toBe(true);
    expect(isMissingColumnError(PGRST_MISSING)).toBe(true);
    // By message alone, when a code didn't come through.
    expect(isMissingColumnError({ message: PG_MISSING.message })).toBe(true);
    expect(isMissingColumnError({ message: PGRST_MISSING.message })).toBe(true);
  });

  it("ignores everything else", () => {
    expect(isMissingColumnError(null)).toBe(false);
    expect(isMissingColumnError("network")).toBe(false);
    expect(isMissingColumnError({ message: "network request failed" })).toBe(false);
    expect(isMissingColumnError({ code: "23514", message: "violates check constraint" })).toBe(false);
    expect(isMissingColumnError({ code: "42501", message: "permission denied" })).toBe(false);
  });
});

const SOURCE_CHECK = {
  code: "23514",
  message: 'new row for relation "moments" violates check constraint "moments_capture_source_check"',
};

describe("isCaptureSourceCheckError", () => {
  it("recognises only the capture_source CHECK", () => {
    expect(isCaptureSourceCheckError(SOURCE_CHECK)).toBe(true);
    expect(isCaptureSourceCheckError({ code: "23514", message: 'violates check constraint "moments_song_part_ms_check"' })).toBe(false);
    expect(isCaptureSourceCheckError({ message: SOURCE_CHECK.message })).toBe(false);
    expect(isCaptureSourceCheckError(PG_MISSING)).toBe(false);
    expect(isCaptureSourceCheckError(null)).toBe(false);
  });
});

describe("withoutColumns", () => {
  it("drops only the named columns", () => {
    expect(withoutColumns({ a: 1, song_genre: "Rock", capture_source: null }, ["song_genre", "capture_source"])).toEqual({
      a: 1,
    });
  });
});

describe("writeMomentRow", () => {
  const row = { id: "m1", song_title: "T", song_genre: "Rock", voice_path: "u1/m1-1.m4a", capture_source: "search" };

  it("writes once when it works", async () => {
    const write = vi.fn(async () => ({ data: { id: "m1" }, error: null }));
    const got = await writeMomentRow(row, write);
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(row);
    expect(got).toEqual({ data: { id: "m1" }, error: null, droppedCaptureSource: false });
  });

  it.each([
    ["Postgres", PG_MISSING],
    ["PostgREST", PGRST_MISSING],
  ])("never retries without columns on a %s missing-column error", async (_n, error) => {
    const write = vi.fn(async () => ({ data: null, error }));
    const got = await writeMomentRow(row, write);
    expect(write).toHaveBeenCalledTimes(1);
    expect(got).toEqual({ data: null, error, droppedCaptureSource: false });
  });

  it("doesn't retry other errors", async () => {
    const write = vi.fn(async () => ({ data: null, error: { message: "network" } }));
    const got = await writeMomentRow(row, write);
    expect(write).toHaveBeenCalledTimes(1);
    expect(got.droppedCaptureSource).toBe(false);
  });

  it("saves without capture_source when the database doesn't allow its value yet (a new way in, migration pending)", async () => {
    const write = vi
      .fn()
      .mockResolvedValueOnce({ data: null, error: SOURCE_CHECK })
      .mockResolvedValueOnce({ data: { id: "m1" }, error: null });
    const got = await writeMomentRow({ ...row, capture_source: "your_day" }, write);
    expect(write).toHaveBeenCalledTimes(2);
    expect(write).toHaveBeenLastCalledWith({ id: "m1", song_title: "T", song_genre: "Rock", voice_path: "u1/m1-1.m4a" });
    expect(got).toEqual({ data: { id: "m1" }, error: null, droppedCaptureSource: true });
  });

  it("retries the CHECK only once, and only with a capture_source to drop", async () => {
    const write = vi.fn(async () => ({ data: null, error: SOURCE_CHECK }));
    const got = await writeMomentRow(row, write);
    expect(write).toHaveBeenCalledTimes(2);
    expect(got.error).toBe(SOURCE_CHECK);

    const noSource = vi.fn(async () => ({ data: null, error: SOURCE_CHECK }));
    await writeMomentRow({ ...row, capture_source: null }, noSource);
    expect(noSource).toHaveBeenCalledTimes(1);
  });
});
