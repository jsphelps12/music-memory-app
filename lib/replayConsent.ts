/**
 * Screen recordings (1.5): off unless the person turns them on in
 * Settings → Privacy → "Share screen recordings" (App Review 2.5.14 asks for
 * consent before recording what someone does). Kept per account on this
 * device (`replay_opt_in_v1_<userId>`, cleared on sign-out by prefix in
 * lib/signOutKeys.ts). components/ReplayController.tsx starts and stops the
 * recorder from it. No native code here, so tests can import it.
 */

import AsyncStorage from "@react-native-async-storage/async-storage";

export const REPLAY_KEY_PREFIX = "replay_opt_in_";

export function replayKey(userId: string): string {
  return `${REPLAY_KEY_PREFIX}v1_${userId}`;
}

type State = { userId: string | null; optedIn: boolean; loaded: boolean };

let state: State = { userId: null, optedIn: false, loaded: false };
const listeners = new Set<() => void>();

function set(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

export function subscribeReplayConsent(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function replayConsentSnapshot(): State {
  return state;
}

/** Reads the stored answer for this account. Anything unreadable counts as no. */
// The account whose answer is wanted now. A read that finishes after someone
// else signed in, or after a save, must not overwrite the newer state.
let wanted: string | null = null;
let version = 0;

export async function loadReplayConsent(userId: string): Promise<boolean> {
  if (state.userId === userId && state.loaded) return state.optedIn;
  wanted = userId;
  const started = version;
  if (state.userId !== userId) set({ userId, optedIn: false, loaded: false });
  let optedIn = false;
  try {
    optedIn = (await AsyncStorage.getItem(replayKey(userId))) === "1";
  } catch {}
  if (wanted === userId && version === started) set({ userId, optedIn, loaded: true });
  return optedIn;
}

export async function saveReplayConsent(userId: string, optedIn: boolean): Promise<void> {
  const key = replayKey(userId);
  if (optedIn) await AsyncStorage.setItem(key, "1");
  else await AsyncStorage.removeItem(key);
  version++;
  wanted = userId;
  set({ userId, optedIn, loaded: true });
}

/** Sign-out: nobody's answer is held in memory. */
export function clearReplayConsent(): void {
  version++;
  wanted = null;
  set({ userId: null, optedIn: false, loaded: false });
}

/** Record only for the signed-in person who said yes, and never behind the app lock's cover. */
export function shouldRecord(input: {
  userId: string | null | undefined;
  consent: State;
  coverUp: boolean;
}): boolean {
  const { userId, consent, coverUp } = input;
  if (!userId || coverUp) return false;
  return consent.loaded && consent.userId === userId && consent.optedIn;
}
