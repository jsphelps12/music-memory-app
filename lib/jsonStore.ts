// A JSON value in AsyncStorage, read and written one way: a read that finds
// nothing, can't parse, fails, or isn't the shape asked for gives the
// fallback; a write that fails is dropped. Tested in
// lib/__tests__/jsonStore.test.ts. A per-user key still needs listing in
// lib/signOutKeys.ts (or a clear function in lib/signOutCleanup.ts).

import AsyncStorage from "@react-native-async-storage/async-storage";

/** Whether a parsed value is the shape the caller stores. */
export type Check<T> = (value: unknown) => value is T;

export async function readJson<T>(key: string, fallback: T, isValid?: Check<T>): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    if (raw === null) return fallback;
    const value: unknown = JSON.parse(raw);
    if (isValid && !isValid(value)) return fallback;
    return value as T;
  } catch {
    return fallback;
  }
}

export async function writeJson(key: string, value: unknown): Promise<void> {
  try {
    await AsyncStorage.setItem(key, JSON.stringify(value));
  } catch {}
}

// ── Checks for the shapes stored today ─────────────────────────────────────

export const isBoolean = (v: unknown): v is boolean => typeof v === "boolean";
export const isNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
export const isString = (v: unknown): v is string => typeof v === "string";
export const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === "string");

/** A plain object (not an array, not null). */
export const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export const isStringRecord = (v: unknown): v is Record<string, string> =>
  isRecord(v) && Object.values(v).every((x) => typeof x === "string");

/** `check`, or a stored null. */
export const orNull =
  <T>(check: Check<T>): Check<T | null> =>
  (v: unknown): v is T | null =>
    v === null || check(v);
