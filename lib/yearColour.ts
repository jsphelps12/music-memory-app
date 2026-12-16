/** A day on Your year in colour shows up to this many songs' colours. */
export const MAX_DAY_COVERS = 3;

/**
 * Your year in colour (app/year-colour/[year].tsx): the year's moments, in
 * timeline order, as "M-D" (1-based month and day) → that day's covers
 * (first three, so a day's stripes match its calendar cell). Moments from
 * another year, undated or without a cover are left out of the days but a
 * dated one still counts.
 */
export function yearDays(
  moments: readonly { momentDate: string | null; songArtworkUrl: string | null | undefined }[],
  year: number
): { days: Map<string, string[]>; momentCount: number } {
  const days = new Map<string, string[]>();
  let momentCount = 0;
  const prefix = `${year}-`;
  for (const m of moments) {
    if (!m.momentDate?.startsWith(prefix)) continue;
    const month = Number(m.momentDate.slice(5, 7));
    const day = Number(m.momentDate.slice(8, 10));
    if (!(month >= 1 && month <= 12 && day >= 1 && day <= 31)) continue;
    momentCount++;
    const key = `${month}-${day}`;
    const list = days.get(key) ?? [];
    if (!days.has(key)) days.set(key, list);
    if (list.length < MAX_DAY_COVERS) list.push(m.songArtworkUrl ?? "");
  }
  return { days, momentCount };
}
