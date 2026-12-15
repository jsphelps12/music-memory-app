// Maps (react-native-maps): the mini map on a moment with a place, and the
// Journal's Map view. On iOS they are Apple Maps and always work. On Android
// they are Google Maps, which throws without an API key, so there they show
// only when the build was given one: app.config.ts passes the
// GOOGLE_MAPS_ANDROID_API_KEY build variable to the react-native-maps plugin
// as `androidGoogleMapsApiKey`, and the resolved plugin list is part of the
// config embedded in the app (Constants.expoConfig.plugins). No key, or a
// config without the list: no map, never a crash.

import { Platform } from "react-native";
import Constants from "expo-constants";

/** Pure, for tests: whether react-native-maps can draw a map on `os` with these config plugins. */
export function mapsAvailableFor(os: string, plugins: unknown): boolean {
  if (os === "ios") return true;
  if (os !== "android" || !Array.isArray(plugins)) return false;
  return plugins.some(
    (entry) =>
      Array.isArray(entry) &&
      entry[0] === "react-native-maps" &&
      typeof entry[1]?.androidGoogleMapsApiKey === "string" &&
      entry[1].androidGoogleMapsApiKey.length > 0
  );
}

export const MAPS_AVAILABLE = mapsAvailableFor(Platform.OS, Constants.expoConfig?.plugins);

/**
 * "Open in Maps" for a place: Apple Maps on iOS (the URL it always used),
 * and a geo: URI elsewhere, which Android hands to whatever maps app the
 * person uses.
 */
export function openInMapsUrl(os: string, lat: number, lng: number, label: string | null | undefined): string {
  const q = encodeURIComponent(label ?? "");
  if (os === "ios") return `maps://?q=${q}&ll=${lat},${lng}`;
  return q ? `geo:${lat},${lng}?q=${lat},${lng}(${q})` : `geo:${lat},${lng}?q=${lat},${lng}`;
}
