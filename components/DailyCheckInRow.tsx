import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Linking, StyleSheet, Switch, Text, View } from "react-native";
import type { DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { DatePicker } from "@/components/DatePicker";
import * as Haptics from "expo-haptics";
import { notificationAccess } from "@/lib/permissions";
import { useOnForeground } from "@/lib/appFocus";
import { usePostHog } from "posthog-react-native";
import { ListRow } from "@/components/ListRow";
import { BottomSheet } from "@/components/BottomSheet";
import { Button } from "@/components/Button";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import {
  CheckInSettings,
  DEFAULT_CHECK_IN,
  describeDays,
  formatCheckInTime,
  readCheckInSettings,
  setCheckIn,
} from "@/lib/dailyCheckIn";
import { SYSTEM_SETTINGS } from "@/lib/platformCopy";

interface Props {
  userId: string;
  last?: boolean;
}

/** Monday first; 0 = Sunday as in Date.getDay(). */
const WEEK = [
  { day: 1, name: "Monday" },
  { day: 2, name: "Tuesday" },
  { day: 3, name: "Wednesday" },
  { day: 4, name: "Thursday" },
  { day: 5, name: "Friday" },
  { day: 6, name: "Saturday" },
  { day: 0, name: "Sunday" },
];

/**
 * Settings → Notifications: the daily check-in switch, its time and its
 * days. Tapping the row (when on) opens a time picker; "Days" below it opens
 * a quick pick of weekdays, like Repeat in the Clock app (at least one).
 */
export function DailyCheckInRow({ userId, last }: Props) {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const posthog = usePostHog();
  const [settings, setSettings] = useState<CheckInSettings>(DEFAULT_CHECK_IN);
  const [busy, setBusy] = useState(false);
  const [denied, setDenied] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [daysOpen, setDaysOpen] = useState(false);
  const [draft, setDraft] = useState(new Date());
  // The settings as last asked for, ahead of what's on screen: quick taps
  // build on each other instead of on a render that hasn't happened yet.
  const intended = useRef<CheckInSettings>(DEFAULT_CHECK_IN);
  // Bumped by every change; only the newest change's result is shown, and
  // the first read doesn't land on top of a change already made.
  const latest = useRef(0);

  useEffect(() => {
    let cancelled = false;
    const seq = latest.current;
    void readCheckInSettings(userId).then((s) => {
      if (cancelled || seq !== latest.current) return;
      intended.current = s;
      setSettings(s);
    });
    return () => {
      cancelled = true;
    };
  }, [userId]);

  // Back from iOS Settings with notifications allowed: drop the warning.
  useOnForeground(() => {
    if (!denied) return;
    notificationAccess()
      .then((access) => {
        if (access === "granted") setDenied(false);
      })
      .catch(() => {});
  });

  const apply = useCallback(
    async (next: CheckInSettings) => {
      const seq = ++latest.current;
      intended.current = next;
      setBusy(true);
      // setCheckIn applies changes one at a time, in order (lib/dailyCheckIn.ts).
      const result = await setCheckIn(userId, next);
      if (seq !== latest.current) return; // a newer change is on its way
      intended.current = result.settings;
      setSettings(result.settings);
      setDenied(result.permission === "denied");
      setBusy(false);
      posthog?.capture("daily_checkin_changed", {
        enabled: result.settings.enabled,
        hour: result.settings.hour,
        minute: result.settings.minute,
        source: "settings",
      });
    },
    [userId, posthog]
  );

  const toggle = (on: boolean) => {
    Haptics.selectionAsync();
    void apply({ ...intended.current, enabled: on });
  };

  const openPicker = () => {
    setDraft(new Date(2000, 0, 1, settings.hour, settings.minute));
    setPickerOpen(true);
  };

  const saveTime = () => {
    setPickerOpen(false);
    void apply({ ...intended.current, enabled: true, hour: draft.getHours(), minute: draft.getMinutes() });
  };

  const toggleDay = (day: number) => {
    const base = intended.current;
    const on = base.days.includes(day);
    if (on && base.days.length === 1) return; // keep at least one
    Haptics.selectionAsync();
    const days = on ? base.days.filter((d) => d !== day) : [...base.days, day].sort((a, b) => a - b);
    setSettings({ ...base, days }); // moves on tap; apply() confirms
    void apply({ ...base, days });
  };

  const when = describeDays(settings.days);
  const subtitle = denied
    ? `Notifications are off for Soundtracks in ${SYSTEM_SETTINGS}.`
    : settings.enabled
      ? `At ${formatCheckInTime(settings.hour, settings.minute)}, unless you've already saved one`
      : "One question: what song did you listen to today?";
  const showDays = settings.enabled && !denied;

  return (
    <>
      <ListRow
        label="Daily check-in"
        subtitle={subtitle}
        subtitleLines={3}
        last={last && !denied && !showDays}
        onPress={settings.enabled ? openPicker : undefined}
        accessibilityHint={settings.enabled ? "Change the time" : undefined}
        trailing={
          <Switch
            value={settings.enabled}
            onValueChange={toggle}
            disabled={busy}
            trackColor={{ false: theme.colors.border, true: theme.colors.switchOn }}
            ios_backgroundColor={theme.colors.border}
            accessibilityLabel="Daily check-in"
          />
        }
      />
      {showDays ? (
        <ListRow
          label="Days"
          detail={when}
          onPress={() => setDaysOpen(true)}
          last={last}
        />
      ) : null}
      {denied ? (
        <ListRow
          label={`Open ${SYSTEM_SETTINGS}`}
          icon="notifications-off-outline"
          onPress={() => Linking.openSettings()}
          last={last}
        />
      ) : null}

      <BottomSheet visible={daysOpen} onClose={() => setDaysOpen(false)} title="Check-in days">
        <View style={styles.daysBody}>
          {WEEK.map(({ day, name }, i) => {
            const selected = settings.days.includes(day);
            return (
              <ListRow
                key={day}
                label={name}
                accessory="check"
                selected={selected}
                onPress={() => toggleDay(day)}
                disabled={selected && settings.days.length === 1}
                last={i === WEEK.length - 1}
              />
            );
          })}
        </View>
      </BottomSheet>

      <BottomSheet
        visible={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="Check-in time"
        headerAction="none"
      >
        <View style={styles.sheetBody}>
          <Text style={styles.note}>When to ask what you listened to today.</Text>
          <DatePicker
            value={draft}
            mode="time"
            display="spinner"
            minuteInterval={5}
            onChange={(_e: DateTimePickerEvent, d?: Date) => {
              if (d) setDraft(d);
            }}
            themeVariant={theme.isDark ? "dark" : "light"}
            textColor={theme.colors.text}
          />
          <Button label={`Remind me at ${formatCheckInTime(draft.getHours(), draft.getMinutes())}`} onPress={saveTime} />
        </View>
      </BottomSheet>
    </>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    daysBody: {
      paddingHorizontal: theme.spacing.xl,
      paddingBottom: theme.spacing.sm,
    },
    sheetBody: {
      paddingHorizontal: theme.spacing.xl,
      paddingBottom: theme.spacing.sm,
      gap: theme.spacing.md,
    },
    note: {
      ...theme.typography.body,
      fontSize: theme.fontSize.callout,
      color: theme.colors.textSecondary,
    },
  });
}
