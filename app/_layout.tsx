import "../wdyr";
import * as Sentry from "@sentry/react-native";
import * as Updates from "expo-updates";
import { isSimulatorBundle, updateTags } from "@/lib/sentryTags";
import { hermesInternalFramesIntegration } from "@/lib/sentryFrames";
import { Paths } from "expo-file-system";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { KeyboardProvider } from "react-native-keyboard-controller";
import {
  DarkTheme,
  DefaultTheme,
  ErrorBoundary as RouterErrorBoundary,
  ThemeProvider,
  type ErrorBoundaryProps,
} from "expo-router";
import { useFonts } from "expo-font";
import {
  DMSerifDisplay_400Regular,
  DMSerifDisplay_400Regular_Italic,
} from "@expo-google-fonts/dm-serif-display";
import {
  DMSans_400Regular,
  DMSans_500Medium,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";
import { Newsreader_400Regular, Newsreader_500Medium } from "@expo-google-fonts/newsreader";
import { Stack, useRouter, useSegments, usePathname, useGlobalSearchParams } from "expo-router";
import { screenEvent } from "@/lib/screenEvent";
import * as SplashScreen from "expo-splash-screen";
import { resolveAuthRoute, ROUTE_TABS } from "@/lib/authRouting";
import { useRecoveryState } from "@/hooks/useRecoveryState";
import { markStartup, reportStartup } from "@/lib/perf";
import { useEffect, useRef, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useOnForeground, wireQueryFocus } from "@/lib/appFocus";
import { wireLibraryCache } from "@/lib/libraryCache";
import { refreshCheckIns } from "@/lib/dailyCheckIn";
import { refreshLastWeekReady } from "@/lib/lastWeekReady";
import { startOutboxFlushing } from "@/lib/outboxFlush";
import { handleOutboxSaved } from "@/lib/outboxSaved";
import { PostHogProvider } from "posthog-react-native";
import { posthog } from "@/lib/posthog";
import { View, ActivityIndicator } from "react-native";
import { StatusBar } from "expo-status-bar";
import { useHeroStatusBarLight } from "@/lib/heroStatusBar";
import AsyncStorage from "@react-native-async-storage/async-storage";
import "react-native-reanimated";
import * as Notifications from "expo-notifications";

import { ShareIntentProvider } from "expo-share-intent";

import { useColorScheme } from "@/components/useColorScheme";
import { darkColors, getTheme, lightColors } from "@/constants/theme";
import { ConfirmSheetHost } from "@/components/ConfirmSheet";
import { UpdateRequiredScreen } from "@/components/UpdateRequiredScreen";
import { checkUpdateRequired } from "@/lib/minBuildGate";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import { PlayerProvider } from "@/contexts/PlayerContext";
import { AppLockProvider } from "@/contexts/AppLockContext";
import { ReplayController } from "@/components/ReplayController";
import { useDeepLinkHandler, PENDING_INVITE_CODE_KEY } from "@/hooks/useDeepLinkHandler";
import { useShareIntentHandler } from "@/hooks/useShareIntentHandler";
import { useOtaUpdate } from "@/hooks/useOtaUpdate";
import { registerForPushNotifications } from "@/lib/notifications";

import { goHome } from "@/lib/goHome";
const HAS_LAUNCHED_KEY = "has_launched";

// Notification taps already routed in this process (request identifiers).
const handledNotificationIds = new Set<string>();

// A screen that throws while rendering is caught here, and React Native hands
// caught errors to its own native reporter, never to Sentry's global handler
// or the Sentry.wrap boundary further out. Report it, then show the stock
// expo-router fallback.
export function ErrorBoundary(props: ErrorBoundaryProps) {
  const { error } = props;
  useEffect(() => {
    Sentry.captureException(error, { tags: { area: "error_boundary" } });
  }, [error]);
  return <RouterErrorBoundary {...props} />;
}

function runningInSimulator(): boolean {
  try {
    return isSimulatorBundle(Paths.bundle.uri);
  } catch {
    return false;
  }
}

// __DEV__ guard: without it, every local `expo run:ios` (including agent
// worktree runs) reports into Sentry tagged environment "production" (the
// APP_ENV fallback below), polluting real crash data with dev-machine noise.
// Release builds in the Simulator (Mac preview builds, E2E) are skipped too:
// their hangs come from Mac sleep/wake and simulator stalls, not real phones.
if (!__DEV__ && !runningInSimulator()) {
  Sentry.init({
    dsn: process.env.EXPO_PUBLIC_SENTRY_DSN,
    debug: false,
    environment: process.env.EXPO_PUBLIC_APP_ENV ?? "production",
    tracesSampleRate: 0.1,   // capture 10% of transactions for performance monitoring
    enableAutoSessionTracking: true,
    sessionTrackingIntervalMillis: 30_000,
    // Ahead of the defaults: it must see Hermes's built-in frames before
    // RewriteFrames renames them to main.jsbundle (lib/sentryFrames.ts).
    integrations: (defaults) => [hermesInternalFramesIntegration(), ...defaults],
  });
  // Which bundle is running (an OTA id, or "embedded"), so an error can be
  // traced to one update. Reading the constants never needs the network; the
  // catch covers a build without the expo-updates native module.
  try {
    Sentry.setTags(updateTags(Updates));
  } catch {
    Sentry.setTags(updateTags(null));
  }
}

export const unstable_settings = {
  anchor: "(tabs)",
};

SplashScreen.preventAutoHideAsync();
// Fade out of the launch screen instead of cutting, so a cold launch (from a
// widget, a push, a share) eases into wherever the app lands.
SplashScreen.setOptions({ duration: 250, fade: true });

// Returning from the background counts as focus, so stale queries on mounted
// screens refetch (lib/appFocus.ts). Must run before the client is used.
wireQueryFocus();
// The shared Apple Music library copy is dropped after a long time away.
wireLibraryCache();

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 2 * 60 * 1000,
      retry: 1,
    },
  },
});

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

