import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { AppState } from "react-native";
import { useQueryClient } from "@tanstack/react-query";
import { Session, User } from "@supabase/supabase-js";
import * as AppleAuthentication from "expo-apple-authentication";
import * as Sentry from "@sentry/react-native";
import { supabase } from "@/lib/supabase";
import { posthog } from "@/lib/posthog";
import { markStartup } from "@/lib/perf";
import { CustomMoodDefinition, CustomPromptCategory, FavoriteArtist, FavoriteSong, MusicProviderType, UserProfile } from "@/types";
import { fetchOwnProfileRow, mapProfileRow, sameProfile, toProfileDbFields, type ProfilePatch } from "@/lib/profile";
import { clearCaptureDraft } from "@/lib/captureDraft";
import { getProvider, connectSpotify, disconnectSpotify } from "@/lib/providers";
import type { SpotifyFailure } from "@/lib/providers/spotifyErrors";
import { prefetchTimeline, clearTimelineCache } from "@/lib/timelinePrefetch";
import { clearCheckInData } from "@/lib/dailyCheckIn";
import { clearLastWeekReady } from "@/lib/lastWeekReady";
import { clearSignOutKeys } from "@/lib/signOutKeys";
import { clearOutbox } from "@/lib/outbox";
import { clearPhotoAnalysisStore } from "@/lib/photoAnalysisStore";
import { clearNudgeQuestions } from "@/lib/nudgeQuestionStore";
import { clearArtColorCache } from "@/lib/artColor";
import { clearLibraryCache } from "@/lib/libraryCache";
import { clearVoiceUrlCache } from "@/lib/voiceStorage";
import { clearMemoryWidget } from "@/lib/widgetData";
import { clearYourDayFiles } from "@/modules/journaling-suggestions";
import { resetTimelineRefresh } from "@/lib/timelineRefresh";
import { isAccountBoundary, mayClearOnLeave } from "@/lib/accountBoundary";
import { clearLegacyAlbumCaches } from "@/lib/albums";
import { clearListeningService, loadListeningService } from "@/lib/listeningServiceStore";
import { clearReplayConsent } from "@/lib/replayConsent";
import { readProfileCache, writeProfileCache, clearProfileCache } from "@/lib/profileCache";
import { fetchBrowseMetadata, readBrowseCache, writeBrowseCache, clearBrowseCache } from "@/lib/browse";
import {
  clearCaptureKey,
  discardCaptureKey,
  ensureCaptureKey,
  ensureCaptureKeyOnResume,
  revokeCaptureKey,
} from "@/lib/captureKey";

export interface OnboardingData {
  displayName: string;
  username?: string;
  birthYear?: number | null;
  country?: string | null;
  favoriteArtists: FavoriteArtist[];
  favoriteSongs: FavoriteSong[];
  genrePreferences: string[];
}

/**
 * Outcome of switching music service. `premium: false` on a Spotify success
 * means it worked but full playback won't (previews only), which the user
 * should be told.
 */
export type ProviderSwitchResult =
  | { ok: true; premium?: boolean }
  | { ok: false; reason: SpotifyFailure | "apple_denied" | "save_failed" };

interface AuthState {
  /**
   * Who is signed in, as a session. Changes on sign-in, sign-out or a change
   * of user, NOT on the hourly token refresh (that used to re-render every
   * consumer). So don't read tokens from it: call supabase.auth.getSession().
   */
  session: Session | null;
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  profileReady: boolean; // true once first profile fetch has completed
  profileError: boolean; // true when the last profile fetch failed (vs. genuinely having no profile)
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  signInWithApple: () => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
  /** Write only the named fields, then refresh the profile. */
  updateProfile: (updates: ProfilePatch) => Promise<void>;
  refreshProfile: () => Promise<void>;
  saveOnboardingData: (data: { displayName: string; username?: string; birthYear?: number | null; country?: string | null }) => Promise<void>;
  completeOnboarding: (data: OnboardingData) => Promise<void>;
  saveCustomMood: (mood: CustomMoodDefinition) => Promise<void>;
  deleteCustomMood: (value: string) => Promise<void>;
  saveCustomPromptCategory: (category: CustomPromptCategory) => Promise<void>;
  deleteCustomPromptCategory: (id: string) => Promise<void>;
  preferredProvider: MusicProviderType;
  /**
   * Switch the catalog. Spotify connects first; Apple Music asks for Music
   * access unless `askAccess` is false (someone who listens elsewhere moving
   * off Spotify: the open catalog needs no permission).
   */
  setPreferredProvider: (type: MusicProviderType, options?: { askAccess?: boolean }) => Promise<ProviderSwitchResult>;
}

