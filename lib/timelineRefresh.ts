// Module-level stale flag — any screen that mutates moments (create, edit, delete)
// calls markTimelineStale() before navigating back (lib/momentsChanged.ts does it
// together with the query caches). The timeline checks this on focus and forces a
// silent refresh only when needed, skipping the refetch otherwise.
// Optionally accepts the saved Moment (created or edited) so the timeline can
// place it, replacing any row with its id, before the network fetch completes:
// the refresh only covers the first page, and rows past it are kept as loaded.

import { Moment } from "@/types";

let _stale = false;
// Every moment saved or deleted since the Journal last caught up, not just the
// last: two edits made before it regains focus (flipping between moments on
// the moment screen) must both reach rows it has already loaded.
let _pendingMoments: Moment[] = [];
let _deletedMomentIds: string[] = [];
// A brief notice for whichever list screen capture closes back to ("Saved on
// your phone…" after an offline save, lib/outboxUi.ts). Consumed once.
let _notice: string | null = null;
// When moments last changed on this device. Unlike the flag, consuming doesn't
// reset it: a timeline prefetch started before this time predates the change
// and must not be painted (see isPrefetchFresh in timelinePrefetch.ts).
let _lastMarkedAt = 0;
// A moment saved in capture that the Journal should land (lib/momentArrival.ts),
// with when it was handed over. Claimed once, by the Journal or by capture's
// fallback, whichever comes first: that one fires the save's haptic.
let _arrival: { id: string; at: number } | null = null;

export function markTimelineStale(moment?: Moment): void {
  _stale = true;
  _lastMarkedAt = Date.now();
  if (moment) _pendingMoments = [..._pendingMoments.filter((m) => m.id !== moment.id), moment];
}

export function markTimelineDeleted(momentId: string): void {
  _stale = true;
  _lastMarkedAt = Date.now();
  _pendingMoments = _pendingMoments.filter((m) => m.id !== momentId);
  if (!_deletedMomentIds.includes(momentId)) _deletedMomentIds = [..._deletedMomentIds, momentId];
}

/** Epoch ms of the last markTimelineStale / markTimelineDeleted, 0 if none. */
export function lastTimelineMarkAt(): number {
  return _lastMarkedAt;
}

/**
 * Drop any pending state. Called on sign-out: the pending Moment is not scoped
 * to a user, so leaving it set would prepend the signed-out user's moment to the
 * next user's timeline on this device.
 */
export function resetTimelineRefresh(): void {
  _stale = false;
  _pendingMoments = [];
  _deletedMomentIds = [];
  _lastMarkedAt = 0;
  _notice = null;
  _arrival = null;
}

/** Capture closing to the Journal: the Journal should land this moment. */
export function expectArrival(momentId: string, now: number = Date.now()): void {
  _arrival = { id: momentId, at: now };
}

/**
 * The Journal on focus: the moment to land, once, or null. One handed over
 * longer than `withinMs` ago has already had its haptic from capture's
 * fallback, so it's dropped.
 */
export function claimArrival(withinMs: number, now: number = Date.now()): string | null {
  const a = _arrival;
  _arrival = null;
  if (!a || now - a.at > withinMs) return null;
  return a.id;
}

/**
 * Capture's fallback: true (and the arrival is dropped) if nothing claimed
 * this moment's arrival, so the caller fires the haptic itself.
 */
export function takeUnclaimedArrival(momentId: string): boolean {
  if (_arrival?.id !== momentId) return false;
  _arrival = null;
  return true;
}

/** Leaves a notice for the next Journal or album screen to gain focus. */
export function setListNotice(text: string): void {
  _notice = text;
}

/** The notice left by setListNotice, once; null when there's none. */
export function consumeListNotice(): string | null {
  const n = _notice;
  _notice = null;
  return n;
}

export interface TimelineChanges {
  stale: boolean;
  /** Moments saved (created or edited) since the last consume, oldest first, one per id. */
  pendingMoments: Moment[];
  deletedMomentIds: string[];
}

export function consumeTimelineStale(): TimelineChanges {
  const changes: TimelineChanges = {
    stale: _stale,
    pendingMoments: _pendingMoments,
    deletedMomentIds: _deletedMomentIds,
  };
  _stale = false;
  _pendingMoments = [];
  _deletedMomentIds = [];
  return changes;
}

export type FocusFetch =
  /** First load, served from the prefetch (disk cache / auth-time network fetch). */
  | "initial"
  /** First load, but something changed since the prefetch fired: go to the network. */
  | "initial_fresh"
  /** Silent background refresh of page 0. */
  | "refresh"
  | "none";

/**
 * What the timeline should fetch when it gains focus. Pure, so it's testable.
 *
 * The "initial_fresh" case is the onboarding bug (2026-11-13): the prefetch
 * fires when auth resolves, which for a new user is *before* onboarding saves
 * their first moments. The Journal tab first mounts after onboarding, so its
 * first focus saw the stale flag but still took the prefetch, an empty list,
 * and the flag was gone. A stale flag set before the first load means the
 * prefetch can't be trusted.
 */
export function planFocusFetch(opts: {
  hasFetched: boolean;
  stale: boolean;
  elapsedMs: number;
  cooldownMs: number;
}): FocusFetch {
  if (!opts.hasFetched) return opts.stale ? "initial_fresh" : "initial";
  if (opts.stale || opts.elapsedMs >= opts.cooldownMs) return "refresh";
  return "none";
}
