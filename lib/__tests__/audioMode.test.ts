import { describe, it, expect, vi, beforeEach } from "vitest";

const calls: string[] = [];
const audio = vi.hoisted(() => ({
  setAudioModeAsync: vi.fn(),
  setIsAudioActiveAsync: vi.fn(),
}));
vi.mock("expo-audio", () => audio);

const { APP_PLAYBACK_MODE, RECORDING_MODE, applyAppPlaybackMode, applyRecordingMode, restoreAppAudioMode } = await import(
  "../audioMode"
);

beforeEach(() => {
  calls.length = 0;
  audio.setAudioModeAsync.mockReset().mockImplementation(async (mode: object) => {
    calls.push(mode === APP_PLAYBACK_MODE ? "playback" : mode === RECORDING_MODE ? "recording" : "other");
  });
  audio.setIsAudioActiveAsync.mockReset().mockImplementation(async (on: boolean) => {
    calls.push(on ? "active" : "inactive");
  });
});

describe("audio modes", () => {
  it("playback plays through the silent switch and doesn't record", () => {
    expect(APP_PLAYBACK_MODE).toEqual({ playsInSilentMode: true });
    expect(RECORDING_MODE).toMatchObject({ allowsRecording: true, playsInSilentMode: true, interruptionMode: "doNotMix" });
  });

  it("applyAppPlaybackMode never rejects", async () => {
    audio.setAudioModeAsync.mockRejectedValueOnce(new Error("session"));
    await expect(applyAppPlaybackMode()).resolves.toBeUndefined();
  });

  it("applyRecordingMode reports a refusal to the caller", async () => {
    audio.setAudioModeAsync.mockRejectedValueOnce(new Error("busy"));
    await expect(applyRecordingMode()).rejects.toThrow("busy");
  });

  it("restoreAppAudioMode lets go, sets playback, then turns audio back on", async () => {
    await restoreAppAudioMode();
    expect(calls).toEqual(["inactive", "playback", "active"]);
  });

  it("every restore step runs even when an earlier one fails", async () => {
    audio.setIsAudioActiveAsync.mockRejectedValueOnce(new Error("deactivate"));
    audio.setAudioModeAsync.mockRejectedValueOnce(new Error("mode"));
    await expect(restoreAppAudioMode()).resolves.toBeUndefined();
    expect(audio.setIsAudioActiveAsync).toHaveBeenLastCalledWith(true);
  });
});
