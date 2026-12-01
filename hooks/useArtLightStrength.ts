import { useEffect, useState } from "react";
import { useTheme } from "@/hooks/useTheme";
import { cachedArtChroma, measureArtChroma } from "@/lib/artColor";
import { artLightStrength, type ArtLightRole } from "@/lib/artLight";

/**
 * How strong a cover's light is on this surface (lib/artLight.ts), 0 for
 * none. In light mode the cover is measured first (lib/artColor.ts) and has
 * no light until it is; in dark mode it isn't measured at all.
 */
export function useArtLightStrength(
  artworkUrl: string | null | undefined,
  role: ArtLightRole,
  paused = false
): number {
  const { isDark } = useTheme();
  const measure = !!artworkUrl && !isDark;
  const [chroma, setChroma] = useState<number | null | undefined>(() =>
    measure ? cachedArtChroma(artworkUrl!) : undefined
  );

  useEffect(() => {
    if (!measure) return;
    const known = cachedArtChroma(artworkUrl!);
    if (known !== undefined) {
      setChroma(known);
      return;
    }
    setChroma(undefined);
    let live = true;
    void measureArtChroma(artworkUrl!).then((value) => {
      if (live) setChroma(value);
    });
    return () => {
      live = false;
    };
  }, [artworkUrl, measure]);

  if (!artworkUrl) return 0;
  return artLightStrength({ role, isDark, chroma, paused });
}
