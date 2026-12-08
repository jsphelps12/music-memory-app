import PostHog from "posthog-react-native";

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
  // get stuck in their first minutes. Everything a person could have written
  // or picked is hidden: all text (in React Native this masks every text
  // view, not only inputs), every image (photos, artwork, avatars), and the
  // system pickers. What's left is the layout, taps and screens. No console
  // logs and no network log: request URLs carry search terms. Recording only
  // starts when it's on in the PostHog project (Settings → Session replay).
  enableSessionReplay: true,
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
posthog.register({ app_env: process.env.EXPO_PUBLIC_APP_ENV ?? "production" });
