// Keeps what someone listens on (lib/listeningService.ts) on this phone, one
// key per account. Read once per account into memory, so screens can ask
// synchronously; hooks/useListeningService.ts subscribes to changes. Signing
// out removes the key (prefix in lib/signOutKeys.ts) and clears memory
// (clearListeningService, from AuthContext).

import AsyncStorage from "@react-native-async-storage/async-storage";
import { isListeningService, type ListeningService } from "./listeningService";

export const LISTENING_SERVICE_PREFIX = "listening_service_v1_";

interface State {
  userId: string | null;
  /** Null until answered (or while loading). */
  service: ListeningService | null;
  loaded: boolean;
}

let state: State = { userId: null, service: null, loaded: false };
const listeners = new Set<() => void>();

function emit(next: State) {
  state = next;
  listeners.forEach((l) => l());
}

export function subscribeListeningService(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listeningServiceSnapshot(): State {
  return state;
}

/** Reads the stored answer for this account once; later calls are free. */
export async function loadListeningService(userId: string): Promise<ListeningService | null> {
  if (state.userId === userId && state.loaded) return state.service;
  if (state.userId !== userId) emit({ userId, service: null, loaded: false });
  let service: ListeningService | null = null;
  try {
    const raw = await AsyncStorage.getItem(LISTENING_SERVICE_PREFIX + userId);
    service = isListeningService(raw) ? raw : null;
  } catch {}
  // Someone else signed in while we read: don't hand them this answer.
  if (state.userId !== userId) return null;
  // An answer saved while we read wins over what was on disk.
  if (state.loaded) return state.service;
  emit({ userId, service, loaded: true });
  return service;
}

/** Synchronous read for code outside React; null when unanswered or not loaded. */
export function currentListeningService(userId: string | undefined): ListeningService | null {
  return userId && state.userId === userId ? state.service : null;
}

export async function saveListeningService(userId: string, service: ListeningService): Promise<void> {
  emit({ userId, service, loaded: true });
  try {
    await AsyncStorage.setItem(LISTENING_SERVICE_PREFIX + userId, service);
  } catch {}
}

/** Sign-out: forget the in-memory answer (the key goes with the prefix). */
export function clearListeningService(): void {
  emit({ userId: null, service: null, loaded: false });
}
