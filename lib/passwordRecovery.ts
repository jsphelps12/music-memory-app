// Forgot password and emailed auth links: the I/O. The decisions are pure in
// lib/passwordReset.ts; the gate's state is lib/passwordRecoveryState.ts.

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Sentry from "@sentry/react-native";
import { supabase } from "@/lib/supabase";
import {
  isRecoveryRedirect,
  isResetPending,
  parseResetRequest,
  resetRedirectUrl,
  resetRequestOutcome,
  type ResetRequestRecord,
} from "@/lib/passwordReset";
import { beginAuthExchange, endAuthExchange } from "@/lib/passwordRecoveryState";

/**
 * The address a reset was last asked for on this phone, and when: it words a
 * failed link as a reset link and fills in "Send a new link". Starts with
 * pending_ so a lost session keeps it and a sign-out clears it
 * (lib/signOutKeys.ts).
 */
const PENDING_PASSWORD_RESET_KEY = "pending_password_reset";

export async function readPendingReset(now = Date.now()): Promise<ResetRequestRecord | null> {
  try {
    const record = parseResetRequest(await AsyncStorage.getItem(PENDING_PASSWORD_RESET_KEY));
    return isResetPending(record, now) ? record : null;
  } catch {
    return null;
  }
}

export async function forgetResetRequest(): Promise<void> {
  await AsyncStorage.removeItem(PENDING_PASSWORD_RESET_KEY).catch(() => {});
}

/**
 * Ask Supabase to email a reset link. Resolves to what the screen shows:
 * "sent" (the same whether or not the address has an account) or an error
 * that says nothing about the address (lib/passwordReset.ts).
 */
export async function sendPasswordReset(email: string) {
  let err: unknown;
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(email, {
      redirectTo: resetRedirectUrl(process.env.EXPO_PUBLIC_APP_ENV),
    });
    err = error;
  } catch (e) {
    err = e;
  }
  const outcome = resetRequestOutcome(err);
  if (outcome.kind === "sent") {
    if (err) Sentry.captureException(err, { tags: { flow: "password_reset_request" } });
    const record: ResetRequestRecord = { email, at: Date.now() };
    await AsyncStorage.setItem(PENDING_PASSWORD_RESET_KEY, JSON.stringify(record)).catch(() => {});
  }
  return outcome;
}

export type AuthCallbackOutcome =
  | { kind: "signed_in" }
  | { kind: "recovery" }
  | { kind: "failed"; error: unknown };

// One exchange per code: the /confirm route and the deep-link handler can
// both see the same link, and a code works once (CLAUDE.md).
const inFlight = new Map<string, Promise<AuthCallbackOutcome>>();

/**
 * Swap an emailed link's code for a session. While it runs the auth gate
 * holds still, and when the code came from a reset the gate sends the person
 * to /set-password (lib/passwordRecoveryState.ts).
 */
export function completeAuthCallback(code: string): Promise<AuthCallbackOutcome> {
  const existing = inFlight.get(code);
  if (existing) return existing;
  const run = (async (): Promise<AuthCallbackOutcome> => {
    beginAuthExchange();
    let recovery = false;
    try {
      const { data, error } = await supabase.auth.exchangeCodeForSession(code);
      if (error) return { kind: "failed", error };
      // supabase-js returns redirectType at runtime; its types leave it out.
      recovery = isRecoveryRedirect((data as { redirectType?: string | null }).redirectType);
      return recovery ? { kind: "recovery" } : { kind: "signed_in" };
    } catch (error) {
      // A non-auth error is thrown, not returned.
      return { kind: "failed", error };
    } finally {
      endAuthExchange(recovery);
    }
  })();
  inFlight.set(code, run);
  return run;
}

/**
 * Check the current password before changing it from Settings, so an
 * unlocked phone isn't enough to take the account. Signing in again also
 * gives a fresh session, which Supabase's "secure password change" wants.
 */
export async function verifyCurrentPassword(email: string | undefined, password: string): Promise<void> {
  if (!email) throw new Error("Auth session missing");
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
}

export async function setNewPassword(password: string): Promise<void> {
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  await forgetResetRequest();
}
