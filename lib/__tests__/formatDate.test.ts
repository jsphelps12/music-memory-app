import { describe, it, expect } from "vitest";
import {
  dayLong,
  dayMedium,
  dayShort,
  formatDate,
  monthDay,
  monthName,
  monthYear,
  parseDay,
  songTime,
} from "../formatDate";

const feb14 = new Date(2026, 1, 14);
const now = new Date(2026, 5, 1);

describe("parseDay", () => {
  it("is local midnight, not UTC", () => {
    const d = parseDay("2026-02-01");
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours()]).toEqual([2026, 1, 1, 0]);
  });

  it("takes the day from a timestamp", () => {
    expect(parseDay("2026-02-14T23:59:00Z").getDate()).toBe(14);
  });
});

describe("formats", () => {
  it("match what toLocaleDateString gave", () => {
    const opts: Intl.DateTimeFormatOptions[] = [
      { month: "long", year: "numeric" },
      { month: "short", day: "numeric" },
      { weekday: "long", month: "short", day: "numeric", year: "numeric" },
      { weekday: "short" },
    ];
    for (const o of opts) expect(formatDate(feb14, o)).toBe(feb14.toLocaleDateString("en-US", o));
    const t = new Date(2000, 0, 1, 21, 5);
    expect(formatDate(t, { hour: "numeric", minute: "2-digit" })).toBe(
      t.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" })
    );
  });

  it("name the usual shapes", () => {
    expect(monthYear(feb14)).toBe("February 2026");
    expect(monthName(feb14)).toBe("February");
    expect(dayLong(feb14)).toBe("February 14, 2026");
    expect(dayMedium(feb14)).toBe("Feb 14, 2026");
  });

  it("add the year only when asked about another year", () => {
    expect(dayShort(feb14)).toBe("Feb 14");
    expect(dayShort(feb14, now)).toBe("Feb 14");
    expect(dayShort(new Date(2019, 1, 14), now)).toBe("Feb 14, 2019");
    expect(monthDay(feb14, now)).toBe("February 14");
    expect(monthDay(new Date(2019, 1, 14), now)).toBe("February 14, 2019");
    expect(monthDay(new Date(2019, 1, 14))).toBe("February 14");
  });
});

describe("songTime", () => {
  it("reads as people say it", () => {
    expect(songTime(0)).toBe("0:00");
    expect(songTime(7_400)).toBe("0:07");
    expect(songTime(161_000)).toBe("2:41");
    expect(songTime(3_723_000)).toBe("1:02:03");
    expect(songTime(-5)).toBe("0:00");
  });
});
