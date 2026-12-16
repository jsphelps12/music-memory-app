import { useEffect, useState } from "react";
import { cachedCoverColors, measureCoverColors } from "@/lib/artColor";
import type { CoverColors } from "@/lib/coverColor";

type Url = string | null | undefined;

/** undefined: not measured yet; null: can't be (no cover, or not an Apple one). */
export type MaybeColors = CoverColors | null | undefined;

function known(urls: readonly Url[]): MaybeColors[] {
  return urls.map((u) => (u ? cachedCoverColors(u) : null));
}

/**
 * The colours of a few covers (lib/artColor.ts, lib/coverColor.ts): each
 * undefined until it's measured, null when it can't be (no cover, or not an
 * Apple one). Covers already measured this session come back on the first
 * render.
 */
export function useCoverColors(urls: readonly Url[]): MaybeColors[] {
  const key = urls.map((u) => u ?? "").join("\n");
  const [colors, setColors] = useState(() => ({ key, list: known(urls) }));

  useEffect(() => {
    const list = key ? key.split("\n") : [];
    setColors({ key, list: known(list) });
    const missing = list.filter((u) => u && cachedCoverColors(u) === undefined);
    if (missing.length === 0) return;
    let live = true;
    void Promise.all(missing.map(measureCoverColors)).then(() => {
      if (live) setColors({ key, list: known(list) });
    });
    return () => {
      live = false;
    };
  }, [key]);

  // Between a change of covers and the effect: what's cached for the new ones.
  return colors.key === key ? colors.list : known(urls);
}

/** One cover's colours (useCoverColors); null until measured or when it can't be. */
export function useCoverColor(url: Url): CoverColors | null {
  return useCoverColors([url])[0] ?? null;
}
