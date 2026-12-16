import { useCallback, useEffect, useRef } from "react";
import { Linking } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { handleAuthDeepLink } from "@/lib/auth-linking";
import { readPendingReset } from "@/lib/passwordRecovery";
import { wasShareTokenOpened } from "@/lib/sharedMomentLink";
import { parkedLinkAction } from "@/lib/systemPath";

// The pending keys are also cleared on sign-out (lib/signOutKeys.ts).
export const PENDING_INVITE_CODE_KEY = "pending_invite_code";
export const PENDING_FRIEND_TOKEN_KEY = "pending_friend_token";
/** A /m/{token} share link that arrived before the app could open it. */
export const PENDING_SHARE_TOKEN_KEY = "pending_share_token";
/** Pre-v2 installs may still carry one; it is only ever cleared. */
const LEGACY_PENDING_GIFT_TOKEN_KEY = "pending_gift_token";

// Prefixes written to clipboard on web for deferred deep link (cold install) fallback.
const CLIPBOARD_INVITE_PREFIX = "soundtracks-invite:";
const CLIPBOARD_FRIEND_PREFIX = "soundtracks-friend:";
const CLIPBOARD_GIFT_PREFIX = "soundtracks-gift:";

const HAS_LAUNCHED_KEY = "has_launched";

type DeferredLink = { kind: "invite" | "friend" | "gift"; value: string };

/**
 * Read the clipboard once and match all deferred-link prefixes.
 * Reading the clipboard triggers the iOS paste-permission prompt, so this only
 * runs on the very first launch after install (the only case the web fallback
 * targets) — has_launched is written after first-launch routing in _layout,
 * i.e. after this check has already run.
 */
async function checkClipboardForDeferredLink(): Promise<DeferredLink | null> {
  try {
    if ((await AsyncStorage.getItem(HAS_LAUNCHED_KEY)) === "true") return null;
    const text = await Clipboard.getStringAsync();
    const kinds = [
      { kind: "invite", prefix: CLIPBOARD_INVITE_PREFIX },
      { kind: "friend", prefix: CLIPBOARD_FRIEND_PREFIX },
      { kind: "gift", prefix: CLIPBOARD_GIFT_PREFIX },
    ] as const;
    for (const { kind, prefix } of kinds) {
      if (text.startsWith(prefix)) {
        const value = text.replace(prefix, "").trim();
        await Clipboard.setStringAsync("");
        return value ? { kind, value } : null;
      }
    }
  } catch {}
  return null;
}

