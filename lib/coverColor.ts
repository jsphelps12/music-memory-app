/**
 * Cover colours (DESIGN.md, Cover Colours Rule): the colours a song's cover
 * lends to crisp shapes (a calendar day, the progress line, the share card's
 * mat), and the rules that keep them honest. Pure: no fetching here; the
 * covers are read by lib/artColor.ts and these functions decide what to draw.
 *
 * - A cover gives a main colour (the heaviest hue family, weighted by how
 *   vivid each pixel is) and, when it has one, a second colour distinct
 *   enough from the first to stand beside it.
 * - Terracotta is the app's one signal colour, so a cover colour near it is
 *   turned away from it (awayFromSignal) before it's drawn anywhere.
 * - Grey and near-grey covers (isMuted) keep their colour where a shape
 *   only says "there's a song here" (the calendar), and fall back to the
 *   surface where a grey would just look dull (the share card's mat, the
 *   progress line).
 * - Words on a cover colour are ink or paper, whichever reads better; a
 *   line next to a track is lightened or darkened until it shows.
 */

export interface CoverColors {
  /** The cover's main colour, #rrggbb. */
  primary: string;
  /** A second colour distinct enough from the main one, or null. */
  secondary: string | null;
}

/** Warm ink and paper (constants/theme lightColors), the two text colours on a cover colour. */
export const INK = "#23222B";
export const PAPER = "#FBF7F2";

/** Terracotta's hue (light #D9693F ≈ 16°, dark #EE8B62 ≈ 18°). */
const SIGNAL_HUE = 17;
/** Hues this close to terracotta's are turned away from it… */
const SIGNAL_NEAR = 18;
/** …to this far from it, on the side they were on. */
const SIGNAL_CLEAR = 24;

const BINS = 12;

/**
 * The main and second colour of an RGBA image (a 16×16 cover). The main one
 * is the heaviest hue family, weighted by saturation² × value and averaged
 * within the family; a cover that's mostly grey gives its average. The second
 * is the heaviest family at least 60° from the main one carrying a real share
 * of the colour, and only if it also looks different (colourDistance).
 */
export function coverColors(data: ArrayLike<number>, width: number, height: number): CoverColors {
  const step = Math.max(1, Math.floor(Math.max(width, height) / 24));
  const weight = new Array<number>(BINS).fill(0);
  const sum = Array.from({ length: BINS }, () => [0, 0, 0]);
  const all = [0, 0, 0];
  let n = 0;
  for (let y = 0; y < height; y += step) {
    for (let x = 0; x < width; x += step) {
      const i = (y * width + x) * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      all[0] += r;
      all[1] += g;
      all[2] += b;
      n++;
      const { h, s, v } = hsv(r, g, b);
      if (s < 0.2 || v < 0.15) continue;
      const bin = Math.floor(h / (360 / BINS)) % BINS;
      const w = s * s * v;
      weight[bin] += w;
      sum[bin][0] += r * w;
      sum[bin][1] += g * w;
      sum[bin][2] += b * w;
    }
  }
  if (n === 0) return { primary: "#808080", secondary: null };
  let best = 0;
  for (let i = 1; i < BINS; i++) if (weight[best] < weight[i]) best = i;
  // Mostly grey: the cover's average, not a speck of colour in it.
  if (weight[best] < n * 0.04) {
    return { primary: hex(all[0] / n, all[1] / n, all[2] / n), secondary: null };
  }
  const mean = (bin: number) => hex(sum[bin][0] / weight[bin], sum[bin][1] / weight[bin], sum[bin][2] / weight[bin]);
  const primary = mean(best);
  let second = -1;
  for (let i = 0; i < BINS; i++) {
    const apart = Math.min(Math.abs(i - best), BINS - Math.abs(i - best));
    if (apart < 2) continue;
    if (weight[i] < weight[best] * 0.12 || weight[i] < n * 0.02) continue;
    if (second < 0 || weight[second] < weight[i]) second = i;
  }
  const secondary = second >= 0 ? mean(second) : null;
  return {
    primary,
    secondary: secondary && colourDistance(primary, secondary) >= 90 ? secondary : null,
  };
}

