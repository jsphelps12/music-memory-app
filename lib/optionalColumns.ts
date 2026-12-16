/**
 * Moment writes that must not fail on a database a step behind the app.
 *
 * The song details, capture_source, the part of the song and the voice
 * recording columns (20261120120000_song_metadata.sql to
 * 20261124120000_voice_entries.sql) are applied on production and staging, so
 * writes name them directly. What's left is a `capture_source` value the
 * database's CHECK doesn't list yet: a new way into capture can reach people
 * over the air before its migration is applied, and that must not lose the
 * moment. Pure: the write itself is passed in. Importable from vitest.
 */

/**
 * Whether an error says a column doesn't exist: Postgres `42703`
 * (undefined_column) or PostgREST `PGRST204` ("Could not find the 'x' column
 * of 'moments' in the schema cache"). Either way nothing was written.
 */
export function isMissingColumnError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  if (code === "42703" || code === "PGRST204") return true;
  if (typeof message !== "string") return false;
  return /column .* does not exist/i.test(message) || /could not find the .* column/i.test(message);
}

/**
 * Whether an error says `capture_source` holds a value the database's CHECK
 * doesn't list yet (Postgres `23514` on moments_capture_source_check): a
 * binary with a new way into capture (lib/captureSource.ts) reaching people
 * before that value's migration is applied. Nothing was written.
 */
export function isCaptureSourceCheckError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const { code, message } = error as { code?: unknown; message?: unknown };
  return code === "23514" && typeof message === "string" && message.includes("moments_capture_source_check");
}

/** The row without the named columns. */
export function withoutColumns<T extends Record<string, unknown>>(row: T, columns: readonly string[]): Partial<T> {
  const drop = new Set(columns);
  return Object.fromEntries(Object.entries(row).filter(([key]) => !drop.has(key))) as Partial<T>;
}

type WriteResult<D> = { data: D | null; error: unknown };

/**
 * Runs `write(row)`. If the database refuses the row's `capture_source`
 * value (see isCaptureSourceCheckError), runs it once more without it, so the
 * moment saves with that column empty. Every other error is returned as it
 * is. Returns the last result, and whether capture_source was dropped.
 */
export async function writeMomentRow<D>(
  row: Record<string, unknown>,
  write: (row: Record<string, unknown>) => PromiseLike<WriteResult<D>>
): Promise<WriteResult<D> & { droppedCaptureSource: boolean }> {
  const first = await write(row);
  if (!first.error || !isCaptureSourceCheckError(first.error) || row.capture_source == null) {
    return { ...first, droppedCaptureSource: false };
  }
  const second = await write(withoutColumns(row, ["capture_source"]));
  return { ...second, droppedCaptureSource: true };
}