export function useDeepLinkHandler() {
  const router = useRouter();
  const { user, profile, loading: authLoading } = useAuth();
  // Deduplicate URL handling — getInitialURL + addEventListener both fire for same URL
  const lastHandledUrlRef = useRef<string | null>(null);
  // Deduplicate friend-accept navigations by token value — URL + AsyncStorage + clipboard can all fire the same token
  const handledFriendTokensRef = useRef(new Set<string>());
  // Friend/album links that arrived before auth restored, waiting to learn
  // whether anyone is signed in (key → value).
  const waitingLinksRef = useRef(new Map<string, string>());

  // Park a link the router has already opened, for after sign-in, only when
  // nobody is signed in (lib/systemPath.ts parkedLinkAction).
  const parkIfSignedOut = useCallback(async (key: string, value: string) => {
    const action = parkedLinkAction(authLoading, !!user);
    if (action === "wait") waitingLinksRef.current.set(key, value);
    else if (action === "park") await AsyncStorage.setItem(key, value);
  }, [authLoading, user]);

  // Auth has settled: park the waiting links if nobody is signed in, drop
  // them otherwise (the route already showed them).
  useEffect(() => {
    if (authLoading || waitingLinksRef.current.size === 0) return;
    const waiting = [...waitingLinksRef.current];
    waitingLinksRef.current.clear();
    if (user) return;
    AsyncStorage.multiSet(waiting)
      .catch((err) => { if (__DEV__) console.warn("[deep-link] failed to park link:", err); });
  }, [authLoading, user]);

  const handleInviteCode = useCallback(async (inviteCode: string) => {
    if (user) {
      router.push({ pathname: "/join" as any, params: { inviteCode } });
    } else {
      await AsyncStorage.setItem(PENDING_INVITE_CODE_KEY, inviteCode);
    }
  }, [user, router]);

  const handleFriendToken = useCallback(async (token: string) => {
    if (user) {
      if (handledFriendTokensRef.current.has(token)) return;
      handledFriendTokensRef.current.add(token);
      router.push({ pathname: "/friend/[token]" as any, params: { token } });
    } else {
      await AsyncStorage.setItem(PENDING_FRIEND_TOKEN_KEY, token);
    }
  }, [user, router]);

  const handleUrl = useCallback(async (url: string) => {
    if (lastHandledUrlRef.current === url) return;
    lastHandledUrlRef.current = url;

    // Universal Links — https://soundtracks.app/m/{share_token}
    // Expo Router opens app/m/[token].tsx itself. The token is parked whenever
    // the app might not be able to show it yet: signed out, or a cold start
    // where auth hasn't restored (user is null here even for a signed-in
    // user). The pending-token effect below opens it once the user is in,
    // skipping it if the route already did.
    const universalMomentMatch = url.match(/^https:\/\/(?:www\.)?soundtracks\.app\/m\/([a-zA-Z0-9-]+)/);
    if (universalMomentMatch) {
      if (!user || !profile?.onboardingCompleted) {
        await AsyncStorage.setItem(PENDING_SHARE_TOKEN_KEY, universalMomentMatch[1]);
      }
      return;
    }

    // Universal Links — https://soundtracks.app/friend/{token}
    // The app/friend/[token].tsx route opens it. Park the token only when
    // signed out, so the pending-token effect opens it after sign-in. A
    // signed-in cold start (no user yet) used to park it too, and the effect
    // then opened the friend screen a second time.
    const universalFriendMatch = url.match(/^https:\/\/(?:www\.)?soundtracks\.app\/friend\/([a-zA-Z0-9-]+)/);
    if (universalFriendMatch) {
      await parkIfSignedOut(PENDING_FRIEND_TOKEN_KEY, universalFriendMatch[1]);
      return;
    }

    // Universal Links — https://soundtracks.app/c/{inviteCode}
    // app/+native-intent.tsx routes it to /join (lib/systemPath.ts), so only
    // park the code when signed out, like the friend link above. app/_layout
    // reads and clears it on the redirect to the tabs after sign-in; a code
    // parked on a signed-in cold start was never read and outlived the session.
    const universalAlbumMatch = url.match(/^https:\/\/(?:www\.)?soundtracks\.app\/c\/([a-zA-Z0-9]+)/);
    if (universalAlbumMatch) {
      await parkIfSignedOut(PENDING_INVITE_CODE_KEY, universalAlbumMatch[1]);
      return;
    }

    // Custom scheme — soundtracks://join?inviteCode={code}
    const joinMatch = url.match(/^soundtracks:\/\/join\?inviteCode=([a-zA-Z0-9]+)/);
    if (joinMatch) {
      await handleInviteCode(joinMatch[1]);
      return;
    }

    // Custom scheme — soundtracks://friend?token={token}
    const friendMatch = url.match(/^soundtracks:\/\/friend\?token=([a-zA-Z0-9-]+)/);
    if (friendMatch) {
      await handleFriendToken(friendMatch[1]);
      return;
    }

    // Auth deep link (PKCE). Only handle codes that arrive on the bare scheme —
    // the /confirm route owns https://soundtracks.app/confirm and calls
    // exchangeCodeForSession itself. Handling it here too raced that call on a
    // single-use code, so ~half of email confirmations showed a false "link
    // expired" error. An allowlist also keeps unrelated callbacks (e.g.
    // spotify-callback?code=) from being POSTed to Supabase's token endpoint.
    const isBareSchemeCallback = /^soundtracks(-beta)?:\/\/(\?|$)/.test(url);
    const isAuthCallback = isBareSchemeCallback || /^soundtracks(-beta)?:\/\/confirm\b/.test(url);
    if (isAuthCallback) {
      // A reset link comes back here only in the β build (lib/passwordReset.ts);
      // the exchange and the move to /set-password happen in
      // lib/passwordRecovery.ts and the auth gate. ://confirm also opens the
      // /confirm route, which shows its own failure (the exchange is shared).
      const result = await handleAuthDeepLink(url);
      if (!isBareSchemeCallback || user) return;
      if (result.kind !== "failed" && result.kind !== "link_error") return;
      // A reset link that failed has no screen of its own here: offer a new
      // one. Other failed links (an old sign-up confirmation) stay quiet, as before.
      if (await readPendingReset()) {
        router.push({ pathname: "/(auth)/forgot-password", params: { expired: "1" } });
      }
    }
  }, [handleInviteCode, handleFriendToken, parkIfSignedOut, router, user, profile?.onboardingCompleted]);

  // Clipboard check — deferred deep link fallback for cold installs via web invite/friend/gift pages
  useEffect(() => {
    // The handlers are async and write to AsyncStorage, so returning their
    // promise keeps them inside this chain — otherwise a failed write becomes
    // an unhandled rejection at startup.
    checkClipboardForDeferredLink()
      .then((link) => {
        if (!link) return;
        if (link.kind === "invite") return handleInviteCode(link.value);
        if (link.kind === "friend") return handleFriendToken(link.value);
        return AsyncStorage.setItem(PENDING_SHARE_TOKEN_KEY, link.value);
      })
      .catch((err) => { if (__DEV__) console.warn("[deep-link] clipboard fallback failed:", err); });
  }, [handleInviteCode, handleFriendToken]);

  // After auth + onboarding complete, check for pending friend token
  useEffect(() => {
    if (!user || !profile?.onboardingCompleted) return;
    AsyncStorage.getItem(PENDING_FRIEND_TOKEN_KEY)
      .then((token) => {
        if (!token) return;
        AsyncStorage.removeItem(PENDING_FRIEND_TOKEN_KEY)
          .catch((err) => { if (__DEV__) console.warn("[deep-link] failed to clear pending friend token:", err); });
        setTimeout(() => {
          handleFriendToken(token)
            .catch((err) => { if (__DEV__) console.warn("[deep-link] friend token routing failed:", err); });
        }, 500);
      })
      .catch((err) => { if (__DEV__) console.warn("[deep-link] pending friend token read failed:", err); });
  }, [user?.id, profile?.onboardingCompleted]);

  // After auth + onboarding complete, open a parked share link. Opening one
  // records nothing, so a token that turns out dead or already opened costs
  // nothing. Also clear the pre-v2 pending-gift key (never read).
  useEffect(() => {
    if (!user || !profile?.onboardingCompleted) return;
    AsyncStorage.removeItem(LEGACY_PENDING_GIFT_TOKEN_KEY).catch(() => {});
    AsyncStorage.getItem(PENDING_SHARE_TOKEN_KEY)
      .then((token) => {
        if (!token) return;
        AsyncStorage.removeItem(PENDING_SHARE_TOKEN_KEY)
          .catch((err) => { if (__DEV__) console.warn("[deep-link] failed to clear pending share token:", err); });
        // The delay lets a cold-start route to /m/{token} mount first, so the
        // same link isn't opened twice.
        setTimeout(() => {
          if (wasShareTokenOpened(token)) return;
          router.push({ pathname: "/m/[token]" as any, params: { token } });
        }, 500);
      })
      .catch((err) => { if (__DEV__) console.warn("[deep-link] pending share token read failed:", err); });
  }, [user?.id, profile?.onboardingCompleted]);

  // URI scheme deep links — app already installed
  useEffect(() => {
    Linking.getInitialURL()
      .then((url) => (url ? handleUrl(url) : undefined))
      .catch((err) => { if (__DEV__) console.warn("[deep-link] initial URL handling failed:", err); });

    const subscription = Linking.addEventListener("url", ({ url }) => {
      handleUrl(url)
        .catch((err) => { if (__DEV__) console.warn("[deep-link] URL handling failed:", err); });
    });

    return () => subscription.remove();
  }, [handleUrl]);
}
