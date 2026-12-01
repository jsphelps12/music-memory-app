import { describe, expect, it } from "vitest";
import {
  ART_LIGHT_STRENGTH,
  MUTED_CHROMA,
  PAUSED_SHARE,
  VIVID_CHROMA,
  artLightStrength,
  colorShare,
  glowChroma,
} from "../artLight";

function solid(w: number, h: number, [r, g, b]: [number, number, number]): Uint8Array {
  const d = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) d.set([r, g, b, 255], i * 4);
  return d;
}

describe("glowChroma", () => {
  it("is 0 for gray and white, high for a saturated cover", () => {
    expect(glowChroma(solid(16, 16, [128, 128, 128]), 16, 16)).toBe(0);
    expect(glowChroma(solid(16, 16, [255, 255, 255]), 16, 16)).toBe(0);
    expect(glowChroma(solid(16, 16, [200, 40, 30]), 16, 16)).toBe(170);
  });

  it("measures the blurred cover: fine detail that averages out doesn't count", () => {
    // A checkerboard of red and cyan pixels blurs to gray.
    const d = new Uint8Array(16 * 16 * 4);
    for (let y = 0; y < 16; y++)
      for (let x = 0; x < 16; x++) d.set((x + y) % 2 ? [255, 0, 0, 255] : [0, 255, 255, 255], (y * 16 + x) * 4);
    expect(glowChroma(d, 16, 16)).toBeLessThan(5);
  });

  it("is 0 for an empty or short image rather than throwing", () => {
    expect(glowChroma(new Uint8Array(0), 0, 0)).toBe(0);
    expect(glowChroma(new Uint8Array(10), 16, 16)).toBe(0);
  });
});

describe("colorShare", () => {
  it("is 0 up to muted, 1 from vivid, linear between", () => {
    expect(colorShare(MUTED_CHROMA)).toBe(0);
    expect(colorShare(VIVID_CHROMA)).toBe(1);
    expect(colorShare((MUTED_CHROMA + VIVID_CHROMA) / 2)).toBeCloseTo(0.5);
    expect(colorShare(200)).toBe(1);
  });

  it("is 0 for a cover not measured (yet)", () => {
    expect(colorShare(null)).toBe(0);
    expect(colorShare(undefined)).toBe(0);
    expect(colorShare(Number.NaN)).toBe(0);
  });
});

describe("artLightStrength", () => {
  it("uses the owner's strengths: light rows subtle, playing medium; dark rows medium, playing strong", () => {
    expect(artLightStrength({ role: "row", isDark: false, chroma: 100 })).toBe(ART_LIGHT_STRENGTH.light.row);
    expect(artLightStrength({ role: "playing", isDark: false, chroma: 100 })).toBe(ART_LIGHT_STRENGTH.light.playing);
    expect(artLightStrength({ role: "row", isDark: true, chroma: null })).toBe(ART_LIGHT_STRENGTH.dark.row);
    expect(artLightStrength({ role: "playing", isDark: true, chroma: null })).toBe(ART_LIGHT_STRENGTH.dark.playing);
    expect(ART_LIGHT_STRENGTH.light.playing).toBeGreaterThan(ART_LIGHT_STRENGTH.light.row);
    expect(ART_LIGHT_STRENGTH.dark.playing).toBeGreaterThan(ART_LIGHT_STRENGTH.dark.row);
  });

  it("gives a muted cover no light on paper, but its full light on night", () => {
    expect(artLightStrength({ role: "playing", isDark: false, chroma: 10 })).toBe(0);
    expect(artLightStrength({ role: "playing", isDark: true, chroma: 10 })).toBe(ART_LIGHT_STRENGTH.dark.playing);
  });

  it("draws nothing on paper until the cover is measured", () => {
    expect(artLightStrength({ role: "row", isDark: false, chroma: undefined })).toBe(0);
  });

  it("dims only the mini player while paused", () => {
    expect(artLightStrength({ role: "mini", isDark: true, chroma: null, paused: true })).toBeCloseTo(
      ART_LIGHT_STRENGTH.dark.mini * PAUSED_SHARE
    );
    expect(artLightStrength({ role: "row", isDark: true, chroma: null, paused: true })).toBe(ART_LIGHT_STRENGTH.dark.row);
  });

  it("lights the chosen song in capture like the playing row on paper, lower on night", () => {
    expect(ART_LIGHT_STRENGTH.light.capture).toBe(ART_LIGHT_STRENGTH.light.playing);
    expect(ART_LIGHT_STRENGTH.dark.capture).toBeLessThan(ART_LIGHT_STRENGTH.dark.playing);
    expect(ART_LIGHT_STRENGTH.dark.capture).toBeGreaterThan(ART_LIGHT_STRENGTH.dark.row);
    expect(artLightStrength({ role: "capture", isDark: true, chroma: null })).toBe(ART_LIGHT_STRENGTH.dark.capture);
    // A muted cover still gets none on paper.
    expect(artLightStrength({ role: "capture", isDark: false, chroma: 10 })).toBe(0);
  });
});
