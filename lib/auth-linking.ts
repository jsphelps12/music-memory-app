import { completeAuthCallback, type AuthCallbackOutcome } from "./passwordRecovery";
import { callbackLinkErrorInUrl } from "./passwordReset";

export type AuthLinkResult = AuthCallbackOutcome | { kind: "link_error"; error: string } | { kind: "none" };

/**
 * Handles an incoming auth deep link on the bare scheme (PKCE):
 * soundtracks://?code=AUTH_CODE, or ?error_code=… when the emailed link had
 * expired. The β build's password-reset links come back this way
 * (lib/passwordReset.ts). Never throws.
 */
export async function handleAuthDeepLink(url: string): Promise<AuthLinkResult> {
  let code: string | null;
  try {
    code = new URL(url).searchParams.get("code");
  } catch {
    return { kind: "none" }; // malformed deep link — don't reject into an unhandled promise
  }

  if (code) return completeAuthCallback(code);

  const linkError = callbackLinkErrorInUrl(url);
  return linkError ? { kind: "link_error", error: linkError } : { kind: "none" };
}
