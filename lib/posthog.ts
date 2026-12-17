import PostHog from "posthog-react-native";
import { analyticsIdentityAction } from "@/lib/analyticsIdentity";

const apiKey = process.env.EXPO_PUBLIC_POSTHOG_API_KEY;
const host = process.env.EXPO_PUBLIC_POSTHOG_HOST || "https://us.i.posthog.com";
const isConfigured = Boolean(apiKey);

export const posthog = new PostHog(apiKey || "placeholder_key", {
  host,
  disabled: !isConfigured,
  captureAppLifecycleEvents: true,
  flushAt: 20,
  flushInterval: 10000,
  // Screen recordings (1.5, @posthog/react-native-plugin): to see where people
  // get stuck. Off unless the person turns on Settings → Privacy → "Share
  // screen recordings" (components/ReplayController.tsx starts and stops the
  // recorder; it also pauses behind the app lock). Everything a person could
  // have written or picked is hidden: all text (in React Native this masks
  // every text view, not only inputs), every image (photos, artwork,
  // avatars) and the system pickers. Maps and Photos videos aren't views the
  // SDK masks, so those screens wrap them in PostHogMaskView. No console
  // logs and no network log: request URLs carry search terms. Recording
  // also needs "Record user sessions" on in the PostHog project.
  enableSessionReplay: false,
  // The native SDK would otherwise register the phone's push token with
  // PostHog and count notification taps itself; the app already logs its own
  // notification_opened, and push tokens stay with Expo.
  capturePushNotificationSubscriptions: false,
  capturePushNotificationOpened: false,
  sessionReplayConfig: {
    maskAllTextInputs: true,
    maskAllImages: true,
    maskAllSandboxedViews: true,
    captureLog: false,
    captureNetworkTelemetry: false,
    throttleDelayMs: 1000,
  },
});

// Both app variants share one PostHog project, so without this beta-tester
// events are indistinguishable from real user events. Registered as a super
// property, so it rides along on every event for filtering/breakdowns.
// reset() clears super properties, so every reset goes through
// syncAnalyticsIdentity below, which registers it again.
function registerAppEnv() {
  posthog.register({ app_env: process.env.EXPO_PUBLIC_APP_ENV ?? "production" });
}
registerAppEnv();

/**
 * Line PostHog's identity up with who is signed in (null: nobody), resetting
 * only when it holds a different identified person (lib/analyticsIdentity.ts).
 * Never call posthog.reset() directly: it would split an anonymous visitor in
 * two and drop app_env. Waits for PostHog's storage, whose ids read as empty
 * until it has loaded.
 */
export async function syncAnalyticsIdentity(nextUserId: string | null): Promise<void> {
  await posthog.ready();
  const action = analyticsIdentityAction(posthog.getDistinctId(), posthog.getAnonymousId(), nextUserId);
  if (action === "reset") {
    posthog.reset();
    registerAppEnv();
  }
}
