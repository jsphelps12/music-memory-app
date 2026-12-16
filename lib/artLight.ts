/**
 * Cover light (2026-12): the light a song's cover casts around it, drawn by
 * components/ArtLight. These are the rules for how strong it is.
 *
 * Colour lives inside shapes; the page is paper (clean pass, 2026-12-16):
 * rows in a list no longer carry a light, playing or not. What's left is the
 * mini player (lit inside its own capsule), the chosen song's block at the
 * top of capture, and the moment page's hero (components/MomentHeroBackdrop,
 * which has its own numbers).
 *
 * - On night (dark theme) any cover glows. On paper a muted cover only leaves
 *   a gray smudge, so light mode fades the light out as a cover's blurred
 *   color goes toward gray (glowChroma) and draws none until it's measured.
 *
 * Owner's choice 2026-12-01, from the subtle/medium/strong mockups: the mini
 * player medium on paper, strong on night.
 *
 * The chosen song's block in capture ("capture", 2026-12) is lit like the
 * playing row used to be on paper (0.5), but lower on night: its serif title
 * and artist sit right on the light, and at 0.85 a bright cover (a white or
 * yellow sleeve) left the warm white title near 2:1 beside the cover. At 0.6
 * the worst cover keeps it above 3:1.
 */

export type ArtLightRole = "mini" | "capture";

export const ART_LIGHT_STRENGTH: Record<"light" | "dark", Record<ArtLightRole, number>> = {
  light: { mini: 0.45, capture: 0.5 },
  dark: { mini: 0.8, capture: 0.6 },
};

/** The mini player's light while its song is paused, as a share of playing. */
export const PAUSED_SHARE = 0.6;

/**
 * Blurred-cover chroma (0–255) below which a cover reads as gray on paper,
 * and above which it gets its full light. Calibrated on 21 covers: Money,
 * blond, Random Access Memories, Purple Rain, Holocene and Abbey Road all
 * measure 22 or less; Lover 40, SOS 61, Nevermind 153.
 */
export const MUTED_CHROMA = 22;
export const VIVID_CHROMA = 45;

/** How much of its light a cover gets on paper: 0 for muted, 1 for vivid. */
export function colorShare(chroma: number | null | undefined): number {
  if (chroma == null || !Number.isFinite(chroma)) return 0;
  if (chroma <= MUTED_CHROMA) return 0;
  if (chroma >= VIVID_CHROMA) return 1;
  return (chroma - MUTED_CHROMA) / (VIVID_CHROMA - MUTED_CHROMA);
}

/**
 * How much of a cover's light shows (0 = none) for a surface.
 * `chroma` only matters in light mode; null there (not measured yet, or a
 * cover that can't be measured) means no light, so nothing flashes gray.
 */
export function artLightStrength({
  role,
  isDark,
  chroma,
  paused = false,
}: {
  role: ArtLightRole;
  isDark: boolean;
  chroma: number | null | undefined;
  paused?: boolean;
}): number {
  const base = ART_LIGHT_STRENGTH[isDark ? "dark" : "light"][role];
  const share = isDark ? 1 : colorShare(chroma);
  const pause = role === "mini" && paused ? PAUSED_SHARE : 1;
  return round(base * share * pause);
}

/**
 * The color a cover shows once blurred, as chroma (max minus min channel,
 * 0–255): the image averaged down to a 4×4 grid, the mean chroma of those
 * cells. `rgba` is width×height RGBA pixels (a 16×16 thumbnail is plenty).
 */
export function glowChroma(rgba: ArrayLike<number>, width: number, height: number, cells = 4): number {
  if (width <= 0 || height <= 0 || rgba.length < width * height * 4) return 0;
  let sum = 0;
  let counted = 0;
  for (let cy = 0; cy < cells; cy++) {
    const y0 = Math.floor((cy * height) / cells);
    const y1 = Math.max(y0 + 1, Math.floor(((cy + 1) * height) / cells));
    for (let cx = 0; cx < cells; cx++) {
      const x0 = Math.floor((cx * width) / cells);
      const x1 = Math.max(x0 + 1, Math.floor(((cx + 1) * width) / cells));
      let r = 0;
      let g = 0;
      let b = 0;
      let n = 0;
      for (let y = y0; y < y1 && y < height; y++) {
        for (let x = x0; x < x1 && x < width; x++) {
          const i = (y * width + x) * 4;
          r += rgba[i];
          g += rgba[i + 1];
          b += rgba[i + 2];
          n++;
        }
      }
      if (n === 0) continue;
      r /= n;
      g /= n;
      b /= n;
      sum += Math.max(r, g, b) - Math.min(r, g, b);
      counted++;
    }
  }
  return counted ? sum / counted : 0;
}

function round(n: number): number {
  return Math.round(n * 1000) / 1000;
}
