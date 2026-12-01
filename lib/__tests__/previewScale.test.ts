import { describe, expect, it } from "vitest";
import { fitScale } from "../previewScale";

// The share card is the window width less 48pt, at 4:5 (post) or 9:16 (story).
const card = (screenWidth: number, ratio: number) => {
  const width = screenWidth - 48;
  return { width, height: Math.round(width * ratio) };
};

describe("fitScale", () => {
  it("leaves content that already fits at its real size", () => {
    expect(fitScale({ width: 300, height: 375 }, { width: 342, height: 500 })).toBe(1);
  });

  it("scales a tall story down to the height it has", () => {
    // iPhone 17 Pro Max: 392 × 697 story into a 392 × 560 stage.
    const scale = fitScale(card(440, 16 / 9), { width: 392, height: 560 })!;
    expect(scale).toBeCloseTo(560 / 697, 5);
  });

  it("fits both dimensions on small and large phones", () => {
    const phones = [
      { width: 375, stage: 300 }, // iPhone SE: little height left
      { width: 393, stage: 520 },
      { width: 440, stage: 600 },
    ];
    for (const { width, stage } of phones) {
      for (const ratio of [5 / 4, 16 / 9]) {
        const content = card(width, ratio);
        const area = { width: width - 48, height: stage };
        const scale = fitScale(content, area)!;
        expect(scale).toBeGreaterThan(0);
        expect(scale).toBeLessThanOrEqual(1);
        expect(content.width * scale).toBeLessThanOrEqual(area.width + 1e-9);
        expect(content.height * scale).toBeLessThanOrEqual(area.height + 1e-9);
      }
    }
  });

  it("is limited by width when the area is wide and short of nothing", () => {
    expect(fitScale({ width: 400, height: 100 }, { width: 200, height: 1000 })).toBe(0.5);
  });

  it("is null until the area is measured", () => {
    expect(fitScale({ width: 342, height: 608 }, { width: 0, height: 0 })).toBeNull();
    expect(fitScale({ width: 342, height: 608 }, { width: NaN, height: 400 })).toBeNull();
    expect(fitScale({ width: 0, height: 608 }, { width: 342, height: 400 })).toBeNull();
  });
});
