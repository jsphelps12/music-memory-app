import DateTimePicker, {
  DateTimePickerAndroid,
  type DateTimePickerEvent,
  type IOSNativeProps,
} from "@react-native-community/datetimepicker";
import { Platform } from "react-native";
import { ListRow } from "@/components/ListRow";
import { useTheme } from "@/hooks/useTheme";
import { dayMedium, formatDate } from "@/lib/formatDate";

type Props = IOSNativeProps & {
  mode: "date" | "time";
  onChange: (event: DateTimePickerEvent, date?: Date) => void;
};

/**
 * The system date or time picker. On iOS it is DateTimePicker with the props
 * as given (inline, compact, spinner). On Android that component draws
 * nothing and opens the system dialog as soon as it mounts (and again on a
 * re-render), so there it's a row showing the value that opens the dialog
 * when tapped; onChange runs only when a value is set, never on a dismiss.
 */
export function DatePicker(props: Props) {
  if (Platform.OS === "ios") return <DateTimePicker {...props} />;
  return <AndroidDateRow {...props} />;
}

/**
 * The dialog's Cancel/OK take ink instead of the system teal. Its header and
 * the selected day follow the native theme's colorAccent, which JS can't set.
 */
function AndroidDateRow(props: Props) {
  const theme = useTheme();
  const { value, mode, onChange, maximumDate, minimumDate, minuteInterval, testID } = props;
  const open = () =>
    DateTimePickerAndroid.open({
      value,
      mode,
      maximumDate,
      minimumDate,
      minuteInterval,
      positiveButton: { textColor: theme.colors.text },
      negativeButton: { textColor: theme.colors.textSecondary },
      onValueChange: (event, date) => onChange({ type: "set", nativeEvent: event.nativeEvent }, date),
      onDismiss: () => {},
    });

  return (
    <ListRow
      label={mode === "time" ? formatDate(value, { hour: "numeric", minute: "2-digit" }) : dayMedium(value)}
      icon={mode === "time" ? "time-outline" : "calendar-outline"}
      accessory="none"
      onPress={open}
      accessibilityHint={mode === "time" ? "Opens the time picker" : "Opens the date picker"}
      testID={testID}
      last
    />
  );
}
