import { useCallback } from "react";
import { BackHandler } from "react-native";
import { useFocusEffect } from "expo-router";

/**
 * Android's back button and back gesture run `onBack` instead of leaving the
 * screen, while `active` and the screen is focused: for a mode that lives in
 * the screen's state (select mode), which back should end first. iOS never
 * sends these events, so it changes nothing there.
 */
export function useBackPress(active: boolean, onBack: () => void) {
  useFocusEffect(
    useCallback(() => {
      if (!active) return;
      const sub = BackHandler.addEventListener("hardwareBackPress", () => {
        onBack();
        return true;
      });
      return () => sub.remove();
    }, [active, onBack])
  );
}
