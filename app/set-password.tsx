import { useMemo, useState } from "react";
import { View, Text, TouchableOpacity, StyleSheet } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import * as Haptics from "expo-haptics";
import { usePostHog } from "posthog-react-native";
import { useRouter } from "expo-router";
import { useAuth } from "@/contexts/AuthContext";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { ScreenHeader } from "@/components/ScreenHeader";
import { TextField } from "@/components/TextField";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { friendlyError } from "@/lib/errors";
import { goHome } from "@/lib/goHome";
import { newPasswordProblem } from "@/lib/passwordReset";
import { setNewPassword, verifyCurrentPassword } from "@/lib/passwordRecovery";
import { endPasswordRecovery, getRecoveryState } from "@/lib/passwordRecoveryState";

type ScreenState = "form" | "saving" | "done";

/**
 * Set a new password. Two ways in:
 * - reset: the auth gate opens it after a password-reset link signed the
 *   person in (lib/passwordRecoveryState.ts). Saving, or closing, lands them
 *   in the app, signed in.
 * - change: Settings → Change password, for accounts that sign in with an
 *   email. Asks for the current password first.
 * The password rules are sign-up's: the server's, worded by friendlyError.
 */
export default function SetPasswordScreen() {
  const router = useRouter();
  const { user } = useAuth();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const posthog = usePostHog();
  // Fixed when the screen opens: saving ends the reset before we leave.
  const [mode] = useState<"reset" | "change">(() => (getRecoveryState() === "recovering" ? "reset" : "change"));
  const [current, setCurrent] = useState("");
  const [password, setPassword] = useState("");
  const [showCurrent, setShowCurrent] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [state, setState] = useState<ScreenState>("form");
  const [error, setError] = useState("");

  const finishReset = () => {
    endPasswordRecovery();
    goHome(router);
  };

  const handleSave = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    if (mode === "change" && !current) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError("Enter your current password.");
      return;
    }
    const problem = newPasswordProblem(password);
    if (problem) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(problem);
      return;
    }
    setError("");
    setState("saving");
    if (mode === "change") {
      const email = user?.email;
      try {
        await verifyCurrentPassword(email, current);
      } catch (e) {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
        const message = friendlyError(e);
        setError(
          message === friendlyError(new Error("invalid login credentials"))
            ? "That isn't your current password."
            : message,
        );
        setState("form");
        return;
      }
    }
    try {
      await setNewPassword(password);
    } catch (e) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(friendlyError(e));
      setState("form");
      return;
    }
    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    posthog.capture(mode === "reset" ? "password_reset_completed" : "password_changed");
    if (mode === "reset") finishReset();
    else setState("done");
  };

  const toggle = (shown: boolean, onPress: () => void) => (
    <TouchableOpacity
      onPress={onPress}
      hitSlop={8}
      accessibilityRole="button"
      accessibilityLabel={shown ? "Hide password" : "Show password"}
    >
      <Icon name={shown ? "eye-off-outline" : "eye-outline"} size={20} color={theme.colors.textSecondary} />
    </TouchableOpacity>
  );

  if (state === "done") {
    return (
      <View style={styles.container}>
        <ScreenHeader title="Change password" />
        <View style={styles.body}>
          <Text style={styles.lede} accessibilityLiveRegion="polite">
            Your password is changed. Use it the next time you sign in.
          </Text>
          <Button label="Done" onPress={() => router.back()} style={styles.button} />
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ScreenHeader
        title={mode === "reset" ? "Set a new password" : "Change password"}
        // After a reset there's nothing under this screen: closing keeps them
        // signed in and opens the app (Settings can change it later).
        leading={mode === "reset" ? "close" : "back"}
        onLeadingPress={mode === "reset" ? finishReset : undefined}
      />
      <View style={styles.body}>
        <Text style={styles.lede}>
          {mode === "reset"
            ? `You're signed in${user?.email ? ` as ${user.email}` : ""}. Choose the password you'll sign in with from now on.`
            : "Enter your current password, then the new one."}
        </Text>

        {mode === "change" ? (
          <TextField
            testID="set-password-current"
            containerStyle={styles.field}
            placeholder="Current password"
            secureTextEntry={!showCurrent}
            autoCapitalize="none"
            autoCorrect={false}
            textContentType="password"
            autoComplete="current-password"
            returnKeyType="next"
            value={current}
            onChangeText={setCurrent}
            trailing={toggle(showCurrent, () => setShowCurrent((v) => !v))}
          />
        ) : null}

        <TextField
          testID="set-password-new"
          containerStyle={styles.field}
          placeholder="New password"
          secureTextEntry={!showPassword}
          autoCapitalize="none"
          autoCorrect={false}
          textContentType="newPassword"
          autoComplete="new-password"
          returnKeyType="go"
          onSubmitEditing={handleSave}
          value={password}
          onChangeText={setPassword}
          trailing={toggle(showPassword, () => setShowPassword((v) => !v))}
        />

        {error ? (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        ) : null}

        <Button
          testID="set-password-save"
          label="Save password"
          onPress={handleSave}
          loading={state === "saving"}
          style={styles.button}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: theme.colors.background,
    },
    body: {
      paddingHorizontal: theme.spacing.xl,
      paddingTop: theme.spacing.lg,
    },
    lede: {
      ...theme.typography.body,
      color: theme.colors.textSecondary,
      marginBottom: theme.spacing.xl,
    },
    field: {
      marginBottom: theme.spacing.md,
    },
    error: {
      ...theme.typography.body,
      fontSize: theme.fontSize.sm,
      lineHeight: 20,
      color: theme.colors.destructive,
      marginBottom: theme.spacing.md,
    },
    button: {
      marginTop: theme.spacing.xs,
    },
  });
}
