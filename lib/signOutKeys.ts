// Device-local records that belong to whoever is signed in: From before,
// Last week, photo analyses, nudge questions, the capture hint, parked deep
// links. Signing out
// (or deleting the account) removes them, so the next account on this phone
// starts clean. Other per-user caches (timeline, profile, browse, capture
// draft, daily check-in) are cleared by their own modules' clear* helpers in
// contexts/AuthContext.tsx; in-memory copies by clearInMemoryStores there.
// clearCaptureDraft also deletes the drafts' kept photo copies
// (Documents/capture-drafts/<userId>/, lib/captureDraftFiles.ts), and
// clearOutbox (lib/outbox.ts) the moments waiting to save and their kept
// files (Documents/capture-outbox/<userId>/); sign-out asks first when there
// are any. The outbox's key is also listed by prefix below, so it can't
// outlive the account even if that call is missed.
// The capture key for Siri's background save lives in the keychain, not
// AsyncStorage: lib/captureKey.ts clearCaptureKey, called from the same
// teardown (and revokeCaptureKey before sign-out).
//
// The names are repeated here rather than imported (importing those modules
// would pull native code into this one); lib/__tests__/signOutKeys.test.ts
// reads the owning files and fails when a fixed key there is missing. Earlier versions of a key stay
// listed so a bump never strands a copy.

import AsyncStorage from "@react-native-async-storage/async-storage";

export const SIGN_OUT_KEYS: readonly string[] = [
  // From before (lib/pastPairings.ts): the device-wide keys from before they
  // were per account, and older versions.
  "frombefore_picks_v4",
  "frombefore_shown_v1",
  "frombefore_dismissed_v1",
  "frombefore_picks_v3",
  "frombefore_picks_v2",
  // Last week (lib/lastWeekData.ts, lib/lastWeekSnapshots.ts).
  "lastweek_streamed_v1",
  "lastweek_dismissed_v1",
  "lastweek_seen_v1",
  "lastweek_ask_dismissed_v1",
  "lastweek_suggest_day_photos_v1",
  "lastweek_observed_at_v1",
  "lastweek_playcounts_v1",
  // lib/photoAnalysisStore.ts
  "photo_analysis_v1",
  // lib/nudgeQuestionStore.ts
  "nudge_questions_v1",
  // The retired "Hold + for more" hint (lib/captureHint.ts, removed 2026-12).
  "capture_hold_hint_v1",
  // hooks/useDeepLinkHandler.ts: links parked until someone signs in. Left
  // behind, the next account to sign in here would open the last one's
  // invite. (has_launched there is device-wide and stays.)
  "pending_invite_code",
  "pending_friend_token",
  "pending_share_token",
  "pending_gift_token",
];

/**
 * Keys named per account or per week: every From before key (now
 * `frombefore_*_<userId>`), every weekly play-count snapshot, the outbox of
 * moments waiting to save (`capture_outbox_v1_<userId>`), and the Memory
 * widget's words setting and shown days (`widget_*_<userId>`,
 * lib/widgetSettings.ts; its file in the App Group is cleared by
 * clearMemoryWidget), what they listen on (`listening_service_v1_<userId>`,
 * lib/listeningServiceStore.ts) and whether they share screen recordings
 * (`replay_opt_in_v1_<userId>`, lib/replayConsent.ts), and the single
 * capture draft the first 1.4 builds kept (`captureDraft:<userId>`, no
 * longer read by lib/captureDraft.ts).
 */
export const SIGN_OUT_PREFIXES: readonly string[] = [
  "frombefore_",
  "lastweek_playcounts_v2:",
  "capture_outbox_",
  "widget_",
  "listening_service_",
  "replay_opt_in_",
  "captureDraft:",
];

export function isSignOutKey(key: string): boolean {
  return SIGN_OUT_KEYS.includes(key) || SIGN_OUT_PREFIXES.some((p) => key.startsWith(p));
}

/** Removes every listed and prefixed key. Never throws. */
export async function clearSignOutKeys(): Promise<void> {
  let all: readonly string[] = [];
  try {
    all = await AsyncStorage.getAllKeys();
  } catch {}
  const keys = new Set([...SIGN_OUT_KEYS, ...all.filter(isSignOutKey)]);
  try {
    await AsyncStorage.multiRemove([...keys]);
  } catch {}
}
