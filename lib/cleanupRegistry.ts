// The shape of sign-out cleanup: each per-user store on this phone registers
// how to clear itself, and one call runs them all. The app's list is in
// lib/signOutCleanup.ts. Pure, tested in lib/__tests__/cleanupRegistry.test.ts.

/**
 * How the session ended.
 * - `sign_out`: this app signed out or deleted the account. Everything goes.
 * - `session_lost`: it ended any other way (a refresh token that expired or
 *   was revoked, a sign-out on another device, the account deleted
 *   elsewhere, or a launch that finds no session). The person didn't choose
 *   to leave, so what they'd lose work from (`keepOnSessionLoss`) stays.
 */
export type CleanupReason = "sign_out" | "session_lost";

export interface CleanupContext {
  reason: CleanupReason;
  /** Who was signed in, when known. Per-user entries do nothing without it. */
  userId?: string;
}

export interface CleanupEntry {
  /** Unique; names what failed in the result of run(). */
  name: string;
  /**
   * Skipped on `session_lost`: records keyed by the user's id that no other
   * account can read and that the person would lose work from (unsaved
   * drafts, moments waiting to save).
   */
  keepOnSessionLoss?: boolean;
  /** Must be idempotent: sign-out runs it after the auth listener already has. May throw. */
  clear: (ctx: CleanupContext) => unknown;
}

export interface CleanupRegistry {
  /** Adds an entry. Throws on a name already registered. */
  register(entry: CleanupEntry): void;
  names(): string[];
  /**
   * Runs every entry that applies, all at once, and settles when they have.
   * One failing (throwing or rejecting) never stops the others. Resolves to
   * the names that failed; never rejects.
   */
  run(ctx: CleanupContext): Promise<string[]>;
}

/** Whether `entry` runs for `ctx`. */
export function appliesTo(entry: CleanupEntry, ctx: CleanupContext): boolean {
  return !(ctx.reason === "session_lost" && entry.keepOnSessionLoss);
}

export function createCleanupRegistry(): CleanupRegistry {
  const entries: CleanupEntry[] = [];
  return {
    register(entry) {
      if (entries.some((e) => e.name === entry.name)) throw new Error(`cleanup "${entry.name}" registered twice`);
      entries.push(entry);
    },
    names() {
      return entries.map((e) => e.name);
    },
    async run(ctx) {
      const due = entries.filter((e) => appliesTo(e, ctx));
      const results = await Promise.allSettled(due.map(async (e) => e.clear(ctx)));
      return due.filter((_, i) => results[i].status === "rejected").map((e) => e.name);
    },
  };
}