function AuthGate({ children }: { children: React.ReactNode }) {
  const { session, loading, profile, profileReady, profileError } = useAuth();
  const segments = useSegments();
  const router = useRouter();
  const colorScheme = useColorScheme();
  // An emailed link being exchanged, or a password reset to finish.
  const recovery = useRecoveryState();
  const [hasLaunched, setHasLaunched] = useState<boolean | null>(null);

  // Escape hatch for the blocking overlay. Every wait below is individually
  // bounded, but a bug or a pathological network shouldn't be able to leave the
  // user staring at a featureless rectangle forever — after this we render
  // whatever we have and let the screens show their own loading/error states.
  const [overlayExpired, setOverlayExpired] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setOverlayExpired(true), 12_000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    AsyncStorage.getItem(HAS_LAUNCHED_KEY)
      .then((launched) => setHasLaunched(launched === "true"))
      // A rejected read (corrupt storage, disk pressure on first launch) used to
      // leave hasLaunched === null forever, which pinned the overlay up and
      // blocked all routing. Treat failure as "not launched before".
      .catch(() => setHasLaunched(false));
  }, []);

  // The routing decision itself is the pure, tested resolveAuthRoute
  // (lib/authRouting.ts). This effect only carries out its side effects.
  const route = resolveAuthRoute({
    session,
    loading,
    profileReady,
    profileError,
    onboardingCompleted: profile?.onboardingCompleted,
    hasLaunched,
    segments,
    recovery,
  });

  useEffect(() => {
    if (route.showOverlay) return;

    if (route.writeHasLaunched) {
      AsyncStorage.setItem(HAS_LAUNCHED_KEY, "true");
      setHasLaunched(true);
    }
    if (!route.redirect) return;

    // Every gate redirect is an account boundary (signed out, signed in,
    // onboarding done), so start it from a stack holding one screen, the way
    // a cold launch does. Without this, signing out from Settings left the
    // old tab navigator mounted under the sign-in screen, and signing back in
    // stacked a second one on top whose Journal never mounted: a blank
    // Journal until relaunch (2026-11-19, .maestro/switch-account.yaml).
    if (router.canDismiss()) router.dismissAll();

    if (route.redirect === ROUTE_TABS && session && segments[0] === "(auth)") {
      // An existing user signing in from the auth group already has moments:
      // don't show them the first-moment celebration. (Not when arriving from
      // onboarding: a new user should see it after their first moment.)
      AsyncStorage.getItem(`first_moment_saved_${session.user.id}`).then((v) => {
        if (!v) AsyncStorage.setItem(`first_moment_saved_${session.user.id}`, "true");
      });
    }

    if (route.redirect === ROUTE_TABS) {
      // The .catch matters: this read gates the navigation below, so a
      // rejected read used to leave a signed-in user stuck on the auth screen
      // with no retry.
      AsyncStorage.getItem(PENDING_INVITE_CODE_KEY)
        .then((code) => {
          AsyncStorage.removeItem(PENDING_INVITE_CODE_KEY).catch(() => {});
          router.replace("/(tabs)"); // design-lint-ignore: the auth gate dismisses to one screen first
          if (code) {
            setTimeout(() => router.push({ pathname: "/join" as any, params: { inviteCode: code } }), 300);
          }
        })
        .catch(() => router.replace("/(tabs)")); // design-lint-ignore: the auth gate dismisses to one screen first
      return;
    }

    router.replace(route.redirect as any);
  }, [route.redirect, route.showOverlay, route.writeHasLaunched, session, segments, router]);

  // Keep children always mounted so the navigation Stack is never torn down.
  // An opaque overlay covers everything during the loading window, preventing
  // any flash of the wrong screen (e.g. welcome) before routing resolves.
  const isBlocking = !overlayExpired && route.showOverlay;
  const bg = colorScheme === "dark" ? darkColors.background : lightColors.background;

  // One continuous launch: the native launch screen stays up until we know
  // where we're going (auth resolved, profile ready, route chosen), then fades
  // straight into it. It used to hide when fonts loaded, which put a blank
  // spinner screen between the logo and the first real screen on every cold
  // start. The overlay below stays as the cover once the 12s escape hatch or
  // a slow profile fetch is involved.
  useEffect(() => {
    if (isBlocking) return;
    markStartup("gate_resolved");
    // A frame for the routed screen to paint before the launch screen lifts.
    const id = requestAnimationFrame(() => {
      SplashScreen.hideAsync().catch(() => {});
      reportStartup((event, props) => posthog.capture(event, props), {
        signed_in: !!session,
        entry: segments[0] ?? null,
        overlay_expired: overlayExpired,
      });
    });
    return () => cancelAnimationFrame(id);
    // Startup reports once; the latest session/segments at that moment are what we want.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isBlocking]);

  return (
    <>
      {children}
      {isBlocking && (
        <View
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            backgroundColor: bg,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* The splash hides as soon as fonts load, so without this the user
              stares at a featureless rectangle while auth resolves and assumes
              the app is broken. */}
          <ActivityIndicator color={getTheme(colorScheme).colors.textSecondary} />
        </View>
      )}
    </>
  );
}

