// Forgot password: the pure decisions behind the flow (tested in
// lib/__tests__/passwordReset.test.ts). The I/O lives in
// lib/passwordRecovery.ts, the screens in app/(auth)/forgot-password.tsx and
// app/set-password.tsx.
//
// How a reset comes back: resetPasswordForEmail stores a PKCE verifier marked
// PASSWORD_RECOVERY on this phone, the email's link verifies on Supabase and
// redirects to our callback with ?code=, and exchanging that code here
// returns redirectType "PASSWORD_RECOVERY" (supabase-js emits SIGNED_IN, not
// PASSWORD_RECOVERY, for a PKCE exchange). The redirect carries nothing else
// that says "recovery", so the exchange is what decides, never the URL.

import { friendlyError } from "@/lib/errors";

/**
 * Where the reset email's link lands. It must be a callback the app already
 * treats as one (CLAUDE.md: only bare-scheme and /confirm links) and that
 * Supabase's redirect allow-list already accepts:
 * - the store app: https://soundtracks.app/confirm, the universal link sign-up
 *   confirmation already uses (the /confirm route exchanges the code);
 * - the β and local builds have no universal links (app.config.ts), so the
 *   bare scheme: soundtracks-beta:// (useDeepLinkHandler exchanges it).
 * Exactly these strings, no query: the allow-list matches the whole URL, and
 * a URL it doesn't list falls back to the Site URL.
 */
export const PRODUCTION_RESET_REDIRECT = "https://soundtracks.app/confirm";
export const PREVIEW_RESET_REDIRECT = "soundtracks-beta://";

export function resetRedirectUrl(appEnv: string | undefined): string {
  // Same switch as app.config.ts: only "preview" builds the β identity.
  return appEnv === "preview" ? PREVIEW_RESET_REDIRECT : PRODUCTION_RESET_REDIRECT;
}

/** supabase-js's redirectType for a code from resetPasswordForEmail. */
export function isRecoveryRedirect(redirectType: string | null | undefined): boolean {
  return redirectType === "PASSWORD_RECOVERY";
}

/**
 * The error a callback link carries instead of a code: Supabase redirects
 * with ?error=…&error_code=otp_expired (and the same in the fragment) when
 * the emailed link has expired or was already used.
 */
export function callbackLinkError(params: {
  error?: string | string[];
  error_code?: string | string[];
}): string | null {
  const pick = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || null;
  return pick(params.error_code) ?? pick(params.error);
}

/** The same, read from a whole callback URL (query first, then fragment). */
export function callbackLinkErrorInUrl(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const fromQuery = callbackLinkError({
    error: parsed.searchParams.get("error") ?? undefined,
    error_code: parsed.searchParams.get("error_code") ?? undefined,
  });
  if (fromQuery) return fromQuery;
  const hash = new URLSearchParams(parsed.hash.replace(/^#/, ""));
  return callbackLinkError({
    error: hash.get("error") ?? undefined,
    error_code: hash.get("error_code") ?? undefined,
  });
}

/** How long a reset asked for on this phone counts as waiting for its link. */
export const RESET_PENDING_MS = 24 * 60 * 60 * 1000;

export interface ResetRequestRecord {
  email: string;
  at: number;
}

export function parseResetRequest(raw: string | null): ResetRequestRecord | null {
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as Partial<ResetRequestRecord>;
    if (typeof v.email !== "string" || typeof v.at !== "number") return null;
    return { email: v.email, at: v.at };
  } catch {
    return null;
  }
}

/** A reset asked for here recently: a failing callback link is most likely its link. */
export function isResetPending(record: ResetRequestRecord | null, now: number): boolean {
  return !!record && now - record.at >= 0 && now - record.at < RESET_PENDING_MS;
}

export const RESET_LINK_EXPIRED_MESSAGE =
  "This reset link has expired or was already used. Send yourself a new one.";
export const RESET_SENT_TITLE = "Check your email";
/** The same words whether or not there's an account: never say which. */
export function resetSentMessage(email: string): string {
  return `If an account exists for ${email}, we've sent it a link to reset your password. Open the link on this iPhone.`;
}

const NO_CONNECTION = friendlyError(new Error("Network request failed"));

/** What the reset screen says when a reset link didn't sign this phone in. */
export function resetLinkFailureMessage(err: unknown): string {
  // With no connection, say so rather than blame the link.
  return friendlyError(err) === NO_CONNECTION ? NO_CONNECTION : RESET_LINK_EXPIRED_MESSAGE;
}

export const TOO_MANY_ATTEMPTS = friendlyError(new Error("email rate limit exceeded"));

type AuthishError = { code?: unknown; status?: unknown; message?: unknown };

/**
 * What asking for a reset email shows. Only errors that say nothing about
 * the address are shown (no connection, too many requests from this phone,
 * the project's email limit). Anything else shows the same "if an account
 * exists" note as a success, so the screen never reveals whether an email
 * has an account: Supabase's 60-second per-address limit only trips for a
 * real account, and in that case a link really was just sent.
 */
export function resetRequestOutcome(err: unknown): { kind: "sent" } | { kind: "error"; message: string } {
  if (!err) return { kind: "sent" };
  const e = (typeof err === "object" && err !== null ? err : {}) as AuthishError;
  const message = typeof e.message === "string" ? e.message.toLowerCase() : "";
  const friendly = friendlyError(err);
  if (friendly === NO_CONNECTION) return { kind: "error", message: friendly };
  if (message.includes("for security purposes")) return { kind: "sent" };
  if (e.code === "over_request_rate_limit" || e.status === 429 || message.includes("email rate limit exceeded")) {
    return { kind: "error", message: TOO_MANY_ATTEMPTS };
  }
  return { kind: "sent" };
}

/** Loose on purpose: Supabase does the real check; this catches typos like a missing @. */
export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/**
 * The new-password check before asking the server. Sign-up checks nothing
 * but presence and lets Supabase enforce the length and strength rules
 * (friendlyError words them), so this does the same: one set of rules.
 */
export function newPasswordProblem(password: string): string | null {
  return password ? null : "Enter a new password.";
}

/**
 * Whether the account signs in with an email and password (and so has a
 * password to change). Apple-only accounts don't.
 */
export function hasPasswordSignIn(
  user: { app_metadata?: { provider?: unknown; providers?: unknown } } | null | undefined,
): boolean {
  const meta = user?.app_metadata;
  if (!meta) return false;
  const providers = Array.isArray(meta.providers) ? meta.providers : [meta.provider];
  return providers.includes("email");
}
