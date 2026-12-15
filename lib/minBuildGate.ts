import { Platform } from "react-native";
import * as Application from "expo-application";
import { supabase } from "@/lib/supabase";

// Min-build gate (build 23): the server's app_config.min_supported_build is
// the floor; a binary below it shows the update screen instead of the app.
// Raising the floor is how future teardowns (the caboose and everything
// after) get a clean cutoff instead of waiting on adoption charts.
//
// FAIL-OPEN is the invariant. The gate may only block when it has POSITIVE
// knowledge the build is below the floor — a failed fetch, a missing row, an
// unparseable value, or an unreadable build number must all let the app run.
// A gate that can brick the app on flaky airport wifi is worse than no gate.

/**
 * Pure comparison, exported for tests: true only when both values parse as
 * integers AND current < min. Anything unparseable is "not below".
 */
export function isBuildBelowMinimum(
  currentBuild: string | null | undefined,
  minSupported: unknown
): boolean {
  const current = Number.parseInt(String(currentBuild), 10);
  const min = typeof minSupported === "number" ? minSupported : Number.parseInt(String(minSupported), 10);
  if (!Number.isFinite(current) || !Number.isFinite(min)) return false;
  // Simulator and development builds report CFBundleVersion 1 (the E2E
  // simulator app, local Xcode runs). No App Store build that carries this
  // gate is that low (the gate arrived with 1.2.0, build 8), so 1 is never
  // a store build to turn away: without this, raising the floor to 16
  // (2026-11-23) put the update screen in front of every E2E run.
  if (current <= DEVELOPMENT_BUILD) return false;
  return current < min;
}

/** What simulator and development builds report as their build number. */
export const DEVELOPMENT_BUILD = 1;

/**
 * The app_config key holding this platform's floor, or null for no gate.
 * Build numbers are per platform (iOS CFBundleVersion, Android versionCode)
 * and count separately, so iOS's floor (16 and up) would turn away every
 * early Android build: Android reads its own key, and with no such row
 * there is no Android floor (fail-open). Only iOS and Android are gated.
 */
export function minBuildKeyFor(os: string): string | null {
  if (os === "ios") return "min_supported_build";
  if (os === "android") return "min_supported_build_android";
  return null;
}

/** Where "Update Soundtracks" goes: the store this platform installs from. */
export function updateStoreFor(os: string): { name: string; url: string } {
  if (os === "android") {
    return { name: "Google Play", url: "https://play.google.com/store/apps/details?id=com.joshuaphelps.musicmemory" };
  }
  return { name: "the App Store", url: "https://apps.apple.com/us/app/soundtracks/id6759203604" };
}

/**
 * True when this binary is below the server floor. Resolves false on any
 * failure (fail-open).
 */
export async function checkUpdateRequired(): Promise<boolean> {
  const key = minBuildKeyFor(Platform.OS);
  if (!key) return false;
  try {
    const { data, error } = await supabase
      .from("app_config")
      .select("value")
      .eq("key", key)
      .single();
    if (error || !data) return false;
    return isBuildBelowMinimum(Application.nativeBuildVersion, data.value);
  } catch {
    return false;
  }
}
