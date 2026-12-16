import { describe, expect, it } from "vitest";
import {
  PREVIEW_RESET_REDIRECT,
  PRODUCTION_RESET_REDIRECT,
  RESET_LINK_EXPIRED_MESSAGE,
  RESET_PENDING_MS,
  TOO_MANY_ATTEMPTS,
  callbackLinkError,
  callbackLinkErrorInUrl,
  hasPasswordSignIn,
  isRecoveryRedirect,
  isResetPending,
  looksLikeEmail,
  newPasswordProblem,
  parseResetRequest,
  resetLinkFailureMessage,
  resetRedirectUrl,
  resetRequestOutcome,
  resetSentMessage,
} from "../passwordReset";

/** The shape supabase-js returns: an AuthError with a name, a code and a status. */
const authError = (message: string, extra: { code?: string; status?: number; name?: string } = {}) =>
  Object.assign(new Error(message), { name: "AuthApiError", __isAuthError: true, ...extra });

describe("resetRedirectUrl", () => {
  it("sends the store app's link to the /confirm universal link sign-up already uses", () => {
    expect(resetRedirectUrl("production")).toBe("https://soundtracks.app/confirm");
    expect(resetRedirectUrl(undefined)).toBe(PRODUCTION_RESET_REDIRECT);
  });

  it("sends the β build's link to its bare scheme (it has no universal links)", () => {
    expect(resetRedirectUrl("preview")).toBe("soundtracks-beta://");
    expect(PREVIEW_RESET_REDIRECT).toBe("soundtracks-beta://");
  });

  it("is an auth callback the deep-link handler and /confirm route already accept", () => {
    // hooks/useDeepLinkHandler.ts: only the bare scheme and ://confirm are auth callbacks.
    expect(/^soundtracks(-beta)?:\/\/(\?|$)/.test(PREVIEW_RESET_REDIRECT)).toBe(true);
    // Supabase appends ?code=…: still the bare scheme.
    expect(/^soundtracks(-beta)?:\/\/(\?|$)/.test(`${PREVIEW_RESET_REDIRECT}?code=abc`)).toBe(true);
    // No query of its own: the redirect allow-list matches the whole URL.
    expect(PRODUCTION_RESET_REDIRECT).not.toContain("?");
  });
});

describe("isRecoveryRedirect", () => {
  it("is true only for supabase-js's PASSWORD_RECOVERY redirect type", () => {
    expect(isRecoveryRedirect("PASSWORD_RECOVERY")).toBe(true);
    expect(isRecoveryRedirect(null)).toBe(false);
    expect(isRecoveryRedirect(undefined)).toBe(false);
    expect(isRecoveryRedirect("recovery")).toBe(false);
  });
});

describe("callback link errors", () => {
  it("reads error_code first, then error", () => {
    expect(callbackLinkError({ error: "access_denied", error_code: "otp_expired" })).toBe("otp_expired");
    expect(callbackLinkError({ error: "access_denied" })).toBe("access_denied");
    expect(callbackLinkError({ error_code: ["otp_expired", "x"] })).toBe("otp_expired");
    expect(callbackLinkError({})).toBeNull();
    expect(callbackLinkError({ error: "" })).toBeNull();
  });

  it("finds the error in a callback URL's query or fragment", () => {
    expect(
      callbackLinkErrorInUrl("soundtracks-beta://?error=access_denied&error_code=otp_expired&error_description=x")
    ).toBe("otp_expired");
    expect(callbackLinkErrorInUrl("https://soundtracks.app/confirm#error=access_denied&error_code=otp_expired")).toBe(
      "otp_expired"
    );
    expect(callbackLinkErrorInUrl("soundtracks-beta://?code=abc")).toBeNull();
    expect(callbackLinkErrorInUrl("not a url")).toBeNull();
  });
});

