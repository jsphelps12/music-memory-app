import { describe, expect, it } from "vitest";
import {
  INK,
  PAPER,
  awayFromSignal,
  DAY_TEXT_CONTRAST,
  contrast,
  coverColors,
  dayFill,
  isMuted,
  matColors,
  progressColor,
  textOn,
  withContrast,
} from "../coverColor";

/** A 16×16 RGBA image of the given colours, in horizontal bands by share. */
function image(parts: [[number, number, number], number][]): Uint8Array {
  const data = new Uint8Array(16 * 16 * 4);
  let px = 0;
  for (const [[r, g, b], share] of parts) {
    const count = Math.round(share * 256);
    for (let i = 0; i < count && px < 256; i++, px++) data.set([r, g, b, 255], px * 4);
  }
  for (; px < 256; px++) data.set([128, 128, 128, 255], px * 4);
  return data;
}

function hue(color: string): number {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  const max = Math.max(r, g, b);
  const d = max - Math.min(r, g, b);
  const s = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return (s * 60 + 360) % 360;
}

const LIGHT_PAGE = "#FBF7F2";
const DARK_PAGE = "#0E0B0A";
const LIGHT_TRACK = "#E9E2D9";
const DARK_TRACK = "#2A2422";
const TERRACOTTA = "#D9693F";

describe("coverColors", () => {
  it("picks the vivid hue over a grey background", () => {
    const { primary, secondary } = coverColors(image([[[200, 30, 30], 0.4]]), 16, 16);
    expect(primary).toBe("#c81e1e");
    expect(secondary).toBeNull();
  });

  it("gives a mostly grey cover its average", () => {
    expect(coverColors(image([]), 16, 16).primary).toBe("#808080");
  });

  it("finds a second colour that's clearly different", () => {
    const { primary, secondary } = coverColors(image([[[30, 60, 200], 0.5], [[240, 200, 30], 0.3]]), 16, 16);
    expect(primary).toBe("#1e3cc8");
    expect(secondary).toBe("#f0c81e");
  });

  it("gives no second colour when the other hue is only a speck or a neighbour", () => {
    expect(coverColors(image([[[30, 60, 200], 0.6], [[240, 200, 30], 0.01]]), 16, 16).secondary).toBeNull();
    // Blue beside blue-violet: a neighbouring family, not a second colour.
    expect(coverColors(image([[[30, 60, 200], 0.5], [[70, 40, 210], 0.4]]), 16, 16).secondary).toBeNull();
  });
});

describe("textOn", () => {
  it("is ink on light colours and paper on dark ones", () => {
    expect(textOn("#f0c81e")).toBe(INK);
    expect(textOn("#1e3cc8")).toBe(PAPER);
  });

  it("keeps the day number readable on every colour (contrast floor)", () => {
    for (let v = 0; v <= 255; v += 15) {
      for (const c of [`#${hx(v)}${hx(v)}${hx(v)}`, `#${hx(v)}${hx(255 - v)}40`, `#40${hx(v)}${hx(255 - v)}`, TERRACOTTA]) {
        const { fills, text } = dayFill(c, LIGHT_PAGE);
        expect(contrast(fills[0], text), c).toBeGreaterThanOrEqual(DAY_TEXT_CONTRAST);
      }
    }
  });

  it("reads over every stripe of a split day", () => {
    const { fills, text } = dayFill(["#f0c81e", "#1e3cc8", "#2a8a3a"], LIGHT_PAGE);
    expect(fills).toHaveLength(3);
    for (const f of fills) expect(contrast(f, text)).toBeGreaterThanOrEqual(DAY_TEXT_CONTRAST);
    // The stripes stay told apart.
    expect(new Set(fills).size).toBe(3);
  });
});

describe("awayFromSignal", () => {
  it("turns terracotta and its neighbours away from the signal hue", () => {
    for (const c of [TERRACOTTA, "#EE8B62", "#e0602a", "#d9783a"]) {
      const h = hue(awayFromSignal(c));
      const d = Math.abs(((h - 17 + 540) % 360) - 180);
      expect(d, c).toBeGreaterThanOrEqual(22);
    }
  });

  it("leaves other hues, browns and greys alone", () => {
    for (const c of ["#1e3cc8", "#2a8a3a", "#c81e6e", "#5a3a2a", "#808080"]) {
      expect(awayFromSignal(c)).toBe(c);
    }
  });
});

describe("grey covers", () => {
  it("are muted; coloured ones aren't", () => {
    expect(isMuted("#808080")).toBe(true);
    expect(isMuted("#e8e4de")).toBe(true);
    expect(isMuted("#111111")).toBe(true);
    expect(isMuted("#1a2038")).toBe(false);
    expect(isMuted("#c81e1e")).toBe(false);
  });

  it("keep their colour on the calendar, with a ring when they'd vanish into the page", () => {
    expect(dayFill("#5a5a5a", LIGHT_PAGE)).toEqual({ fills: ["#5a5a5a"], text: PAPER, ring: false });
    expect(dayFill("#f2efe9", LIGHT_PAGE).ring).toBe(true);
    expect(dayFill("#121010", DARK_PAGE).ring).toBe(true);
    expect(dayFill("#1e3cc8", DARK_PAGE).ring).toBe(false);
  });

  it("leave the share card on paper and the progress line in ink", () => {
    expect(matColors({ primary: "#7a7a7a", secondary: null })).toBeNull();
    expect(progressColor("#7a7a7a", LIGHT_TRACK)).toBeNull();
  });
});

describe("progressColor", () => {
  it("is visible against its track in light and dark", () => {
    for (const c of ["#f0c81e", "#1e3cc8", "#c81e1e", "#2a8a3a", "#f5e663", "#14183a", TERRACOTTA]) {
      for (const track of [LIGHT_TRACK, DARK_TRACK]) {
        const p = progressColor(c, track)!;
        expect(contrast(p, track), `${c} on ${track}`).toBeGreaterThanOrEqual(3);
      }
    }
  });

  it("is never terracotta", () => {
    const h = hue(progressColor(TERRACOTTA, DARK_TRACK)!);
    expect(Math.abs(((h - 17 + 540) % 360) - 180)).toBeGreaterThanOrEqual(15);
  });

  it("leaves a colour that already shows alone", () => {
    expect(withContrast("#1e3cc8", LIGHT_TRACK)).toBe("#1e3cc8");
  });
});

describe("matColors", () => {
  it("is the main colour with words that read on it", () => {
    expect(matColors({ primary: "#1e3cc8", secondary: null })).toEqual({ mat: "#1e3cc8", band: null, text: PAPER });
    expect(matColors({ primary: "#f0c81e", secondary: null })?.text).toBe(INK);
  });

  it("adds a band of the second colour when there's a distinct one", () => {
    expect(matColors({ primary: "#1e3cc8", secondary: "#f0c81e" })?.band).toBe("#f0c81e");
    expect(matColors({ primary: "#1e3cc8", secondary: "#2440c0" })?.band).toBeNull();
    expect(matColors({ primary: "#1e3cc8", secondary: "#8a8a8a" })?.band).toBeNull();
  });

  it("turns both colours away from terracotta", () => {
    const m = matColors({ primary: TERRACOTTA, secondary: "#e0602a" });
    expect(m?.mat).not.toBe(TERRACOTTA);
    expect(m?.band === null || m?.band !== "#e0602a").toBe(true);
  });

  it("is paper when there's no colour yet", () => {
    expect(matColors(null)).toBeNull();
  });
});

function hx(v: number): string {
  return v.toString(16).padStart(2, "0");
}
