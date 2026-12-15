// Dates and song times as the app shows them, in one place. Each format is
// an Intl.DateTimeFormat made once and kept (making one is the slow part on
// Hermes), with the same output as the toLocaleDateString calls it replaced.
// Pure, tested in lib/__tests__/formatDate.test.ts.

const LOCALE = "en-US";
const formatters = new Map<string, Intl.DateTimeFormat>();

/** `date` in en-US with these options, the formatter made once per option set. */
export function formatDate(date: Date, options: Intl.DateTimeFormatOptions): string {
  const key = JSON.stringify(options);
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(LOCALE, options);
    formatters.set(key, formatter);
  }
  return formatter.format(date);
}

/**
 * A stored day ("2026-02-14", or the first 10 characters of a timestamp) at
 * local midnight. `new Date("2026-02-14")` alone reads it as UTC midnight,
 * which is the evening before anywhere west of Greenwich.
 */
export function parseDay(day: string): Date {
  return new Date(day.slice(0, 10) + "T00:00:00");
}

/** With the year only when `now` is given and it's another year. */
function yearUnlessThisYear(date: Date, now: Date | undefined): Intl.DateTimeFormatOptions {
  return now && date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {};
}

/** "February 2026". */
export function monthYear(date: Date): string {
  return formatDate(date, { month: "long", year: "numeric" });
}

/** "February". */
export function monthName(date: Date): string {
  return formatDate(date, { month: "long" });
}

/** "February 14, 2026". */
export function dayLong(date: Date): string {
  return formatDate(date, { month: "long", day: "numeric", year: "numeric" });
}

/** "Feb 14, 2026". */
export function dayMedium(date: Date): string {
  return formatDate(date, { month: "short", day: "numeric", year: "numeric" });
}

/** "Feb 14"; "Feb 14, 2019" when `now` is given and is another year. */
export function dayShort(date: Date, now?: Date): string {
  return formatDate(date, { month: "short", day: "numeric", ...yearUnlessThisYear(date, now) });
}

/** "February 14"; "February 14, 2019" when `now` is given and is another year. */
export function monthDay(date: Date, now?: Date): string {
  return formatDate(date, { month: "long", day: "numeric", ...yearUnlessThisYear(date, now) });
}

/** A time in a song or a recording as people say it: "2:41", "0:07", "1:02:03". */
export function songTime(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = String(total % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`;
}