/** Relative luminance (WCAG), 0 to 1, of a #rrggbb. */
export function luminance(color: string): number {
  const [r, g, b] = rgb(color).map((c) => {
    const x = c / 255;
    return x <= 0.03928 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast ratio between two #rrggbb colours, 1 to 21. */
export function contrast(a: string, b: string): number {
  const la = luminance(a);
  const lb = luminance(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/**
 * Ink or paper for words over one or more colours (a split calendar day):
 * whichever keeps the better contrast against the worst of them.
 */
export function textOn(colors: string | readonly string[], ink = INK, paper = PAPER): string {
  const list = typeof colors === "string" ? [colors] : colors;
  const worst = (t: string) => Math.min(...list.map((c) => contrast(c, t)));
  return worst(ink) >= worst(paper) ? ink : paper;
}

/** Grey or nearly: too little colour to stand for the song on its own. */
export function isMuted(color: string): boolean {
  const [r, g, b] = rgb(color);
  const { s } = hsv(r, g, b);
  return s < 0.15 || (Math.max(r, g, b) - Math.min(r, g, b)) / 255 < 0.08;
}

/**
 * A cover colour turned away from terracotta, the signal colour: a vivid hue
 * within SIGNAL_NEAR of it moves to SIGNAL_CLEAR away, on the side it was on
 * (an orange goes amber, a red-orange goes crimson). Brightness and
 * saturation stay. Dull and dark colours (brown, rust in shadow) don't read
 * as the signal and are left alone.
 */
export function awayFromSignal(color: string): string {
  const [r, g, b] = rgb(color);
  const { h, s, v } = hsv(r, g, b);
  if (s < 0.35 || v < 0.4) return color;
  const d = signedHueDistance(h, SIGNAL_HUE);
  if (Math.abs(d) >= SIGNAL_NEAR) return color;
  const hue = (SIGNAL_HUE + (d < 0 ? -SIGNAL_CLEAR : SIGNAL_CLEAR) + 360) % 360;
  return fromHsv(hue, s, v);
}

/**
 * The colour, lightened or darkened (towards paper or ink, keeping its hue
 * as long as it can) until it has `min` contrast against `against`. Goes
 * whichever way gets there with the smaller change.
 */
export function withContrast(color: string, against: string, min = 3, ink = INK, paper = PAPER): string {
  if (contrast(color, against) >= min) return color;
  const toward = (target: string) => {
    for (let t = 0.05; t <= 1.0001; t += 0.05) {
      const c = mix(color, target, t);
      if (contrast(c, against) >= min) return { c, t };
    }
    return { c: target, t: 2 };
  };
  const darker = toward(ink);
  const lighter = toward(paper);
  return darker.t <= lighter.t ? darker.c : lighter.c;
}

/** Contrast the day number keeps on its fill (WCAG AA for small text). */
export const DAY_TEXT_CONTRAST = 4.5;

/**
 * A calendar day's fill, one colour per moment that day (a split day has two
 * or three): each turned off the signal, the number in ink or paper over all
 * of them, each fill nudged lighter or darker just enough that the number
 * keeps DAY_TEXT_CONTRAST, and a ring when the fill would vanish into `page`
 * (a white or black cover) so a filled day never reads as an empty one.
 */
export function dayFill(colors: string | readonly string[], page: string): { fills: string[]; text: string; ring: boolean } {
  const shifted = (typeof colors === "string" ? [colors] : colors).map(awayFromSignal);
  const text = textOn(shifted);
  const fills = shifted.map((c) => withContrast(c, text, DAY_TEXT_CONTRAST));
  return { fills, text, ring: fills.some((f) => contrast(f, page) < 1.35) };
}

/**
 * The progress line in the song's colour, visible against its track (3:1,
 * WCAG's floor for a graphic); null for a grey cover, which keeps the
 * default ink line instead of looking switched off.
 */
export function progressColor(color: string | null | undefined, track: string): string | null {
  if (!color || isMuted(color)) return null;
  return withContrast(awayFromSignal(color), track, 3);
}

/**
 * The share card's mat: the main colour, a band of the second when there's
 * a distinct one, and the words' colour. Null for a grey cover: the card
 * stays paper rather than go dull.
 */
export function matColors(colors: CoverColors | null | undefined): { mat: string; band: string | null; text: string } | null {
  if (!colors || isMuted(colors.primary)) return null;
  const mat = awayFromSignal(colors.primary);
  const second = colors.secondary && !isMuted(colors.secondary) ? awayFromSignal(colors.secondary) : null;
  const band = second && colourDistance(mat, second) >= 90 ? second : null;
  return { mat, band, text: textOn(mat) };
}

/** How different two colours look, roughly (weighted RGB distance, 0 to ~765). */
export function colourDistance(a: string, b: string): number {
  const [r1, g1, b1] = rgb(a);
  const [r2, g2, b2] = rgb(b);
  const rm = (r1 + r2) / 2;
  const dr = r1 - r2;
  const dg = g1 - g2;
  const db = b1 - b2;
  return Math.sqrt((2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db);
}

/** Blend two #rrggbb colours: t 0 is `a`, 1 is `b`. */
export function mix(a: string, b: string, t: number): string {
  const x = rgb(a);
  const y = rgb(b);
  return hex(x[0] + (y[0] - x[0]) * t, x[1] + (y[1] - x[1]) * t, x[2] + (y[2] - x[2]) * t);
}

/** The same #rrggbb at `alpha` (0 to 1), for a fade that mustn't pass through grey. */
export function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return "transparent";
  return `${color}${Math.round(Math.max(0, Math.min(1, alpha)) * 255).toString(16).padStart(2, "0")}`;
}

function rgb(color: string): [number, number, number] {
  const n = /^#[0-9a-f]{6}$/i.test(color) ? color : "#808080";
  return [parseInt(n.slice(1, 3), 16), parseInt(n.slice(3, 5), 16), parseInt(n.slice(5, 7), 16)];
}

function hex(r: number, g: number, b: number): string {
  const c = (x: number) => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}

function hsv(r: number, g: number, b: number): { h: number; s: number; v: number } {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  const v = max / 255;
  const s = max === 0 ? 0 : d / max;
  const sector = d === 0 ? 0 : max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (sector * 60 + 360) % 360, s, v };
}

function fromHsv(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return hex((r + m) * 255, (g + m) * 255, (b + m) * 255);
}

/** From `to` to `h`, in degrees, -180 to 180. */
function signedHueDistance(h: number, to: number): number {
  return ((h - to + 540) % 360) - 180;
}
