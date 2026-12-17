// When PostHog's identity has to be reset. Kept free of React Native imports
// so the rule is testable under vitest; lib/posthog.ts applies it.
//
// Until 2026-12 the auth listener called posthog.reset() whenever the session
// was null, including the INITIAL_SESSION of every launch with nobody signed
// in. On a fresh install that reset landed ~50ms after PostHog had logged
// "Application Installed"/"Opened" under one anonymous id, so the install and
// everything after it (signed_up, the first moment) became two people. reset()
// also clears super properties, so app_env was gone from every event until the
// next cold launch: about half of all events in the 30 days to 2026-12-17.

/**
 * What to do with PostHog's identity before `nextUserId` (null: nobody signed
 * in) becomes the person on this phone.
 *
 * - `distinctId`/`anonymousId`: PostHog's current ids. They differ only once
 *   identify() has run, so equal ids mean an anonymous visitor.
 * - Reset when PostHog holds an identified person who isn't `nextUserId`:
 *   a sign-out, an account switch, or a session that expired while the app was
 *   closed (otherwise the next identify could merge two people).
 * - Keep an anonymous visitor as is, so their pre-sign-up events and their
 *   sign-up stay one person, and keep the same person signing back in.
 */
export function analyticsIdentityAction(
  distinctId: string,
  anonymousId: string,
  nextUserId: string | null
): "reset" | "keep" {
  const identified = !!distinctId && distinctId !== anonymousId;
  if (!identified) return "keep";
  return distinctId === nextUserId ? "keep" : "reset";
}