describe("the pending reset record", () => {
  const now = 1_000_000_000_000;

  it("parses what was stored and rejects anything else", () => {
    expect(parseResetRequest(JSON.stringify({ email: "a@b.co", at: now }))).toEqual({ email: "a@b.co", at: now });
    expect(parseResetRequest(null)).toBeNull();
    expect(parseResetRequest("{")).toBeNull();
    expect(parseResetRequest(JSON.stringify({ email: "a@b.co" }))).toBeNull();
  });

  it("counts as pending for a day", () => {
    expect(isResetPending({ email: "a@b.co", at: now - 1000 }, now)).toBe(true);
    expect(isResetPending({ email: "a@b.co", at: now - RESET_PENDING_MS }, now)).toBe(false);
    expect(isResetPending({ email: "a@b.co", at: now + 60_000 }, now)).toBe(false);
    expect(isResetPending(null, now)).toBe(false);
  });
});

describe("resetRequestOutcome", () => {
  it("shows the same note whether or not the address has an account", () => {
    // Supabase answers 200 for an unknown address too.
    expect(resetRequestOutcome(null)).toEqual({ kind: "sent" });
    // Its 60-second per-address wait only trips for a real account, and a
    // link was just sent, so the note is still true and reveals nothing.
    expect(
      resetRequestOutcome(
        authError("For security purposes, you can only request this after 42 seconds.", {
          code: "over_email_send_rate_limit",
          status: 429,
        })
      )
    ).toEqual({ kind: "sent" });
    // A failure that only an existing account can hit (the mail server).
    expect(resetRequestOutcome(authError("Error sending recovery email", { status: 500 }))).toEqual({ kind: "sent" });
  });

  it("shows errors that say nothing about the address", () => {
    expect(resetRequestOutcome(authError("Network request failed", { name: "AuthRetryableFetchError" }))).toEqual({
      kind: "error",
      message: "No connection. Check your internet and try again.",
    });
    expect(resetRequestOutcome(authError("Request rate limit reached", { code: "over_request_rate_limit", status: 429 })))
      .toEqual({ kind: "error", message: TOO_MANY_ATTEMPTS });
    expect(resetRequestOutcome(authError("Email rate limit exceeded", { code: "over_email_send_rate_limit" }))).toEqual({
      kind: "error",
      message: TOO_MANY_ATTEMPTS,
    });
  });

  it("words the note neutrally", () => {
    const note = resetSentMessage("a@b.co");
    expect(note).toContain("If an account exists for a@b.co");
    expect(note).not.toMatch(/no account|not found|doesn't exist/i);
  });
});

describe("resetLinkFailureMessage", () => {
  it("blames the link unless there's no connection", () => {
    expect(resetLinkFailureMessage(authError("invalid flow state, no valid flow state found", { code: "flow_state_not_found" })))
      .toBe(RESET_LINK_EXPIRED_MESSAGE);
    expect(resetLinkFailureMessage(authError("PKCE code verifier not found in storage."))).toBe(RESET_LINK_EXPIRED_MESSAGE);
    expect(resetLinkFailureMessage(authError("Network request failed"))).toBe(
      "No connection. Check your internet and try again."
    );
  });
});

describe("form checks", () => {
  it("catches an address with no @ or domain", () => {
    expect(looksLikeEmail(" me@example.com ")).toBe(true);
    expect(looksLikeEmail("me@example")).toBe(false);
    expect(looksLikeEmail("me.example.com")).toBe(false);
    expect(looksLikeEmail("")).toBe(false);
  });

  it("asks only for a password, like sign-up: the server enforces the rules", () => {
    expect(newPasswordProblem("")).toBe("Enter a new password.");
    expect(newPasswordProblem("x")).toBeNull();
  });
});

describe("hasPasswordSignIn", () => {
  it("is true for email accounts, including ones that later linked Apple", () => {
    expect(hasPasswordSignIn({ app_metadata: { provider: "email", providers: ["email"] } })).toBe(true);
    expect(hasPasswordSignIn({ app_metadata: { provider: "apple", providers: ["apple", "email"] } })).toBe(true);
    expect(hasPasswordSignIn({ app_metadata: { provider: "email" } })).toBe(true);
  });

  it("is false for Apple-only accounts and no user", () => {
    expect(hasPasswordSignIn({ app_metadata: { provider: "apple", providers: ["apple"] } })).toBe(false);
    expect(hasPasswordSignIn({})).toBe(false);
    expect(hasPasswordSignIn(null)).toBe(false);
  });
});
