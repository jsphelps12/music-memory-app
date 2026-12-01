import { useEffect, useMemo, useState, type ReactNode } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { useIsFocused } from "expo-router";
import { LinearGradient } from "expo-linear-gradient";
import Animated, {
  Easing,
  ReduceMotion,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from "react-native-reanimated";
import { AppImage } from "@/components/AppImage";
import { useTheme } from "@/hooks/useTheme";
import type { Theme } from "@/constants/theme";

/** How far the light reaches past the hero, under the title. */
export const HERO_TAIL = 140;
/** Where the fade into the page starts, above the hero's bottom edge. */
const FADE_LEAD = 120;

/** One drift, rest to full (then it eases back the same way). */
const DRIFT_MS = 14_000;
const DRIFT_SCALE = 0.06;
// ≈12pt along a slow diagonal, up and to the right. Inside the 1.06 scale's
// overscan, so no edge ever shows.
const DRIFT_X = 6;
const DRIFT_Y = -10;
/** While playing the veil thins by ~15%, so the cover's light comes up. */
const VEIL_PLAYING = 0.85;
const VEIL_MS = 1200;
const COVER_REST = 0.98;
const COVER_MS = 700;

const inOut = Easing.inOut(Easing.sin);

/**
 * The fade from the hero into the page, as the page color's alpha at points
 * (pt) measured from FADE_LEAD above the hero's bottom edge. The old seam
 * sits at 120; the title starts at 144, where under a quarter of the light
 * is left, and it's gone by the end of the tail. Eased in and out, so
 * neither end draws a line.
 */
const FADE_STOPS: [number, number][] = [
  [0, 0],
  [40, 0.08],
  [80, 0.25],
  [120, 0.52],
  [144, 0.76],
  [180, 0.9],
  [220, 0.97],
  [FADE_LEAD + HERO_TAIL, 1],
];
const FADE_LENGTH = FADE_LEAD + HERO_TAIL;
const FADE_LOCATIONS = FADE_STOPS.map(([pt]) => pt / FADE_LENGTH) as [number, number, ...number[]];

/**
 * The moment page's hero light: the cover, heavily blurred, under a veil,
 * reaching HERO_TAIL past the hero and fading into the page so the light
 * ends softly instead of on a line. It sits behind the hero and the title
 * (absolutely placed at the top of the scroll content) and never takes
 * touches.
 *
 * While the moment's song plays it breathes: the blur drifts very slowly
 * (scale and a small translate, back and forth) and the veil thins. Pause
 * stops the drift where it is and the veil eases back. It holds still while
 * the screen isn't in front or the app is in the background, and with
 * Reduce Motion only the veil changes. blurRadius never animates.
 */
export function MomentHeroBackdrop({
  uri,
  heroHeight,
  playing,
}: {
  uri: string;
  /** The hero's height; the light reaches HERO_TAIL past it. */
  heroHeight: number;
  /** This moment's song is playing (not just loaded). */
  playing: boolean;
}) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const fadeColors = useMemo(
    () => FADE_STOPS.map(([, a]) => withAlpha(theme.colors.background, a)) as [string, string, ...string[]],
    [theme]
  );
  const reduceMotion = useReducedMotion();
  const focused = useIsFocused();
  const [appActive, setAppActive] = useState(AppState.currentState === "active");
  useEffect(() => {
    const sub = AppState.addEventListener("change", (s) => setAppActive(s === "active"));
    return () => sub.remove();
  }, []);
  const drifting = playing && focused && appActive && !reduceMotion;

  // 0 = at rest, 1 = fully drifted.
  const drift = useSharedValue(0);
  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(drift);
      drift.set(0);
      return;
    }
    if (!drifting) {
      // Stop where it is; the next play carries on from there.
      cancelAnimation(drift);
      return;
    }
    const from = drift.get();
    drift.set(
      withSequence(
        withTiming(1, { duration: Math.max(1, (1 - from) * DRIFT_MS), easing: inOut }),
        withRepeat(withTiming(0, { duration: DRIFT_MS, easing: inOut }), -1, true)
      )
    );
    return () => cancelAnimation(drift);
  }, [drifting, reduceMotion, drift]);

  const veil = useSharedValue(playing ? VEIL_PLAYING : 1);
  useEffect(() => {
    // A fade, not motion: it stays with Reduce Motion on.
    veil.set(
      withTiming(playing ? VEIL_PLAYING : 1, {
        duration: VEIL_MS,
        easing: inOut,
        reduceMotion: ReduceMotion.Never,
      })
    );
  }, [playing, veil]);

  const driftStyle = useAnimatedStyle(() => {
    const p = drift.get();
    return {
      transform: [
        { translateX: DRIFT_X * p },
        { translateY: DRIFT_Y * p },
        { scale: 1 + DRIFT_SCALE * p },
      ],
    };
  });
  const veilStyle = useAnimatedStyle(() => ({ opacity: veil.get() }));

  return (
    <View pointerEvents="none" style={[styles.container, { height: heroHeight + HERO_TAIL }]}>
      <Animated.View style={[StyleSheet.absoluteFill, driftStyle]}>
        <AppImage source={{ uri }} style={StyleSheet.absoluteFill} blurRadius={50} contentFit="cover" />
      </Animated.View>
      <Animated.View style={[StyleSheet.absoluteFill, styles.veil, veilStyle]} />
      <LinearGradient
        colors={fadeColors}
        locations={FADE_LOCATIONS}
        style={[styles.fade, { top: heroHeight - FADE_LEAD }]}
      />
    </View>
  );
}

/**
 * The hero's cover: it settles from just under full size to full size when
 * the song starts, and back when it pauses. Still with Reduce Motion.
 */
export function MomentHeroCover({ playing, children }: { playing: boolean; children: ReactNode }) {
  const reduceMotion = useReducedMotion();
  const scale = useSharedValue(playing || reduceMotion ? 1 : COVER_REST);
  useEffect(() => {
    if (reduceMotion) {
      cancelAnimation(scale);
      scale.set(1);
      return;
    }
    scale.set(withTiming(playing ? 1 : COVER_REST, { duration: COVER_MS, easing: Easing.out(Easing.cubic) }));
  }, [playing, reduceMotion, scale]);
  const coverStyle = useAnimatedStyle(() => ({ transform: [{ scale: scale.get() }] }));
  return <Animated.View style={coverStyle}>{children}</Animated.View>;
}

/** The page color at an alpha; the same color at 0 so the fade never passes through gray. */
function withAlpha(color: string, alpha: number): string {
  const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  if (!m) return alpha >= 1 ? color : "transparent";
  const [r, g, b] = [m[1], m[2], m[3]].map((h) => parseInt(h, 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      position: "absolute",
      top: 0,
      left: 0,
      right: 0,
      overflow: "hidden",
    },
    veil: {
      backgroundColor: theme.colors.artVeil,
    },
    fade: {
      position: "absolute",
      left: 0,
      right: 0,
      height: FADE_LENGTH,
    },
  });
}
