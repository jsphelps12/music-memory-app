import { useEffect, useMemo, useState } from "react";
import { View, Text, StyleSheet } from "react-native";
import { KeyboardAvoidingView } from "react-native-keyboard-controller";
import * as Haptics from "expo-haptics";
import { usePostHog } from "posthog-react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { ScreenHeader } from "@/components/ScreenHeader";
import { TextField } from "@/components/TextField";
import { Button } from "@/components/Button";
import { Icon } from "@/components/Icon";
import { readPendingReset, sendPasswordReset } from "@/lib/passwordRecovery";
import { looksLikeEmail, RESET_LINK_EXPIRED_MESSAGE, RESET_SENT_TITLE, resetSentMessage } from "@/lib/passwordReset";

type ScreenState = "form" | "sent";

/**
 * Forgot password (from sign-in, or "Send a new link" after a reset link
 * failed). Always ends on the same note, whether or not the address has an
 * account. The link comes back through /confirm or the bare scheme
 * (lib/passwordReset.ts) and the auth gate opens /set-password.
 */
export default function ForgotPasswordScreen() {
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const posthog = usePostHog();
  const params = useLocalSearchParams<{ email?: string; expired?: string }>();
  const [email, setEmail] = useState(params.email ?? "");
  const [state, setState] = useState<ScreenState>("form");
  const [sentTo, setSentTo] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  // After a failed link, fill in the address the reset was asked for.
  useEffect(() => {
    if (params.email) return;
    let cancelled = false;
    readPendingReset().then((reset) => {
      if (!cancelled && reset) setEmail((current) => current || reset.email);
    });
    return () => {
      cancelled = true;
    };
  }, [params.email]);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.replace("/(auth)/sign-in");
  };

  const handleSend = async () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    const address = email.trim();
    if (!looksLikeEmail(address)) {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(address ? "That doesn't look like an email address." : "Enter your email address.");
      return;
    }
    setError("");
    setSending(true);
    // sendPasswordReset never throws: every failure comes back as an outcome.
    const outcome = await sendPasswordReset(address);
    setSending(false);
    if (outcome.kind === "error") {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      setError(outcome.message);
      return;
    }
    posthog.capture("password_reset_requested");
    setSentTo(address);
    setState("sent");
  };

  return (
    <KeyboardAvoidingView style={styles.container} behavior="padding">
      <ScreenHeader title="Reset your password" onLeadingPress={leave} />
      <View style={styles.body}>
        {state === "sent" ? (
          <>
            <View style={styles.sentRow}>
              <Icon name="mail-outline" size={20} color={theme.colors.textSecondary} />
              <View style={styles.sentText}>
                <Text style={styles.sentTitle} accessibilityRole="header">
                  {RESET_SENT_TITLE}
                </Text>
                <Text style={styles.lede} accessibilityLiveRegion="polite">
                  {resetSentMessage(sentTo)}
                </Text>
              </View>
            </View>
            <Button label="Back to sign in" onPress={leave} style={styles.button} />
            <Button
              label="Use a different email"
              variant="text"
              align="center"
              onPress={() => setState("form")}
              style={styles.secondary}
            />
          </>
        ) : (
          <>
            <Text style={styles.lede}>
              {params.expired ? `${RESET_LINK_EXPIRED_MESSAGE}\n\n` : ""}
              Enter the email you sign in with and we&apos;ll send a link to set a new password.
            </Text>
            <TextField
              testID="forgot-email"
              containerStyle={styles.field}
              placeholder="Email"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="emailAddress"
              autoComplete="email"
              returnKeyType="send"
              onSubmitEditing={handleSend}
              value={email}
              onChangeText={setEmail}
            />
            {error ? (
              <Text style={styles.error} accessibilityRole="alert">
                {error}
              </Text>
            ) : null}
            <Button testID="forgot-submit" label="Send link" onPress={handleSend} loading={sending} style={styles.button} />
          </>
        )}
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
    secondary: {
      marginTop: theme.spacing.lg,
    },
    sentRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: theme.spacing.md,
    },
    sentText: {
      flex: 1,
    },
    sentTitle: {
      ...theme.typography.bodyStrong,
      color: theme.colors.text,
      marginBottom: theme.spacing.xs,
    },
  });
}