function RootLayout() {
  const [loaded, error] = useFonts({
    SpaceMono: require("../assets/fonts/SpaceMono-Regular.ttf"),
    DMSerifDisplay_400Regular,
    DMSerifDisplay_400Regular_Italic,
    DMSans_400Regular,
    DMSans_500Medium,
    DMSans_600SemiBold,
    DMSans_700Bold,
    Newsreader_400Regular,
    Newsreader_500Medium,
  });

  useEffect(() => {
    if (error) throw error;
  }, [error]);

  useEffect(() => {
    if (loaded) markStartup("fonts_loaded");
  }, [loaded]);

  // The providers mount before the fonts finish loading, so session restore,
  // the profile cache read and the timeline prefetch (all started by
  // AuthProvider) overlap the font load instead of waiting for it. Only the
  // UI waits; the launch screen stays up until AuthGate resolves anyway.
  return (
    <QueryClientProvider client={queryClient}>
    <GestureHandlerRootView style={{ flex: 1 }}>
      <KeyboardProvider>
      <PostHogProvider client={posthog} autocapture={{ captureScreens: false, captureTouches: false }}>
        <ShareIntentProvider>
          <AuthProvider>
            <PlayerProvider>
              <AppLockProvider fontsLoaded={loaded}>
                {/* Screen recordings: only with consent, never behind the lock. */}
                <ReplayController />
                {loaded ? <RootLayoutNav /> : null}
              </AppLockProvider>
            </PlayerProvider>
          </AuthProvider>
        </ShareIntentProvider>
      </PostHogProvider>
      </KeyboardProvider>
    </GestureHandlerRootView>
    </QueryClientProvider>
  );
}

