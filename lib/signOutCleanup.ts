// Everything on this phone that belongs to the signed-in person, cleared when
// they stop being signed in (contexts/AuthContext.tsx runs it). One list: a
// new per-user store registers its clear function here, and a new stored key
// also goes in lib/signOutKeys.ts. lib/__tests__/signOutCleanup.test.ts fails
// when a lib module exports a clear…() that isn't registered.
//
// `sign_out` (this app's sign-out and account deletion) runs every entry.
// `session_lost` (a token that expired or was revoked, a sign-out elsewhere,
// a launch with no session) keeps the unsaved drafts and the outbox, which
// are keyed by user id and never shown to another account: an expired token
// mustn't cost anyone their writing. Entries keyed by user id do nothing
// when the user isn't known (a launch that finds no session).

import { createCleanupRegistry, type CleanupContext } from "@/lib/cleanupRegistry";
import { clearCaptureDraft } from "@/lib/captureDraft";
import { clearOutbox } from "@/lib/outbox";
import { clearTimelineCache } from "@/lib/timelinePrefetch";
import { clearProfileCache } from "@/lib/profileCache";
import { clearLegacyAlbumCaches } from "@/lib/albums";
import { clearBrowseCache } from "@/lib/browse";
import { cancelCheckIns, clearCheckInData } from "@/lib/dailyCheckIn";
import { clearLastWeekReady } from "@/lib/lastWeekReady";
import { clearCaptureKey, discardCaptureKey } from "@/lib/captureKey";
import { clearSignOutKeys } from "@/lib/signOutKeys";
import { clearPhotoAnalysisStore } from "@/lib/photoAnalysisStore";
import { clearNudgeQuestions } from "@/lib/nudgeQuestionStore";
import { clearLibraryCache } from "@/lib/libraryCache";
import { clearArtColorCache } from "@/lib/artColor";
import { clearVoiceUrlCache } from "@/lib/voiceStorage";
import { clearListeningService } from "@/lib/listeningServiceStore";
import { clearReplayConsent } from "@/lib/replayConsent";
import { clearPasswordRecovery } from "@/lib/passwordRecoveryState";
import { clearMemoryWidget } from "@/lib/widgetData";
import { clearYourDayFiles } from "@/modules/journaling-suggestions";
import { disconnectSpotify } from "@/lib/providers";

const registry = createCleanupRegistry();

/** Runs `clear` with the user's id, or does nothing when it isn't known. */
const perUser =
  (clear: (userId: string) => unknown) =>
  ({ userId }: CleanupContext) =>
    userId ? clear(userId) : undefined;

// Kept when the session is lost: the person's own unfinished work.
registry.register({ name: "capture drafts", keepOnSessionLoss: true, clear: perUser(clearCaptureDraft) });
// Moments that never saved, and their kept photos. Settings asks before
// signing out when there are any (lib/outboxUi.ts).
registry.register({ name: "outbox", keepOnSessionLoss: true, clear: perUser(clearOutbox) });

// Caches of the person's moments and profile.
registry.register({ name: "timeline cache", clear: perUser(clearTimelineCache) });
registry.register({ name: "profile cache", clear: perUser(clearProfileCache) });
registry.register({ name: "album caches", clear: perUser(clearLegacyAlbumCaches) });
registry.register({ name: "browse cache", clear: perUser(clearBrowseCache) });

// Scheduled local notifications. A lost session keeps the check-in settings
// (signing back in plans them again); a sign-out clears them.
registry.register({
  name: "daily check-in",
  clear: ({ reason, userId }) => (reason === "sign_out" && userId ? clearCheckInData(userId) : cancelCheckIns()),
});
registry.register({ name: "last week reminder", clear: () => clearLastWeekReady() });

// The key Siri's background save uses (keychain). Sign-out already revoked it
// on the server (AuthContext); otherwise it revokes itself as it goes.
registry.register({
  name: "capture key",
  clear: ({ reason }) => (reason === "sign_out" ? clearCaptureKey() : discardCaptureKey()),
});

// From before, Last week, photo analyses, nudge questions, parked links, the
// widget's settings: stored without a user id or under prefixes
// (lib/signOutKeys.ts). Their in-memory copies follow, or the next write
// would put them back.
registry.register({
  name: "stored records",
  clear: ({ reason }) => clearSignOutKeys({ sessionLost: reason === "session_lost" }),
});
registry.register({ name: "photo analyses", clear: () => clearPhotoAnalysisStore() });
registry.register({ name: "nudge questions", clear: () => clearNudgeQuestions() });
registry.register({ name: "library", clear: () => clearLibraryCache() });
// How colorful this person's covers measured (the cover light).
registry.register({ name: "art colors", clear: () => clearArtColorCache() });
registry.register({ name: "voice URLs", clear: () => clearVoiceUrlCache() });
// What they listen on and whether they share screen recordings, held in
// memory for the signed-in account (the stored copies go by prefix).
registry.register({ name: "listening service", clear: () => clearListeningService() });
registry.register({ name: "replay consent", clear: () => clearReplayConsent() });
// A password reset in progress belongs to the session that ended.
registry.register({ name: "password reset", clear: () => clearPasswordRecovery() });

// The Memory widget's file and artwork in the App Group, so the Home Screen
// stops showing this person's moments, and Your day's photo copies.
registry.register({ name: "memory widget", clear: () => clearMemoryWidget() });
registry.register({ name: "your day files", clear: () => clearYourDayFiles() });

// Spotify's session is stored device-wide, not per user: the next person to
// sign in here must connect their own account. Not on a launch that finds no
// session, which would load the Spotify module on every signed-out launch.
registry.register({
  name: "spotify session",
  clear: ({ reason, userId }) => (reason === "sign_out" || userId ? disconnectSpotify() : undefined),
});

/**
 * Clears everything registered above that applies (see the top of this
 * file). Idempotent; never rejects. Resolves to the entries that failed.
 */
export function runSignOutCleanup(ctx: CleanupContext): Promise<string[]> {
  return registry.run(ctx);
}

export const signOutCleanupNames = (): string[] => registry.names();
