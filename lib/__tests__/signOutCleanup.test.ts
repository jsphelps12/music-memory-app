/**
 * The app's sign-out cleanup list (lib/signOutCleanup.ts): what a sign-out
 * clears, what a lost session keeps, and that a lib module exporting a
 * clear…() can't be left out of the list.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { readFileSync, readdirSync } from "fs";
import path from "path";

const m = vi.hoisted(() => {
  const fn = () => vi.fn(async (..._args: unknown[]) => {});
  return {
    clearCaptureDraft: fn(),
    clearOutbox: fn(),
    clearTimelineCache: fn(),
    clearProfileCache: fn(),
    clearLegacyAlbumCaches: fn(),
    clearBrowseCache: fn(),
    clearCheckInData: fn(),
    cancelCheckIns: fn(),
    clearLastWeekReady: fn(),
    clearCaptureKey: fn(),
    discardCaptureKey: fn(),
    clearSignOutKeys: fn(),
    clearPhotoAnalysisStore: fn(),
    clearNudgeQuestions: fn(),
    clearLibraryCache: fn(),
    clearArtColorCache: fn(),
    clearVoiceUrlCache: fn(),
    clearListeningService: fn(),
    clearReplayConsent: fn(),
    clearMemoryWidget: fn(),
    clearYourDayFiles: fn(),
    disconnectSpotify: fn(),
  };
});

vi.mock("@/lib/captureDraft", () => ({ clearCaptureDraft: m.clearCaptureDraft }));
vi.mock("@/lib/outbox", () => ({ clearOutbox: m.clearOutbox }));
vi.mock("@/lib/timelinePrefetch", () => ({ clearTimelineCache: m.clearTimelineCache }));
vi.mock("@/lib/profileCache", () => ({ clearProfileCache: m.clearProfileCache }));
vi.mock("@/lib/albums", () => ({ clearLegacyAlbumCaches: m.clearLegacyAlbumCaches }));
vi.mock("@/lib/browse", () => ({ clearBrowseCache: m.clearBrowseCache }));
vi.mock("@/lib/dailyCheckIn", () => ({ clearCheckInData: m.clearCheckInData, cancelCheckIns: m.cancelCheckIns }));
vi.mock("@/lib/lastWeekReady", () => ({ clearLastWeekReady: m.clearLastWeekReady }));
vi.mock("@/lib/captureKey", () => ({ clearCaptureKey: m.clearCaptureKey, discardCaptureKey: m.discardCaptureKey }));
vi.mock("@/lib/signOutKeys", () => ({ clearSignOutKeys: m.clearSignOutKeys }));
vi.mock("@/lib/photoAnalysisStore", () => ({ clearPhotoAnalysisStore: m.clearPhotoAnalysisStore }));
vi.mock("@/lib/nudgeQuestionStore", () => ({ clearNudgeQuestions: m.clearNudgeQuestions }));
vi.mock("@/lib/libraryCache", () => ({ clearLibraryCache: m.clearLibraryCache }));
vi.mock("@/lib/artColor", () => ({ clearArtColorCache: m.clearArtColorCache }));
vi.mock("@/lib/voiceStorage", () => ({ clearVoiceUrlCache: m.clearVoiceUrlCache }));
vi.mock("@/lib/listeningServiceStore", () => ({ clearListeningService: m.clearListeningService }));
vi.mock("@/lib/replayConsent", () => ({ clearReplayConsent: m.clearReplayConsent }));
vi.mock("@/lib/widgetData", () => ({ clearMemoryWidget: m.clearMemoryWidget }));
vi.mock("@/modules/journaling-suggestions", () => ({ clearYourDayFiles: m.clearYourDayFiles }));
vi.mock("@/lib/providers", () => ({ disconnectSpotify: m.disconnectSpotify }));

const { runSignOutCleanup } = await import("../signOutCleanup");

/** Cleared on every path, whoever was signed in. */
const DEVICE_WIDE = [
  "clearLastWeekReady",
  "clearPhotoAnalysisStore",
  "clearNudgeQuestions",
  "clearLibraryCache",
  "clearArtColorCache",
  "clearVoiceUrlCache",
  "clearListeningService",
  "clearReplayConsent",
  "clearMemoryWidget",
  "clearYourDayFiles",
] as const;

const PER_USER_CACHES = ["clearTimelineCache", "clearProfileCache", "clearLegacyAlbumCaches", "clearBrowseCache"] as const;

