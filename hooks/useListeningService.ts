import { useCallback, useEffect, useSyncExternalStore } from "react";
import { usePostHog } from "posthog-react-native";
import { useAuth } from "@/contexts/AuthContext";
import { defaultListeningService, type ListeningService } from "@/lib/listeningService";
import {
  listeningServiceSnapshot,
  loadListeningService,
  saveListeningService,
  subscribeListeningService,
} from "@/lib/listeningServiceStore";

/**
 * What the signed-in person listens on. `service` is never null: before they
 * answer (or while the answer loads) it's the default from their catalog
 * (lib/listeningService.ts defaultListeningService). `loaded` says the stored
 * answer has been read, so a decision that depends on it (asking for Music
 * access) can wait for it.
 */
export function useListeningService() {
  const { user, preferredProvider } = useAuth();
  const posthog = usePostHog();
  const snap = useSyncExternalStore(subscribeListeningService, listeningServiceSnapshot);
  const userId = user?.id;

  useEffect(() => {
    if (userId) void loadListeningService(userId);
  }, [userId]);

  const mine = !!userId && snap.userId === userId;
  const answered = mine ? snap.service : null;
  const service: ListeningService = answered ?? defaultListeningService(preferredProvider);

  const setService = useCallback(
    async (next: ListeningService, where: "onboarding" | "you") => {
      if (!userId) return;
      await saveListeningService(userId, next);
      posthog.capture("listening_service_chosen", { service: next, where, $set: { listening_service: next } });
    },
    [userId, posthog]
  );

  return { service, answered, loaded: mine && snap.loaded, setService };
}
