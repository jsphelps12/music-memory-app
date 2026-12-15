/**
 * The min-build gate's one invariant is FAIL-OPEN: it may only block when it
 * has positive knowledge the build is below the floor. These tests pin the
 * pure comparison — every unparseable/missing input must mean "not below",
 * because a gate that bricks the app on a bad config value or a weird build
 * string is worse than no gate.
 */
import { describe, it, expect, vi } from "vitest";

// minBuildGate imports the supabase client and expo-application (both
// transitively react-native); the pure comparison touches neither.
vi.mock("@/lib/supabase", () => ({ supabase: {} }));
vi.mock("expo-application", () => ({ nativeBuildVersion: "23" }));
vi.mock("react-native", () => ({ Platform: { OS: "ios" } }));

import { isBuildBelowMinimum, minBuildKeyFor, updateStoreFor } from "../minBuildGate";

describe("minBuildKeyFor", () => {
  it("keeps iOS on the key it always read", () => {
    expect(minBuildKeyFor("ios")).toBe("min_supported_build");
  });

  it("gives Android its own floor, so iOS's never turns away an Android build", () => {
    expect(minBuildKeyFor("android")).toBe("min_supported_build_android");
    expect(minBuildKeyFor("android")).not.toBe(minBuildKeyFor("ios"));
  });

  it("gates nothing else", () => {
    expect(minBuildKeyFor("web")).toBeNull();
    expect(minBuildKeyFor("")).toBeNull();
  });
});

describe("updateStoreFor", () => {
  it("sends iOS to the App Store listing it always used", () => {
    expect(updateStoreFor("ios")).toEqual({
      name: "the App Store",
      url: "https://apps.apple.com/us/app/soundtracks/id6759203604",
    });
  });

  it("sends Android to Google Play, never the App Store", () => {
    const store = updateStoreFor("android");
    expect(store.name).toBe("Google Play");
    expect(store.url).toBe("https://play.google.com/store/apps/details?id=com.joshuaphelps.musicmemory");
  });
});

describe("isBuildBelowMinimum", () => {
  it("blocks only when current < min", () => {
    expect(isBuildBelowMinimum("22", 23)).toBe(true);
    expect(isBuildBelowMinimum("23", 23)).toBe(false);
    expect(isBuildBelowMinimum("24", 23)).toBe(false);
  });

  it("never turns away a simulator or development build (build 1)", () => {
    expect(isBuildBelowMinimum("1", 16)).toBe(false);
    expect(isBuildBelowMinimum("0", 16)).toBe(false);
    expect(isBuildBelowMinimum("8", 16)).toBe(true);
  });

  it("accepts the jsonb value as number or numeric string", () => {
    expect(isBuildBelowMinimum("7", "8")).toBe(true);
    expect(isBuildBelowMinimum("8", "8")).toBe(false);
  });

  it("fails open on unparseable or missing inputs", () => {
    expect(isBuildBelowMinimum(null, 23)).toBe(false);
    expect(isBuildBelowMinimum(undefined, 23)).toBe(false);
    expect(isBuildBelowMinimum("", 23)).toBe(false);
    expect(isBuildBelowMinimum("abc", 23)).toBe(false);
    expect(isBuildBelowMinimum("22", null)).toBe(false);
    expect(isBuildBelowMinimum("22", "not-a-number")).toBe(false);
    expect(isBuildBelowMinimum("22", {})).toBe(false);
  });

  it("parses build strings with numeric prefixes the way iOS reports them", () => {
    // CFBundleVersion is a plain integer under EAS remote versioning, but a
    // "23.0"-style value must still compare sanely.
    expect(isBuildBelowMinimum("23.0", 24)).toBe(true);
    expect(isBuildBelowMinimum("23.0", 23)).toBe(false);
  });
});
