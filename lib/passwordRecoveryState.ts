// Where the app is with an emailed auth link, for the auth gate
// (app/_layout.tsx → lib/authRouting.ts):
// - "exchanging": a callback code is being swapped for a session. The gate
//   holds still, because the exchange signs the person in before it can say
//   whether the link was a password reset.
// - "recovering": the link was a password reset. The gate keeps the person on
//   /set-password until they set one or choose not to.
// In memory only: relaunching mid-reset leaves them signed in, with Change
// password in Settings. No imports, so the gate's tests and the sign-out
// list can load it.

export type RecoveryState = "idle" | "exchanging" | "recovering";

let exchanging = 0;
let recovering = false;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getRecoveryState(): RecoveryState {
  if (recovering) return "recovering";
  return exchanging > 0 ? "exchanging" : "idle";
}

export function subscribeRecoveryState(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function beginAuthExchange(): void {
  exchanging += 1;
  emit();
}

/** One change, so the gate never sees "idle" between the exchange and the reset. */
export function endAuthExchange(isRecovery: boolean): void {
  exchanging = Math.max(0, exchanging - 1);
  if (isRecovery) recovering = true;
  emit();
}

/** A PASSWORD_RECOVERY auth event (a reset verified any other way). */
export function markPasswordRecovery(): void {
  if (recovering) return;
  recovering = true;
  emit();
}

/** The new password is set, or the person chose not to set one. */
export function endPasswordRecovery(): void {
  if (!recovering) return;
  recovering = false;
  emit();
}

/**
 * Sign-out or a lost session (lib/signOutCleanup.ts). An exchange in flight
 * is left to end itself: a signed-out cold start reports its lost session
 * just as a reset link starts exchanging, and that must not drop the hold.
 */
export function clearPasswordRecovery(): void {
  if (!recovering) return;
  recovering = false;
  emit();
}