/**
 * The records on this device that go however a session ends, and need no
 * network to clear: the Memory widget's file and artwork in the App Group
 * (so the Home Screen stops showing this person's moments), Your day's photo
 * copies and the voice URL cache. signOut and deleteAccount run it inside
 * clearLocalUserState; the auth listener runs it when the session ends any
 * other way (a sign-out from another device, a refresh token that expired
 * or was revoked, the account deleted elsewhere), and so does a launch with
 * no session. The capture draft is NOT here: it's keyed by user id and never
 * shown to another account, so an expired token mustn't cost the person
 * their unsaved writing; only this app's sign-out and account deletion clear
 * it. Idempotent, never throws.
 */
async function clearSessionDeviceRecords(): Promise<void> {
  clearVoiceUrlCache();
  // Who they listen on and whether they share screen recordings, held in
  // memory for the signed-in account (the stored copies go by prefix).
  clearListeningService();
  clearReplayConsent();
  await Promise.all([clearMemoryWidget(), clearYourDayFiles()]).catch(() => {});
}

// Upper bound on how long the blocking overlay waits for a profile fetch before
// giving up and letting the app render. Every request also has its own abort
// timeout in lib/supabase.ts; this is the belt to that suspenders.
const PROFILE_TIMEOUT_MS = 8_000;