beforeEach(() => {
  for (const f of Object.values(m)) f.mockClear();
});

describe("runSignOutCleanup", () => {
  it("sign-out clears everything for the user", async () => {
    expect(await runSignOutCleanup({ reason: "sign_out", userId: "u1" })).toEqual([]);
    for (const name of [...PER_USER_CACHES, "clearCaptureDraft", "clearOutbox", "clearCheckInData"] as const) {
      expect(m[name]).toHaveBeenCalledWith("u1");
    }
    for (const name of DEVICE_WIDE) expect(m[name]).toHaveBeenCalled();
    expect(m.clearCaptureKey).toHaveBeenCalled();
    expect(m.discardCaptureKey).not.toHaveBeenCalled();
    expect(m.clearSignOutKeys).toHaveBeenCalledWith({ sessionLost: false });
    expect(m.disconnectSpotify).toHaveBeenCalled();
    expect(m.cancelCheckIns).not.toHaveBeenCalled();
  });

  it("a lost session keeps the drafts, the outbox and the check-in settings", async () => {
    await runSignOutCleanup({ reason: "session_lost", userId: "u1" });
    expect(m.clearCaptureDraft).not.toHaveBeenCalled();
    expect(m.clearOutbox).not.toHaveBeenCalled();
    expect(m.clearCheckInData).not.toHaveBeenCalled();
    // ...but no reminder fires for a phone nobody is signed in to.
    expect(m.cancelCheckIns).toHaveBeenCalled();
    for (const name of PER_USER_CACHES) expect(m[name]).toHaveBeenCalledWith("u1");
    for (const name of DEVICE_WIDE) expect(m[name]).toHaveBeenCalled();
    expect(m.discardCaptureKey).toHaveBeenCalled();
    expect(m.clearCaptureKey).not.toHaveBeenCalled();
    expect(m.clearSignOutKeys).toHaveBeenCalledWith({ sessionLost: true });
    expect(m.disconnectSpotify).toHaveBeenCalled();
  });

  it("a launch with no session clears what isn't keyed by a user, and leaves Spotify unloaded", async () => {
    await runSignOutCleanup({ reason: "session_lost" });
    for (const name of PER_USER_CACHES) expect(m[name]).not.toHaveBeenCalled();
    for (const name of DEVICE_WIDE) expect(m[name]).toHaveBeenCalled();
    expect(m.discardCaptureKey).toHaveBeenCalled();
    expect(m.disconnectSpotify).not.toHaveBeenCalled();
  });

  it("one store failing doesn't stop the rest, and is reported", async () => {
    m.clearMemoryWidget.mockRejectedValueOnce(new Error("app group"));
    expect(await runSignOutCleanup({ reason: "sign_out", userId: "u1" })).toEqual(["memory widget"]);
    expect(m.clearYourDayFiles).toHaveBeenCalled();
    expect(m.clearOutbox).toHaveBeenCalled();
  });
});

describe("the list", () => {
  /**
   * Every `export function clear…` in lib/ (and the module entry points)
   * clears something one person left on the phone, so it must be in
   * lib/signOutCleanup.ts, or listed here with why it isn't.
   */
  const NOT_REGISTERED: Record<string, string> = {
    clearWidgetWritten: "called by clearMemoryWidget",
    clearWidgetData: "native write behind clearMemoryWidget",
  };

  const root = path.resolve(__dirname, "../..");
  const sources = [
    ...readdirSync(path.join(root, "lib"), { recursive: true, withFileTypes: true })
      .filter((d) => d.isFile() && /\.tsx?$/.test(d.name) && !d.parentPath.includes("__tests__"))
      .map((d) => path.join(d.parentPath, d.name)),
    ...readdirSync(path.join(root, "modules"), { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => path.join(root, "modules", d.name, "index.ts")),
  ];
  const registered = readFileSync(path.join(root, "lib/signOutCleanup.ts"), "utf8");

  it("registers every exported clear function", () => {
    const missing: string[] = [];
    for (const file of sources) {
      let src: string;
      try {
        src = readFileSync(file, "utf8");
      } catch {
        continue;
      }
      for (const [, name] of src.matchAll(/export (?:async )?function (clear\w+)/g)) {
        if (name in NOT_REGISTERED) continue;
        if (!new RegExp(`\\b${name}\\b`).test(registered)) missing.push(`${path.relative(root, file)}: ${name}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
