// Fitting a fixed-size render into the room a screen has for it. The share
// card renders (and exports) at its real size; only its on-screen preview is
// scaled down by this factor (app/share-card.tsx).

export interface Size {
  width: number;
  height: number;
}

/**
 * The scale that fits `content` inside `area`: never above 1 (a preview
 * never grows past the real thing), and null until both sizes are real
 * (before the area is measured).
 */
export function fitScale(content: Size, area: Size): number | null {
  const sizes = [content.width, content.height, area.width, area.height];
  if (!sizes.every((n) => Number.isFinite(n) && n > 0)) return null;
  return Math.min(1, area.width / content.width, area.height / content.height);
}
