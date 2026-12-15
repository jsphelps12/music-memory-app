import { requireNativeView } from "expo";
import { useSyncExternalStore } from "react";
import type { StyleProp, ViewStyle } from "react-native";

// Trial (native/swiftui-trial): the moment page drawn in SwiftUI
// (modules/moment-detail-native/ios). JS loads the moment and runs every
// action; the native view draws the page and reports taps. Only trial builds
// (EXPO_PUBLIC_NATIVE_TRIAL=1) show it, to compare with the React Native page.

export interface MomentDetailMenuItem {
  key: string;
  label: string;
  /** SF Symbol name. */
  symbol?: string;
  destructive?: boolean;
}

export interface MomentDetailNativeProps {
  colors: Record<string, string>;
  dark: boolean;
  topInset: number;
  whenLine: string;
  title: string;
  artist: string;
  album?: string | null;
  artworkUrl?: string | null;
  photoUrls: string[];
  stripUrls: string[];
  stripVideo: boolean[];
  reflection: string[];
  contributor?: string | null;
  peopleLine?: string | null;
  weatherLine?: string | null;
  moodLine?: string | null;
  placeLabel?: string | null;
  lat?: number | null;
  lng?: number | null;
  hasSong: boolean;
  /** "play" | "pause" | "resume" | "unavailable" */
  playState: string;
  playHint: string;
  position: number;
  duration: number;
  partFraction?: number | null;
  canShare: boolean;
  menu: MomentDetailMenuItem[];
  style?: StyleProp<ViewStyle>;
  onBack?: () => void;
  onShare?: () => void;
  onMenu?: (e: { nativeEvent: { key: string } }) => void;
  onPlayToggle?: () => void;
  onSeek?: (e: { nativeEvent: { seconds: number } }) => void;
  onOpenSong?: () => void;
  onOpenArtist?: () => void;
  onOpenAlbum?: () => void;
  onOpenPhoto?: (e: { nativeEvent: { index: number } }) => void;
  onOpenMap?: () => void;
}

let NativeView: React.ComponentType<MomentDetailNativeProps> | null = null;
try {
  NativeView = requireNativeView<MomentDetailNativeProps>("MomentDetailNative", "MomentDetailView");
} catch {
  NativeView = null;
}

/** The SwiftUI page, or null on a build without it. */
export const MomentDetailNativeView = NativeView;

/** Trial builds only: a switch between the React Native and SwiftUI pages. */
export const NATIVE_TRIAL = process.env.EXPO_PUBLIC_NATIVE_TRIAL === "1";

// Which page the trial shows, kept across moments (SwiftUI first).
let nativeMode = true;
const listeners = new Set<() => void>();

export function setNativeTrialMode(on: boolean) {
  nativeMode = on;
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** True when the trial shows the SwiftUI page (never outside trial builds). */
export function useNativeTrialMode(): boolean {
  const on = useSyncExternalStore(subscribe, () => nativeMode);
  return NATIVE_TRIAL && !!NativeView && on;
}
