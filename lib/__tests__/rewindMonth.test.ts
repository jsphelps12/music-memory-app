import { describe, expect, it } from "vitest";
import { MIN_FULL_MONTHS, pickRewindMonth } from "../rewindMonth";

describe("pickRewindMonth", () => {
  it("is null with no past month", () => {
    expect(pickRewindMonth([], "2026-12", 3)).toBeNull();
    expect(pickRewindMonth(["2026-12", "2026-12"], "2026-12", 3)).toBeNull();
  });

  it("rotates through every past month while few have two moments", () => {
    const keys = ["2021-11", "2025-01", "2025-01", "2026-03", "2026-12"];
    const picked = new Set([0, 1, 2, 3, 4, 5].map((w) => pickRewindMonth(keys, "2026-12", w)));
    expect(picked).toEqual(new Set(["2021-11", "2025-01", "2026-03"]));
  });

  it("only picks months with two or more once there are enough of them", () => {
    const full = ["2025-01", "2025-02", "2025-03", "2025-04"].slice(0, MIN_FULL_MONTHS);
    const keys = [...full, ...full, "2021-11"];
    const picked = new Set(Array.from({ length: 12 }, (_, w) => pickRewindMonth(keys, "2026-12", w)));
    expect(picked).toEqual(new Set(full));
  });

  it("never picks the current month", () => {
    const keys = ["2026-12", "2026-12", "2026-11"];
    for (let w = 0; w < 5; w++) expect(pickRewindMonth(keys, "2026-12", w)).toBe("2026-11");
  });
});
