import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { AppImage } from "@/components/AppImage";
import { artworkUrlAtSize } from "@/lib/itunes";
import { useArtLightStrength } from "@/hooks/useArtLightStrength";
import type { ArtLightRole } from "@/lib/artLight";

const FADE_MS = 450;

/**
 * The light a song's cover casts on what's around it (lib/artLight.ts has
 * the rules): the cover itself, small and heavily blurred, so the color only
 * ever comes from the artwork. By default it's strongest beside the cover (on
 * the left) and fades into the surface under it; "centered" (Journal rows,
 * owner's pick 2026-12-08) keeps the screen edge soft and puts the light
 * behind the cover and title. Changes of strength fade; at 0 it fades out
 * and unmounts. It sits behind its siblings and never takes touches.
 */
export function ArtLight({
  uri,
  strength,
  surface,
  fadeEdges = true,
  fadeMs = FADE_MS,
  shape = "side",
}: {
  uri: string;
  /** 0–1: how much of the cover's light shows (0 = none). */
  strength: number;
  /** The color it fades into (the page or card under it). */
  surface: string;
  /** Fade the top and bottom too (a row on the page), or not (inside a card). */
  fadeEdges?: boolean;
  /** How long a change of strength takes (the arriving row settles slowly). */
  fadeMs?: number;
  /** "side": brightest at the left edge. "centered": brightest behind the cover and title. */
  shape?: "side" | "centered";
}) {
  const [mounted, setMounted] = useState(strength > 0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (strength > 0) setMounted(true);
  }, [strength]);

  useEffect(() => {
    if (!mounted) return;
    opacity.set(
      withTiming(strength, { duration: fadeMs, easing: Easing.out(Easing.quad) }, (finished) => {
        if (finished && strength <= 0) runOnJS(setMounted)(false);
      })
    );
  }, [mounted, strength, fadeMs, opacity]);

  const imageStyle = useAnimatedStyle(() => ({ opacity: opacity.get() }));

  if (!mounted) return null;
  const clear = transparent(surface);
  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Animated.View style={[StyleSheet.absoluteFill, imageStyle]}>
        <AppImage
          source={{ uri: artworkUrlAtSize(uri, 100) }}
          style={StyleSheet.absoluteFill}
          blurRadius={40}
          contentFit="cover"
        />
      </Animated.View>
      {shape === "centered" ? (
        <LinearGradient
          colors={[withAlpha(surface, 0.55), clear, clear, surface]}
          locations={[0, 0.3, 0.5, 1]}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      ) : (
        <LinearGradient
          colors={[clear, surface]}
          start={{ x: 0.12, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      {fadeEdges ? (
        <LinearGradient
          colors={[surface, clear, clear, surface]}
          locations={[0, 0.3, 0.7, 1]}
          style={StyleSheet.absoluteFill}
        />
      ) : null}
    </View>
  );
}

/**
 * The light of whichever song is chosen now, cross-fading when it changes
 * (capture's "Different song"): the old cover fades out under the new one
 * fading in, and no song fades it all out. Strength comes from the role
 * (lib/artLight.ts), so paper still skips muted covers.
 */
export function SongArtLight({
  uri,
  role,
  surface,
  fadeEdges = true,
}: {
  uri: string | null | undefined;
  role: ArtLightRole;
  surface: string;
  fadeEdges?: boolean;
}) {
  // The cover on now (last) and at most the one fading out before it.
  const current = uri || null;
  const [shown, setShown] = useState<{ current: string | null; layers: string[] }>(() => ({
    current,
    layers: current ? [current] : [],
  }));
  if (shown.current !== current) {
    const kept = shown.layers.filter((u) => u !== current).slice(-1);
    setShown({ current, layers: current ? [...kept, current] : kept });
  }

  return (
    <>
      {shown.layers.map((layer) => (
        <SongArtLightLayer
          key={layer}
          uri={layer}
          role={role}
          on={layer === current}
          surface={surface}
          fadeEdges={fadeEdges}
        />
      ))}
    </>
  );
}

function SongArtLightLayer({
  uri,
  role,
  on,
  surface,
  fadeEdges,
}: {
  uri: string;
  role: ArtLightRole;
  on: boolean;
  surface: string;
  fadeEdges: boolean;
}) {
  const strength = useArtLightStrength(uri, role);
  return <ArtLight uri={uri} strength={on ? strength : 0} surface={surface} fadeEdges={fadeEdges} />;
}

/** The same color at zero alpha, so a fade doesn't pass through gray. */
function transparent(color: string): string {
  return withAlpha(color, 0);
}

/** A #rrggbb color at an alpha (0–1); anything else fades to transparent. */
function withAlpha(color: string, alpha: number): string {
  if (!/^#[0-9a-f]{6}$/i.test(color)) return "transparent";
  return color + Math.round(alpha * 255).toString(16).padStart(2, "0");
}
