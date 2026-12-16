import { useSyncExternalStore } from "react";
import { getRecoveryState, subscribeRecoveryState, type RecoveryState } from "@/lib/passwordRecoveryState";

/** Where the app is with an emailed auth link (lib/passwordRecoveryState.ts). */
export function useRecoveryState(): RecoveryState {
  return useSyncExternalStore(subscribeRecoveryState, getRecoveryState, getRecoveryState);
}
