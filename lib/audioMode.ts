// The app's audio session modes, set from one place. Every screen that
// changes the session (the player at launch, a preview in onboarding, voice
// recording, Identify) goes back to APP_PLAYBACK_MODE through here, so the
// modes can't drift apart. Volume ducks under a clip or the voice are not
// modes: they go through createMixRestore (lib/audioMix.ts). Tested in
// lib/__tests__/audioMode.test.ts.

import { setAudioModeAsync, setIsAudioActiveAsync, type AudioMode } from "expo-audio";

/** The app's own playback: through the silent switch, mixing with others, not recording. */
export const APP_PLAYBACK_MODE: Partial<AudioMode> = { playsInSilentMode: true };

/**
 * Recording pauses other apps' music (Josh, 2026-11-26): "doNotMix" takes
 * the audio session for itself, so Music or Spotify playing when you tap
 * Record stops instead of being recorded under your voice.
 */
export const RECORDING_MODE: Partial<AudioMode> = {
  allowsRecording: true,
  playsInSilentMode: true,
  interruptionMode: "doNotMix",
};

/**
 * Sets the app's playback mode. Never rejects: if the session can't be
 * configured, previews still play, just not through the silent switch.
 */
export async function applyAppPlaybackMode(): Promise<void> {
  try {
    await setAudioModeAsync(APP_PLAYBACK_MODE);
  } catch {}
}

/** Switches to recording. Rejects when the session refuses (the caller restores). */
export async function applyRecordingMode(): Promise<void> {
  await setAudioModeAsync(RECORDING_MODE);
}

/**
 * Back to the app's playback mode after recording. The session is let go
 * first while it's still "doNotMix", which tells iOS to let the music that
 * recording paused carry on (notify others on deactivation); then the
 * playback mode goes back (while recording is allowed iOS plays through the
 * earpiece) and audio is switched on again, so the next play isn't ignored.
 * Each step is best effort and the last always runs. Never rejects.
 */
export async function restoreAppAudioMode(): Promise<void> {
  try {
    await setIsAudioActiveAsync(false);
  } catch {}
  await applyAppPlaybackMode();
  try {
    await setIsAudioActiveAsync(true);
  } catch {}
}