const AuthContext = createContext<AuthState | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfileState] = useState<UserProfile | null>(null);
  // Latest profile, readable from async callbacks. Updated together with the
  // state (see setProfile) so a mutation that starts right after another one
  // sees its result instead of the render-time closure.
  const profileRef = useRef<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const [profileReady, setProfileReady] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const suppressAuth = useRef(false);
  const isMountedRef = useRef(true);
  const currentFetchUserIdRef = useRef<string | null>(null);
  // Guards against the duplicate concurrent hydration that getSession +
  // onAuthStateChange used to trigger on every cold start.
  const hydratingUserIdRef = useRef<string | null>(null);
  // The user whose hydration has started. Later auth events for the same user
  // (hourly TOKEN_REFRESHED, resume) don't need the profile and prefetches
  // reloaded; only a different user, or a failed profile load, does.
  const hydratedUserIdRef = useRef<string | null>(null);
  const profileErrorRef = useRef(false);
  profileErrorRef.current = profileError;
  // Custom mood / prompt-category edits run one at a time, each reading the
  // list the previous one left behind.
  const listEditChainRef = useRef<Promise<unknown>>(Promise.resolve());
  // Mirror of `session` readable from callbacks without stale closure capture.
  const sessionRef = useRef<Session | null>(null);
  sessionRef.current = session;
  // Last email we successfully identified with. See resolveIdentityEmail.
  const lastKnownEmailRef = useRef<string | null>(null);
  // The account whose data the query cache holds (lib/accountBoundary.ts).
  // Set synchronously by the auth listener, ahead of the render that shows the
  // next account, so no screen ever reads one account's cache as another's.
  const cacheOwnerRef = useRef<string | null>(null);

  /**
   * Called with the incoming session's user before it is published. Crossing
   * into a different account (sign-out, or another user signing in) empties
   * the query cache and the unscoped one-shot timeline store right here, in
   * the same tick, instead of at the end of sign-out's teardown, which could
   * land after the next account's first queries had started.
   */
  function enterAccount(userId: string | null) {
    if (isAccountBoundary(cacheOwnerRef.current, userId)) {
      queryClient.clear();
      resetTimelineRefresh();
    }
    cacheOwnerRef.current = userId;
  }

  /**
   * The email to identify this user with in Sentry and PostHog.
   *
   * Only the two hydration paths have a session object to hand; the eight other
   * fetchProfile callers (refreshProfile on every Me-tab focus, updateProfile,
   * saveCustomMood, setPreferredProvider, onboarding…) pass nothing. Both
   * posthog.identify's $set and Sentry.setUser OVERWRITE what they are given, so
   * those callers were writing `email: null` over the value startup hydration had
   * just set — every profile mutation silently wiped the user's email.
   *
   * Resolution order, each step a fallback for the one before:
   *   1. the explicit argument — the only source during a cold start, where
   *      `session` state has not been committed yet
   *   2. sessionRef — current for every call after hydration settles
   *   3. the last email we identified with — covers the gap in between
   * If all three are empty we have genuinely never seen an email, and callers
   * below omit the field rather than writing null over a stored value.
   */
  function resolveIdentityEmail(email?: string | null): string | null {
    const resolved = email ?? sessionRef.current?.user?.email ?? lastKnownEmailRef.current;
    if (resolved) lastKnownEmailRef.current = resolved;
    return resolved ?? null;
  }

  /**
   * Set the profile. Keeps the current object when the data is unchanged, so
   * a refetch that finds nothing new doesn't re-render every consumer
   * memoized on profile fields (customMoods feeds every Journal card).
   */
  function setProfile(next: UserProfile | null) {
    if (sameProfile(profileRef.current, next)) return;
    profileRef.current = next;
    setProfileState(next);
  }

  // keepOnError: don't wipe cached profile on network failure (prevents bouncing user to onboarding)
  async function fetchProfile(userId: string, { keepOnError = false, email }: { keepOnError?: boolean; email?: string | null } = {}) {
    currentFetchUserIdRef.current = userId;
    const { row: data, error, stale } = await fetchOwnProfileRow(userId);

    // Discard result if user changed (or signed out) while fetch was in-flight
    if (stale || currentFetchUserIdRef.current !== userId) return;

    if (error || !data) {
      // A failed fetch is NOT the same as "this user has no profile". Routing
      // on profile===null alone sends an existing user into onboarding, where
      // completing it overwrites their real profile data.
      //
      // A missing row (no error, no data) is the exception: the
      // handle_new_user trigger hasn't run or the row was removed, and that
      // user *should* go through onboarding. Treating it as an error would
      // strand them on an empty timeline with no profile instead.
      const isMissingRow = !error;
      setProfileError(!isMissingRow);
      if (!keepOnError) setProfile(null);
      setProfileReady(true);
      return;
    }
    setProfileError(false);

    const profile = mapProfileRow(data);
    setProfile(profile);
    setProfileReady(true);
    writeProfileCache(userId, profile);

    const identityEmail = resolveIdentityEmail(email);

    // Sentry user context — enables filtering errors by user in the Sentry
    // dashboard. setUser replaces the whole object, so the email key is omitted
    // rather than set to undefined when we don't have one.
    Sentry.setUser(identityEmail ? { id: userId, email: identityEmail } : { id: userId });

    // PostHog identify with full properties for retention/cohort analysis
    posthog.identify(userId, {
      $set: {
        // Spread, not `email: identityEmail ?? null` — writing null here clears
        // the person property, and "this caller didn't have the email" is not
        // the same as "this user has no email".
        ...(identityEmail ? { email: identityEmail } : {}),
        display_name: profile.displayName,
        username: profile.username,
        onboarding_completed: profile.onboardingCompleted,
        country: profile.country,
        birth_year: profile.birthYear,
      },
      $set_once: {
        signed_up_at: profile.createdAt,
      },
    });
  }

  useEffect(() => {
    // Warm the caches every tab reads on mount. Safe to call more than once:
    // each entry is idempotent and cheap when already warm.
    function startPrefetches(userId: string) {
      prefetchTimeline(userId);
      // No albums prefetch: its only purpose was writing a disk cache nothing
      // reads. The Albums screen and the You tab fetch their own data under
      // ["collectionsScreen"].
      readBrowseCache(userId).then((cached) => {
        if (cached) queryClient.setQueryData(["browseMeta", userId], cached);
        // staleTime 0: setQueryData above stamps dataUpdatedAt=now, so a non-zero
        // staleTime would make prefetchQuery a no-op and the disk cache would
        // never be refreshed again after the first ever launch.
        queryClient.prefetchQuery({
          queryKey: ["browseMeta", userId],
          queryFn: () =>
            fetchBrowseMetadata(userId).then((data) => {
              writeBrowseCache(userId, data).catch(() => {});
              return data;
            }),
          staleTime: 0,
        });
      });
    }

    /**
     * Resolve everything the app needs before it can route: the cached profile
     * (for an instant overlay lift) and then the fresh one.
     *
     * Guarantees, because the blocking overlay in app/_layout waits on these:
     * profileReady and loading are ALWAYS settled, on every path, including
     * timeout — an earlier version only rejected-and-caught on one of the two
     * entry paths, so a timeout on the other left the overlay up indefinitely.
     *
     * A timeout sets profileError so AuthGate does not mistake "we couldn't
     * load your profile" for "you haven't onboarded" and walk an existing user
     * into onboarding (which overwrites their real profile).
     */
    async function hydrateUser(userId: string, email?: string | null) {
      // Dedupe: getSession and onAuthStateChange both fire on a cold start
      // (SIGNED_IN and/or INITIAL_SESSION), and without this the same profile
      // was fetched up to three times concurrently on the one launch where
      // bandwidth is scarcest.
      if (hydratingUserIdRef.current === userId) return;
      hydratingUserIdRef.current = userId;
      hydratedUserIdRef.current = userId;

      startPrefetches(userId);
      // What they listen on, read before anything can play: playback asks
      // for Apple Music access only for someone who listens there.
      void loadListeningService(userId);
      // "Save this song" (1.5): the key Siri's background save uses.
      // Usually just a keychain read; off the startup path either way.
      setTimeout(() => void ensureCaptureKey(userId), 2000);

      try {
        const cached = await readProfileCache(userId);
        markStartup(cached ? "profile_cached" : "profile_cache_miss");
        // Skip if the user signed out while the cache was being read.
        if (isMountedRef.current && cached && hydratingUserIdRef.current === userId) {
          setProfile(cached);
          setProfileReady(true);
          setLoading(false); // release the overlay immediately
        }

        let timedOut = false;
        await Promise.race([
          fetchProfile(userId, { keepOnError: cached !== null, email }),
          new Promise<void>((resolve) =>
            setTimeout(() => {
              timedOut = true;
              resolve();
            }, PROFILE_TIMEOUT_MS)
          ),
        ]);
        markStartup(timedOut ? "profile_timeout" : "profile_fresh");
        if (timedOut && isMountedRef.current) setProfileError(true);
      } finally {
        // Only settle if we're still the current hydration: a slower run for a
        // previous user must not mark the incoming user's profile as ready.
        if (isMountedRef.current && hydratingUserIdRef.current === userId) {
          setProfileReady(true);
          setLoading(false);
          hydratingUserIdRef.current = null;
        }
      }
    }

    // Supabase refreshes the JWT inside getSession() — on a flaky network this can hang
    // indefinitely and keep `loading = true` forever (blank screen after OTA reload).
    // If it times out we resolve with null session so the overlay lifts and shows sign-in;
    // onAuthStateChange will fire SIGNED_IN once the refresh eventually completes.
    const SESSION_TIMEOUT_MS = 10_000;
    const TIMED_OUT = Symbol("getSession timeout");
    Promise.race([
      supabase.auth.getSession(),
      new Promise<typeof TIMED_OUT>((resolve) => setTimeout(() => resolve(TIMED_OUT), SESSION_TIMEOUT_MS)),
    ])
      .then((result) => {
        if (!isMountedRef.current) return;
        // A timeout is NOT the same as "signed out". Resolving it as a null
        // session used to overwrite a valid session the auth listener had
        // already set and bounce the user to the sign-in screen until the token
        // refresh finally landed. On timeout we do nothing and let the listener
        // deliver the session; the overlay's own escape hatch covers the rest.
        if (result === TIMED_OUT) {
          markStartup("session_timeout");
          return;
        }
        markStartup("session");
        const session = result.data.session;
        enterAccount(session?.user?.id ?? null);
        setSession(session);
        if (session?.user) {
          // The listener may already have hydrated this user (INITIAL_SESSION
          // can land first); hydrateUser only dedupes runs still in flight.
          if (hydratedUserIdRef.current === session.user.id && !profileErrorRef.current) return;
          void hydrateUser(session.user.id, session.user.email);
        } else {
          setLoading(false);
          // A reinstall keeps keychain items: a capture key still here would
          // let Siri save to the last account while nobody is signed in.
          void discardCaptureKey();
          // Whatever a session that ended while the app wasn't running left
          // behind (the widget's file above all).
          void clearSessionDeviceRecords();
        }
      })
      .catch(async () => {
        // Corrupted session in storage (e.g. HTML error page cached during outage)
        await supabase.auth.signOut({ scope: "local" });
        void discardCaptureKey();
        void clearSessionDeviceRecords();
        if (isMountedRef.current) setLoading(false);
      });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      if (suppressAuth.current) return;
      enterAccount(session?.user?.id ?? null);
      setSession(session);

      if (session?.user) {
        // Deliberately NOT awaited, and this callback is deliberately not async:
        // supabase-js awaits subscriber callbacks inside its auth lock for
        // SIGNED_IN / TOKEN_REFRESHED, so doing profile I/O here stalled session
        // recovery and the token-refresh tick behind our own network call.
        const { id, email } = session.user;
        // Same user, already hydrated (hourly TOKEN_REFRESHED, resume, a
        // duplicate SIGNED_IN): the session above is all that changed.
        if (hydratedUserIdRef.current === id && !profileErrorRef.current) return;
        setTimeout(() => void hydrateUser(id, email), 0);
      } else {
        // Drop any profile fetch still in flight, so it can't re-cache or
        // re-identify the user who just left.
        currentFetchUserIdRef.current = null;
        posthog.reset();
        Sentry.setUser(null);
        setProfile(null);
        setProfileReady(false);
        setProfileError(false);
        hydratingUserIdRef.current = null;
        hydratedUserIdRef.current = null;
        // However the session ended (sign-out, a refresh token that expired
        // or was revoked, the account deleted elsewhere), Siri's capture key
        // goes with it, and so do the records on this phone that need no
        // network. Idempotent (sign-out's own teardown clears them too) and
        // not awaited: supabase-js holds its auth lock while this runs.
        void discardCaptureKey();
        void clearSessionDeviceRecords();
      }
    });

    return () => {
      isMountedRef.current = false;
      subscription.unsubscribe();
    };
  }, []);

  // "Save this song": coming back to the app re-checks the capture key
  // (a keychain read; a new key is asked for at most every
  // CAPTURE_KEY_REISSUE_MS), so a key the server revoked (a password change,
  // the 10-key cap) and Siri deleted, or one that failed to issue, is put
  // right without waiting for a cold start.
  useEffect(() => {
    const sub = AppState.addEventListener("change", (state) => {
      if (state !== "active") return;
      const userId = sessionRef.current?.user?.id;
      if (!userId || hydratedUserIdRef.current !== userId) return;
      void ensureCaptureKeyOnResume(userId);
    });
    return () => sub.remove();
  }, []);

  const signIn = async (email: string, password: string) => {
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (error) throw error;
  };

  const signUp = async (email: string, password: string) => {
    suppressAuth.current = true;
    try {
      const { error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: "https://soundtracks.app/confirm" },
      });
      if (error) throw error;
      await supabase.auth.signOut();
    } finally {
      suppressAuth.current = false;
    }
  };

  const signInWithApple = async () => {
    const credential = await AppleAuthentication.signInAsync({
      requestedScopes: [
        AppleAuthentication.AppleAuthenticationScope.EMAIL,
        AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      ],
    });

    if (!credential.identityToken) {
      throw new Error("Apple Sign-In failed — no identity token received.");
    }

    const { error } = await supabase.auth.signInWithIdToken({
      provider: "apple",
      token: credential.identityToken,
    });
    if (error) throw error;

    // Apple only sends the full name on first authorization
    if (credential.fullName) {
      const parts = [credential.fullName.givenName, credential.fullName.familyName].filter(Boolean);
      if (parts.length > 0) {
        const { data: { session: currentSession } } = await supabase.auth.getSession();
        if (currentSession?.user) {
          await supabase
            .from("profiles")
            .update({ display_name: parts.join(" ") })
            .eq("id", currentSession.user.id);
        }
      }
    }
  };

  /**
   * Everything that must leave this device when a user stops being the signed-in
   * user. Shared by signOut and deleteAccount — deleteAccount used to do none of
   * it, so a "permanently delete your account and all your moments" left every
   * moment sitting in the timeline disk cache, the profile in profile_cache_v1_*,
   * and browse/shared metadata on disk, plus the whole query cache in memory.
   *
   * Each clear* helper removes its legacy key names alongside the current ones
   * (clearTimelineCache removes both timeline_cache_v2_* and the older
   * timeline_cache_v1_*), so a cache-version bump never strands a copy of the
   * data it replaced.
   */
  const clearLocalUserState = async (userId: string | undefined) => {
    // First, so a profile fetch still in flight is discarded instead of
    // re-writing the cache cleared below.
    currentFetchUserIdRef.current = null;
    hydratedUserIdRef.current = null;
    if (userId) {
      await Promise.all([
        clearTimelineCache(userId),
        clearProfileCache(userId),
        clearLegacyAlbumCaches(userId),
        clearBrowseCache(userId),
        clearCaptureDraft(userId),
        // Moments that never saved, and their kept photos. Settings asks
        // before signing out when there are any (lib/outboxUi.ts).
        clearOutbox(userId),
        clearCheckInData(userId),
        clearLastWeekReady(),
      ]);
    }
    // The capture key Siri's background save uses (keychain, lib/captureKey.ts).
    await clearCaptureKey();
    // From before, Last week, photo analyses, nudge questions, the capture
    // hint: one person's records, stored without a user id (lib/signOutKeys.ts).
    await clearSignOutKeys();
    // Their in-memory copies too, or the next write would put them back.
    await Promise.all([clearPhotoAnalysisStore(), clearNudgeQuestions()]).catch(() => {});
    clearLibraryCache();
    // How colorful this person's covers measured (the cover light).
    clearArtColorCache();
    // The widget's file, Your day's photo copies and the voice URL cache (the
    // widget's settings went with the sign-out keys above).
    await clearSessionDeviceRecords();
    // Spotify's session is stored device-wide, not per user: the next person
    // to sign in here must connect their own account.
    await disconnectSpotify().catch(() => {});
    // Drop in-memory query state and the one-shot cross-screen stores too.
    // Query keys are user-scoped so the next user can't *see* this data, but
    // consumeTimelineStale carries a pending Moment with no user scoping — it
    // could prepend the previous user's moment to the next user's timeline.
    // The auth listener normally did this already when the session ended
    // (enterAccount). This is the fallback, and it must not run once another
    // account has signed in: clear() would silently cancel that account's
    // first queries and leave its screens with nothing (2026-11-20).
    if (mayClearOnLeave(cacheOwnerRef.current, userId)) {
      queryClient.clear();
      resetTimelineRefresh();
      cacheOwnerRef.current = null;
    }
    // The onAuthStateChange else-branch also resets these when the session goes
    // null. Doing it here as well keeps teardown deterministic: it is ordered
    // with the rest of the cleanup rather than whenever the listener happens to
    // run, and it still holds if the listener is suppressed (suppressAuth).
    lastKnownEmailRef.current = null;
    posthog.reset();
    Sentry.setUser(null);
  };

  const signOut = async () => {
    // The ref, not the render's `session`: the context value (and this
    // function in it) isn't rebuilt on a token refresh.
    const userId = sessionRef.current?.user?.id;
    // Clear push token fire-and-forget — don't block sign-out on this network call
    if (userId) {
      supabase.from("profiles").update({ push_token: null }).eq("id", userId).then(null, () => {});
    }
    // Sign-out is global (every device's session ends), so every device's
    // capture key goes too, revoked while the session can still say who we
    // are. Bounded, never throws; if it can't reach the server this phone's
    // key revokes itself, and the server revokes all keys when the last
    // session ends anyway. clearLocalUserState empties the keychain.
    await revokeCaptureKey("all");
    // Always clear locally even if the network call fails. supabase-js
    // reports most failures as a returned error (and then keeps the session)
    // rather than throwing, so both fall back to a local sign-out; before
    // this, a failed global sign-out left the person signed in.
    const { error: signOutError } = await supabase.auth
      .signOut()
      .catch((e: unknown) => ({ error: e }));
    if (signOutError) await supabase.auth.signOut({ scope: "local" }).catch(() => {});
    await clearLocalUserState(userId);
  };

  const deleteAccount = async () => {
    const { data: { session: currentSession } } = await supabase.auth.getSession();
    if (!currentSession) throw new Error("Not authenticated");
    const userId = currentSession.user.id;

    const fnUrl = `${process.env.EXPO_PUBLIC_SUPABASE_URL}/functions/v1/delete-account`;
    const res = await fetch(fnUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${currentSession.access_token}`,
        apikey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY!,
        "Content-Type": "application/json",
      },
    });

    if (!res.ok) {
      let message = "Delete failed";
      try {
        const body = await res.json();
        message = body.error ?? message;
      } catch {}
      throw new Error(message);
    }

    // Sign out locally only — the auth user no longer exists server-side
    await supabase.auth.signOut({ scope: "local" });
    // Same teardown as signOut. Without it the server row was gone but every
    // moment, the profile and the browse/shared metadata stayed on disk, and the
    // unscoped pending Moment in lib/timelineRefresh could still surface a
    // deleted account's moment in the next account signed in on this device.
    await clearLocalUserState(userId);
  };

  /**
   * The one write path for the user's own profile: map the patch, update only
   * those columns, check a row was actually written, apply the patch locally
   * (so the UI and the next mutation see it even if the refetch fails), then
   * refetch.
   */
  const patchProfile = async (patch: ProfilePatch) => {
    const userId = sessionRef.current?.user?.id;
    if (!userId) throw new Error("Not authenticated");
    const { db, local } = toProfileDbFields(patch);
    if (Object.keys(db).length === 0) return;

    const { data: rows, error } = await supabase
      .from("profiles")
      .update(db)
      .eq("id", userId)
      .select("id");
    if (error) throw error;
    if (!rows || rows.length === 0) throw new Error("Profile update blocked — check RLS policies.");

    const current = profileRef.current;
    if (current && current.id === userId) setProfile({ ...current, ...local });
    // The write landed; a failed read-back must not wipe what's on screen.
    await fetchProfile(userId, { keepOnError: true });
  };

  /** Edit a list stored on the profile, one edit at a time, from the latest list. */
  const editProfileList = (build: (current: UserProfile) => ProfilePatch): Promise<void> => {
    const run = listEditChainRef.current
      .catch(() => {})
      .then(async () => {
        const current = profileRef.current;
        // Without a loaded profile the current list is unknown, and writing a
        // list built from nothing would wipe the stored one.
        if (!current) throw new Error("Profile not loaded");
        await patchProfile(build(current));
      });
    listEditChainRef.current = run;
    return run;
  };

  const updateProfile = async (updates: ProfilePatch) => {
    const patch = { ...updates };
    if (patch.username && patch.usernameCustomized === undefined) patch.usernameCustomized = true;
    await patchProfile(patch);
  };

  const refreshProfile = async () => {
    const userId = sessionRef.current?.user?.id;
    // A refresh of a loaded profile keeps it when the read fails: without
    // this, opening You on a bad connection blanked the name and photo
    // ("Add your name") until the next good fetch.
    if (userId) await fetchProfile(userId, { keepOnError: true });
  };

  const saveOnboardingData = async (data: { displayName: string; username?: string; birthYear?: number | null; country?: string | null }) => {
    await patchProfile({
      displayName: data.displayName,
      birthYear: data.birthYear,
      country: data.country,
      // A blank username leaves the stored one alone.
      username: data.username || undefined,
    });
  };

  const completeOnboarding = async (data: OnboardingData) => {
    await patchProfile({
      birthYear: data.birthYear,
      country: data.country,
      favoriteArtists: data.favoriteArtists,
      favoriteSongs: data.favoriteSongs,
      genrePreferences: data.genrePreferences,
      onboardingCompleted: true,
      // Never overwrite the name with blank
      displayName: data.displayName.trim() || undefined,
      username: data.username || undefined,
    });
  };

  const saveCustomMood = (mood: CustomMoodDefinition) =>
    editProfileList((p) => ({
      customMoods: [...p.customMoods.filter((m) => m.value !== mood.value), mood],
    }));

  const deleteCustomMood = (value: string) =>
    editProfileList((p) => ({ customMoods: p.customMoods.filter((m) => m.value !== value) }));

  const saveCustomPromptCategory = (category: CustomPromptCategory) =>
    editProfileList((p) => ({
      customPromptCategories: [...p.customPromptCategories.filter((c) => c.id !== category.id), category],
    }));

  const deleteCustomPromptCategory = (id: string) =>
    editProfileList((p) => ({
      customPromptCategories: p.customPromptCategories.filter((c) => c.id !== id),
    }));

  const setPreferredProvider = async (
    type: MusicProviderType,
    options?: { askAccess?: boolean }
  ): Promise<ProviderSwitchResult> => {
    if (!sessionRef.current?.user) return { ok: false, reason: "save_failed" };
    // Authorize (and for Spotify, prove the account can use the API) before
    // persisting, so a failed or cancelled connect leaves the old provider.
    let premium: boolean | undefined;
    if (type === "spotify") {
      const connected = await connectSpotify();
      if (!connected.ok) return connected;
      premium = connected.premium;
    } else if (options?.askAccess !== false) {
      try {
        const authorized = await getProvider(type).authorize();
        if (!authorized) return { ok: false, reason: "apple_denied" };
      } catch {
        return { ok: false, reason: "apple_denied" };
      }
    }

    try {
      await patchProfile({ preferredMusicProvider: type });
    } catch {
      return { ok: false, reason: "save_failed" };
    }
    // Leaving Spotify: drop its session so a stale token can't linger.
    if (type !== "spotify") await disconnectSpotify().catch(() => {});
    return { ok: true, premium };
  };

  // A token refresh hands us a new user object for the same user. Keep the old
  // one so effects keyed on `user` don't re-run every hour.
  const sessionUser = session?.user ?? null;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const user = useMemo(() => sessionUser, [sessionUser?.id, sessionUser?.email]);
  // Same for the session itself: a refresh swaps in a new object with a new
  // token, and putting that in the context value re-rendered every useAuth()
  // consumer once an hour. Consumers only ask whether someone is signed in
  // and who; code that needs the current token reads it from supabase.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const identitySession = useMemo(() => session, [user]);

  const contextValue = useMemo(() => ({
    session: identitySession,
    user,
    profile,
    loading,
    profileReady,
    profileError,
    signIn,
    signUp,
    signInWithApple,
    signOut,
    deleteAccount,
    updateProfile,
    refreshProfile,
    saveOnboardingData,
    completeOnboarding,
    saveCustomMood,
    deleteCustomMood,
    saveCustomPromptCategory,
    deleteCustomPromptCategory,
    preferredProvider: (profile?.preferredMusicProvider ?? 'apple_music') as MusicProviderType,
    setPreferredProvider,
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [identitySession, user, profile, loading, profileReady, profileError]);

  return (
    <AuthContext.Provider value={contextValue}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
