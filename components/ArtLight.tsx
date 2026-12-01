import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { Easing, runOnJS, useAnimatedStyle, useSharedValue, withTiming } from "react-native-reanimated";
import { LinearGradient } from "expo-linear-gradient";
import { AppImage } from "@/components/AppImage";
import { artworkUrlAtSize } from "@/lib/itunes";

const FADE_MS = 450;

/**
 * The light a song's cover casts on what's around it (lib/artLight.ts has
 * the rules): the cover itself, small and heavily blurred, so the color only
 * ever comes from the artwork. It's strongest beside the cover (on the left)
 * and fades into the surface under it. Changes of strength fade; at 0 it
 * fades out and unmounts. It sits behind its siblings and never takes touches.
 */
export function ArtLight({
  uri,
  strength,
  surface,
  fadeEdges = true,
}: {
  uri: string;
  /** 0–1: how much of the cover's light shows (0 = none). */
  strength: number;
  /** The color it fades into (the page or card under it). */
  surface: string;
  /** Fade the top and bottom too (a row on the page), or not (inside a card). */
  fadeEdges?: boolean;
}) {
  const [mounted, setMounted] = useState(strength > 0);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (strength > 0) setMounted(true);
  }, [strength]);

  useEffect(() => {
    if (!mounted) return;
    opacity.set(
      withTiming(strength, { duration: FADE_MS, easing: Easing.out(Easing.quad) }, (finished) => {
        if (finished && strength <= 0) runOnJS(setMounted)(false);
      })
    );
  }, [mounted, strength, opacity]);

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
      <LinearGradient
        colors={[clear, surface]}
        start={{ x: 0.12, y: 0.5 }}
        end={{ x: 1, y: 0.5 }}
        style={StyleSheet.absoluteFill}
      />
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

/** The same color at zero alpha, so a fade doesn't pass through gray. */
function transparent(color: string): string {
  return /^#[0-9a-f]{6}$/i.test(color) ? `${color}00` : "transparent";
}