export default Sentry.wrap(RootLayout);

function RootLayoutNav() {
  const colorScheme = useColorScheme();
  const heroStatusBarLight = useHeroStatusBarLight();
  const router = useRouter();
  const { user, profile } = useAuth();
  useDeepLinkHandler();
  useShareIntentHandler();
  useOtaUpdate();

  // Daily check-in: re-plan the next two weeks of reminders on sign-in and
  // on returns to the app (at most hourly unless the day, settings or
  // permission changed), so a day you already logged gets none, and a long
  // absence lets them run out (lib/dailyCheckIn.ts).
  useEffect(() => {
    if (user?.id) void refreshCheckIns(user.id);
  }, [user?.id]);

  // Offline saves (lib/outboxFlush.ts): moments capture couldn't save go up
  // while this user is signed in (now, back online, back in the foreground,
  // when a retry wait runs out). Stops on sign-out or a change of account.
  useEffect(() => {
    const userId = user?.id;
    if (!userId) return;
    return startOutboxFlushing(userId, (result, item) => handleOutboxSaved(queryClient, userId, result, item));
  }, [user?.id]);
  useOnForeground(() => {
    if (user?.id) void refreshCheckIns(user.id);
    // "Last week is ready" (lib/lastWeekReady.ts): throttled to every 6 hours.
    if (user?.id) void refreshLastWeekReady(profile);
  });
  const lastWeekPrefs = profile ? `${profile.notifLastWeek}:${profile.notifFrequency}` : null;
  useEffect(() => {
    if (user?.id && lastWeekPrefs) void refreshLastWeekReady(profile);
    // Re-plan when the account or its two settings change, not on every profile edit.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.id, lastWeekPrefs]);

  // Min-build gate (build 23): one launch check; fail-open, so the app renders
  // normally unless the server positively says this binary is below the floor.
  const [updateRequired, setUpdateRequired] = useState(false);
  useEffect(() => {
    checkUpdateRequired().then(setUpdateRequired).catch(() => {});
  }, []);

  // Screen views name the route's pattern (/friend/[token]), never the path or
  // its params, which carry link tokens, file paths and names (lib/screenEvent.ts).
  const pathname = usePathname();
  const params = useGlobalSearchParams();
  const routeSegments = useSegments();
  const previousPathname = useRef<string | undefined>(undefined);
  const previousScreen = useRef<string | null>(null);

  useEffect(() => {
    if (previousPathname.current !== pathname) {
      const { name, properties } = screenEvent(routeSegments, params);
      posthog.screen(name, { previous_screen: previousScreen.current, ...properties });
      previousPathname.current = pathname;
      previousScreen.current = name;
    }
  }, [pathname, params, routeSegments]);

  useEffect(() => {
    if (!user || !profile?.onboardingCompleted) return;
    // Register on every launch when permission is already granted, so a token
    // that changed, or permission turned on later in iOS Settings, always
    // reaches the profile. Only ASKING is gated on the first-moment flag: for
    // brand-new users the celebration screen owns the permission request, so
    // the iOS dialog appears in context, not immediately after onboarding.
    AsyncStorage.getItem(`first_moment_saved_${user.id}`).then((saved) => {
      registerForPushNotifications(user.id, { mayAsk: !!saved }).catch((err) => {
        Sentry.captureException(err);
        if (__DEV__) console.warn("[push-notifications] registration failed:", err);
      });
    });

    function handleNotificationData(data: Record<string, any> | undefined) {
      if (!data) return;
      if (data.type === "people") {
        // friend_added (Sharing v2): someone opened your friend link
        router.push("/friends-list" as any);
      } else if (data.type === "last_week") {
        // "Last week is ready" (local, Sunday 6pm)
        router.push("/last-week");
      } else if (data.type === "memory" && data.momentId) {
        // On this day that plays: the memory card, song already going
        router.push(`/memory/${data.momentId}?source=push`);
      } else if (data.type === "shared_moment" && data.momentId) {
        // share_received (Sharing v2): straight to the moment
        router.push(`/moment/${data.momentId}`);
      } else if (data.type === "album_invite") {
        // A friend invited you to an album: the invite waits at the top of
        // Albums → Shared. navigate switches to the tab; the lists may be
        // cached from before the invite, so refetch them.
        void queryClient.invalidateQueries({ queryKey: ["collectionsScreen"] });
        void queryClient.invalidateQueries({ queryKey: ["collectionsBadge"] });
        router.navigate("/albums");
      } else if (data.type === "friends") {
        // Legacy pushes from pre-v2 binaries: the old Friends tab became
        // Albums, a tab again since 2026-11-20. navigate, not push: it
        // switches to the tab instead of stacking a second set of tabs.
        router.navigate("/albums");
      } else if (data.momentId) {
        router.push(`/moment/${data.momentId}`);
      } else if (data.type === "create") {
        // The source rides along for the capture_opened event (e.g. the
        // daily check-in); capture fills in what's playing as usual.
        router.push(typeof data.source === "string" ? `/create?source=${data.source}` : "/create");
      } else if (data.type === "tabs") {
        goHome(router);
      }
    }

    // getLastNotificationResponseAsync keeps returning the same tap for the
    // whole process, and this effect re-runs on sign-in/out and onboarding
    // changes, so each tap is handled once (and never for the next account).
    function handleResponseOnce(response: Notifications.NotificationResponse) {
      const id = response.notification.request.identifier;
      if (handledNotificationIds.has(id)) return;
      handledNotificationIds.add(id);
      const data = response.notification.request.content.data as Record<string, any> | undefined;
      // Which kind of push brought someone in: its type and source only,
      // never its text (pushes, and analytics, never carry a person's words).
      posthog.capture("notification_opened", {
        type: typeof data?.type === "string" ? data.type : null,
        source: typeof data?.source === "string" ? data.source : null,
      });
      handleNotificationData(data);
    }

    // Handle tap when app was cold-launched from a notification.
    // Delay to let AuthGate finish routing to /(tabs) before we push on top.
    let coldStartTimer: ReturnType<typeof setTimeout> | null = null;
    let cancelled = false;
    Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response || cancelled) return;
        coldStartTimer = setTimeout(() => handleResponseOnce(response), 600);
      })
      .catch(() => {});

    // Handle tap when app is foregrounded or backgrounded
    const sub = Notifications.addNotificationResponseReceivedListener(handleResponseOnce);
    return () => {
      cancelled = true;
      if (coldStartTimer) clearTimeout(coldStartTimer);
      sub.remove();
    };
  }, [user?.id, profile?.onboardingCompleted]);

  if (updateRequired) {
    return (
      <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
        <StatusBar style="auto" />
        <UpdateRequiredScreen />
      </ThemeProvider>
    );
  }

  return (
    <ThemeProvider value={colorScheme === "dark" ? DarkTheme : DefaultTheme}>
      <StatusBar style="auto" />
      <AuthGate>
        <Stack
          screenOptions={{
            contentStyle: { backgroundColor: colorScheme === "dark" ? darkColors.background : lightColors.background },
            // A moment's photo hero is a transparentModal over these screens;
            // iOS takes its status bar from them (lib/heroStatusBar.ts).
            ...(heroStatusBarLight ? { statusBarStyle: "light" as const } : {}),
          }}
        >
          <Stack.Screen name="(auth)" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="celebration" options={{ headerShown: false, gestureEnabled: false }} />
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="+not-found" options={{ headerShown: false }} />
          <Stack.Screen
            name="create"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="song-search"
            // fullScreenModal, not "modal": pageSheet-style cards that cover
            // most of the parent screen are banned (see CLAUDE.md conventions)
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="moment/[id]"
            options={{
              headerShown: false,
              presentation: "transparentModal",
              animation: "none",
              contentStyle: { backgroundColor: "transparent" },
            }}
          />
          <Stack.Screen
            name="moment/edit/[id]"
            // Full screen, not pushed: it opens from the moment overlay (a
            // transparentModal), where a push renders as a page-sheet card.
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="artist"
            // Full screen, not pushed: it opens from the moment overlay (a
            // transparentModal), and iOS presents anything pushed over a
            // modal as a page-sheet card, which CLAUDE.md bans. Back is the
            // ScreenHeader chevron.
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="song"
            // Full screen, not pushed: it opens from the moment overlay (a
            // transparentModal), and iOS presents anything pushed over a
            // modal as a page-sheet card, which CLAUDE.md bans. Back is the
            // ScreenHeader chevron.
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="album"
            // Full screen, not pushed: it opens from the moment overlay (a
            // transparentModal), and iOS presents anything pushed over a
            // modal as a page-sheet card, which CLAUDE.md bans. Back is the
            // ScreenHeader chevron.
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="year-colour/[year]"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="share-card"
            // fullScreenModal: it opens from the moment overlay (a transparentModal), where a card push renders as a page sheet.
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="help"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="profile-edit"
            // Pushed, not presented (design sweep, 2026-11): you drill into it
            // from You/Settings, so it gets the back chevron and edge swipe.
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="join"
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="friends-list"
            // Pushed, not presented (design sweep, 2026-11): you drill into it
            // from You/Settings, so it gets the back chevron and edge swipe.
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="friend/[token]"
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="m/[token]"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="album/[id]"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="you"
            // Pushed from the avatar on the Journal header (2026-11-20), so
            // it gets the back chevron and edge swipe.
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="insights"
            // Pushed from You's Insights preview; draws its own ScreenHeader.
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="shared"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="settings"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="notification-settings"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="set-password"
            // A screen: pushed from Settings (Change password), or the one the
            // auth gate opens after a password-reset link. Swipe-back only
            // from Settings; after a reset there's nothing under it to go to.
            options={{ headerShown: false }}
          />
          <Stack.Screen
            // Pushed, not presented: capture stacks on top and comes back here.
            name="last-week"
            options={{ headerShown: false }}
          />
          <Stack.Screen name="from-before" options={{ headerShown: false }} />
          <Stack.Screen
            name="write"
            options={{ headerShown: false, presentation: "fullScreenModal" }}
          />
          <Stack.Screen
            name="browse"
            options={{ headerShown: false }}
          />
          <Stack.Screen
            name="memory/[id]"
            // On this day that plays: an experience you enter and leave, full
            // screen and always night, like Year in review. Night: a white
            // status bar even when the app is light.
            options={{ headerShown: false, presentation: "fullScreenModal", statusBarStyle: "light" }}
          />
          <Stack.Screen
            name="year/[year]"
            // An experience you enter and leave (Year in review): full screen
            // with its own close, always night (white status bar).
            options={{ headerShown: false, presentation: "fullScreenModal", statusBarStyle: "light" }}
          />
          <Stack.Screen
            name="moments-map"
            // Edge swipe only (the native default), so map pans keep working.
            options={{ headerShown: false }}
          />
        </Stack>
      </AuthGate>
      {/* One host for every confirmSheet() call — renders above open sheets */}
      <ConfirmSheetHost />
    </ThemeProvider>
  );
}
