export function friendlyError(err: unknown): string {
  const message =
    err instanceof Error
      ? err.message
      : typeof err === "object" && err !== null && "message" in err
        ? String((err as { message: unknown }).message)
        : String(err);

  const lower = message.toLowerCase();

  // Server busy / query cancelled (Postgres 57014 — usually a table lock during a migration)
  if (lower.includes("57014") || lower.includes("query_canceled") || lower.includes("canceling statement")) {
    return "Server is busy. Please try again in a moment.";
  }

  // Network errors
  if (
    lower.includes("network request failed") ||
    lower.includes("failed to fetch") ||
    lower.includes("networkerror") ||
    lower.includes("load failed") ||
    lower.includes("aborted") ||
    lower.includes("timed out") ||
    lower.includes("timeout")
  ) {
    return "No connection. Check your internet and try again.";
  }

  // Auth errors
  if (lower.includes("invalid login credentials")) {
    return "Incorrect email or password.";
  }
  if (lower.includes("email not confirmed")) {
    return "Please confirm your email before signing in.";
  }
  if (lower.includes("user already registered")) {
    return "An account with this email already exists.";
  }
  if (lower.includes("email rate limit exceeded")) {
    return "Too many attempts. Please wait a few minutes and try again.";
  }

  // Not found (PostgREST)
  if (lower.includes("pgrst116") || lower.includes("no rows found")) {
    return "This moment could not be found.";
  }

  // Permission / RLS
  if (
    lower.includes("permission denied") ||
    lower.includes("row-level security") ||
    lower.includes("new row violates row-level security")
  ) {
    return "You don't have permission to do that.";
  }

  // Storage
  if (lower.includes("payload too large") || lower.includes("file too large")) {
    return "That file is too large. Please try a smaller one.";
  }

  // Apple Sign-In
  if (lower.includes("err_request_canceled") || lower.includes("the operation couldn't be completed")) {
    return "";
  }
  if (lower.includes("err_request_failed")) {
    return "Apple Sign-In failed. Please try again.";
  }
  if (lower.includes("err_request_not_handled") || lower.includes("err_request_unknown")) {
    return "Apple Sign-In is not available right now.";
  }

  return "Something went wrong. Please try again.";
}

export type ErrorKind = "network" | "busy" | "permission" | "too_large" | "not_found" | "other";

/**
 * A coarse category for analytics (moment_save_failed). Never the message
 * itself: a database error can quote row values, and events never carry
 * what a person wrote. Follows friendlyError, so the two can't drift.
 */
export function errorKind(err: unknown): ErrorKind {
  switch (friendlyError(err)) {
    case "No connection. Check your internet and try again.":
      return "network";
    case "Server is busy. Please try again in a moment.":
      return "busy";
    case "You don't have permission to do that.":
      return "permission";
    case "That file is too large. Please try a smaller one.":
      return "too_large";
    case "This moment could not be found.":
      return "not_found";
    default:
      return "other";
  }
}
