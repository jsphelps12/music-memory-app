import { useEffect, useMemo, useState } from "react";
import { View, Text, ActivityIndicator, StyleSheet } from "react-native";
import { router, useLocalSearchParams } from "expo-router";
import { useTheme } from "@/hooks/useTheme";
import { Theme } from "@/constants/theme";
import { Button } from "@/components/Button";
import { ALREADY_CONFIRMED_MESSAGE, CONFIRM_FAILED_MESSAGE, confirmFailure } from "@/lib/confirmOutcome";
import { completeAuthCallback, readPendingReset } from "@/lib/passwordRecovery";
import { callbackLinkError, RESET_LINK_EXPIRED_MESSAGE, resetLinkFailureMessage } from "@/lib/passwordReset";

/**
 * https://soundtracks.app/confirm: the sign-up confirmation link, and in the
 * store app the password-reset link too (lib/passwordReset.ts). On success
 * the auth gate takes over: the app, or /set-password after a reset.
 */
export default function ConfirmScreen() {
  const { code, error: linkErrorParam, error_code } = useLocalSearchParams<{
    code?: string;
    error?: string;
    error_code?: string;
  }>();
  const theme = useTheme();
  const styles = useMemo(() => createStyles(theme), [theme]);
  const [error, setError] = useState("");
  // The email is confirmed but this device couldn't sign in with the link
  // (lib/confirmOutcome.ts): point to sign-in, not to signing up again.
  const [alreadyConfirmed, setAlreadyConfirmed] = useState(false);
  // A reset link that didn't work: offer a new one.
  const [resetFailed, setResetFailed] = useState(false);

  const linkError = callbackLinkError({ error: linkErrorParam, error_code });

  useEffect(() => {
    let cancelled = false;
    // Which kind of link failed: one asked for on this phone in the last day
    // is a reset link (the URL itself doesn't say).
    const showFailure = async (err: unknown) => {
      const reset = await readPendingReset();
      if (cancelled) return;
      if (reset) {
        setResetFailed(true);
        setError(err ? resetLinkFailureMessage(err) : RESET_LINK_EXPIRED_MESSAGE);
        return;
      }
      if (!err) {
        // An expired or used link arrives with an error and no code.
        setError(
          linkError ? CONFIRM_FAILED_MESSAGE : "Missing confirmation code. Try clicking the link in your email again."
        );
        return;
      }
      const failure = confirmFailure(err);
      if (failure.kind === "already_confirmed") {
        setAlreadyConfirmed(true);
        setError(ALREADY_CONFIRMED_MESSAGE);
      } else {
        setError(failure.message);
      }
    };
    if (!code) {
      void showFailure(null);
      return () => {
        cancelled = true;
      };
    }
    // Shared with the deep-link handler, so a code is exchanged once.
    completeAuthCallback(code).then((outcome) => {
      if (outcome.kind === "failed") void showFailure(outcome.error);
      // On success the auth gate sees the new session and routes.
    });
    return () => {
      cancelled = true;
    };
  }, [code, linkError]);

  return (
    <View style={styles.container}>
      {error ? (
        <>
          <Text style={styles.error}>{error}</Text>
          {resetFailed ? (
            <Button
              label="Send a new link"
              onPress={() =>
                router.replace({ pathname: "/(auth)/forgot-password", params: { expired: "1" } })
              }
              align="center"
              style={styles.back}
            />
          ) : null}
          {/* The failed state used to be a dead end with no way out. */}
          <Button
            label={alreadyConfirmed ? "Sign in" : "Back to sign in"}
            variant={alreadyConfirmed ? "primary" : "text"}
            onPress={() => router.replace("/(auth)/sign-in")}
            align="center"
            style={styles.back}
          />
        </>
      ) : (
        <ActivityIndicator color={theme.colors.textSecondary} />
      )}
    </View>
  );
}

function createStyles(theme: Theme) {
  return StyleSheet.create({
    container: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: theme.colors.background,
      paddingHorizontal: theme.spacing["3xl"],
    },
    error: {
      ...theme.typography.body,
      lineHeight: 24,
      color: theme.colors.textSecondary,
      textAlign: "center",
    },
    back: {
      marginTop: theme.spacing.lg,
    },
  });
}
