import { describe, expect, it } from "vitest";
import { yearDays } from "../yearColour";

describe("yearDays", () => {
  it("puts each day's covers under its date, three at most, in order", () => {
    const { days, momentCount } = yearDays(
      [
        { momentDate: "2026-03-04", songArtworkUrl: "a" },
        { momentDate: "2026-03-04", songArtworkUrl: "b" },
        { momentDate: "2026-03-04", songArtworkUrl: "c" },
        { momentDate: "2026-03-04", songArtworkUrl: "d" },
        { momentDate: "2026-12-25T10:00:00", songArtworkUrl: null },
        { momentDate: "2025-03-04", songArtworkUrl: "old" },
        { momentDate: null, songArtworkUrl: "undated" },
      ],
      2026
    );
    expect(days.get("3-4")).toEqual(["a", "b", "c"]);
    expect(days.get("12-25")).toEqual([""]);
    expect(days.size).toBe(2);
    expect(momentCount).toBe(5);
  });
});
