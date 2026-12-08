/**
 * Rediscover's "From <month>" shelf: which past month comes back this week.
 *
 * A month with two or more moments makes a shelf to flip through, so those
 * come first. But a young journal has few of them, and rotating through only
 * two or three would repeat the same months every few weeks: until there
 * are MIN_FULL_MONTHS of them, every past month takes its turn, the
 * one-moment months included (owner's call, 2026-12-08). A one-moment month
 * shows as a single wide card, not a shelf of one.
 */
export const MIN_FULL_MONTHS = 4;

/**
 * `monthKeys` is one "YYYY-MM" per dated moment (repeats count moments);
 * `weekSeed` changes once a week. Null when there's no past month.
 */
export function pickRewindMonth(
  monthKeys: readonly string[],
  currentMonthKey: string,
  weekSeed: number
): string | null {
  const counts = new Map<string, number>();
  for (const key of monthKeys) {
    if (key === currentMonthKey) continue;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  const all = [...counts.keys()].sort();
  if (all.length === 0) return null;
  const full = all.filter((key) => (counts.get(key) ?? 0) >= 2);
  const pool = full.length >= MIN_FULL_MONTHS ? full : all;
  const seed = Math.abs(Math.trunc(weekSeed));
  return pool[seed % pool.length];
}
