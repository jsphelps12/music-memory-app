/**
 * Maps on Android need a Google Maps key baked into the build (the
 * react-native-maps plugin's androidGoogleMapsApiKey); without one the map
 * throws, so it must stay hidden. iOS always has Apple Maps, and its "Open in
 * Maps" URL must not change.
 */
import { describe, it, expect, vi } from "vitest";

vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));
vi.mock("expo-constants", () => ({ default: { expoConfig: { plugins: [] } } }));

import { mapsAvailableFor, openInMapsUrl } from "../maps";

describe("mapsAvailableFor", () => {
  it("is always true on iOS", () => {
    expect(mapsAvailableFor("ios", undefined)).toBe(true);
    expect(mapsAvailableFor("ios", [])).toBe(true);
  });

  it("is true on Android only with a non-empty key on the maps plugin", () => {
    expect(mapsAvailableFor("android", [["react-native-maps", { androidGoogleMapsApiKey: "k" }]])).toBe(true);
    expect(mapsAvailableFor("android", [["react-native-maps", { androidGoogleMapsApiKey: "" }]])).toBe(false);
    expect(mapsAvailableFor("android", [["react-native-maps", {}]])).toBe(false);
    expect(mapsAvailableFor("android", ["react-native-maps"])).toBe(false);
    expect(mapsAvailableFor("android", [["react-native-maps", { useGoogleMapsOnAndroid: false }]])).toBe(false);
    expect(mapsAvailableFor("android", [["expo-router", { androidGoogleMapsApiKey: "k" }]])).toBe(false);
  });

  it("fails closed on a missing or odd plugin list, and off iOS and Android", () => {
    expect(mapsAvailableFor("android", undefined)).toBe(false);
    expect(mapsAvailableFor("android", null)).toBe(false);
    expect(mapsAvailableFor("android", "react-native-maps")).toBe(false);
    expect(mapsAvailableFor("android", [null, ["react-native-maps", null]])).toBe(false);
    expect(mapsAvailableFor("web", [["react-native-maps", { androidGoogleMapsApiKey: "k" }]])).toBe(false);
  });
});

describe("openInMapsUrl", () => {
  it("keeps the Apple Maps URL on iOS", () => {
    expect(openInMapsUrl("ios", 51.5, -0.12, "Hyde Park, London")).toBe("maps://?q=Hyde%20Park%2C%20London&ll=51.5,-0.12");
    expect(openInMapsUrl("ios", 1, 2, null)).toBe("maps://?q=&ll=1,2");
  });

  it("uses a geo: URI on Android, with the place as the pin's label", () => {
    expect(openInMapsUrl("android", 51.5, -0.12, "Hyde Park, London")).toBe("geo:51.5,-0.12?q=51.5,-0.12(Hyde%20Park%2C%20London)");
    expect(openInMapsUrl("android", 1, 2, undefined)).toBe("geo:1,2?q=1,2");
  });
});
