import { useEffect, useState, useSyncExternalStore } from "react";
import { Switch } from "react-native";
import { ListRow } from "@/components/ListRow";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import {
  loadReplayConsent,
  replayConsentSnapshot,
  saveReplayConsent,
  subscribeReplayConsent,
} from "@/lib/replayConsent";

const LABEL = "Share screen recordings";

/**
 * Settings → Privacy (1.5). Off unless turned on. With it on, PostHog records
 * the screens this person uses so we can see where Soundtracks is confusing;
 * every word, photo, cover, map and video is hidden in the recording.
 */
export function ReplayConsentRow({ last = false }: { last?: boolean }) {
  const theme = useTheme();
  const { user } = useAuth();
  const userId = user?.id;
  const consent = useSyncExternalStore(subscribeReplayConsent, replayConsentSnapshot);
  const [message, setMessage] = useState<string | null>(null);
  const ready = !!userId && consent.loaded && consent.userId === userId;

  useEffect(() => {
    if (userId) void loadReplayConsent(userId);
  }, [userId]);

  const toggle = async (value: boolean) => {
    if (!userId) return;
    setMessage(null);
    try {
      await saveReplayConsent(userId, value);
    } catch {
      setMessage("Couldn't save that. Try again.");
    }
  };

  const subtitle =
    message ??
    (ready && consent.optedIn
      ? "On. Soundtracks records the screens you use, with your words, photos, covers, maps and videos hidden."
      : "Lets us see where Soundtracks is confusing. Your words, photos, covers, maps and videos are always hidden.");

  return (
    <ListRow
      label={LABEL}
      subtitle={subtitle}
      subtitleLines={3}
      last={last}
      trailing={
        <Switch
          value={ready && consent.optedIn}
          onValueChange={toggle}
          disabled={!ready}
          trackColor={{ false: theme.colors.border, true: theme.colors.switchOn }}
          ios_backgroundColor={theme.colors.border}
          accessibilityLabel={LABEL}
        />
      }
    />
  );
}
