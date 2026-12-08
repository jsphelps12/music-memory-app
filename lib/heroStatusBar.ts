import { useSyncExternalStore } from "react";

// The moment screen is a transparentModal, and iOS leaves the status bar of a
// non-full-screen modal to the screen underneath it (react-native-screens
// won't let such a modal set its own). So while a moment's photo hero sits
// under the status bar, the moment raises this flag and the root stack gives
// the screens below a light status bar.
let light = false;
const listeners = new Set<() => void>();

export function setHeroStatusBarLight(next: boolean) {
  if (next === light) return;
  light = next;
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useHeroStatusBarLight(): boolean {
  return useSyncExternalStore(subscribe, () => light);
}
