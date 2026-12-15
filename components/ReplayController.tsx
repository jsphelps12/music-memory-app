import { useEffect, useRef, useSyncExternalStore } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useAppLock } from "@/contexts/AppLockContext";
import { posthog } from "@/lib/posthog";
import {
  loadReplayConsent,
  replayConsentSnapshot,
  shouldRecord,
  subscribeReplayConsent,
} from "@/lib/replayConsent";

/**
 * Starts screen recording only for someone who turned it on in Settings, and
 * stops it on sign-out, when they turn it off, and while the app lock's cover
 * is up. Renders nothing; mounted once inside AppLockProvider.
 */
export function ReplayController() {
  const { user } = useAuth();
  const userId = user?.id ?? null;
  const { coverUp } = useAppLock();
  const consent = useSyncExternalStore(subscribeReplayConsent, replayConsentSnapshot);
  const recording = useRef(false);

  useEffect(() => {
    if (userId) void loadReplayConsent(userId);
  }, [userId]);

  const want = shouldRecord({ userId, consent, coverUp });

  useEffect(() => {
    if (want === recording.current) return;
    recording.current = want;
    if (want) void posthog.startSessionRecording().catch(() => {});
    else void posthog.stopSessionRecording().catch(() => {});
  }, [want]);

  return null;
}
