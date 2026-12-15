// iOS permissions, read and asked one way. Each platform API reports its own
// words ("authorized", "notDetermined", "granted", "undetermined"); toAccess
// turns them into one Access, and combineAccess says what a feature that needs
// more than one is allowed to do. Pure parts tested in
// lib/__tests__/permissions.test.ts.
//
// The readers reject when iOS can't be asked, like the APIs they wrap, so each
// caller keeps its own answer for a failed read.

import * as Notifications from "expo-notifications";
import * as MediaLibrary from "expo-media-library/legacy";
import * as ImagePicker from "expo-image-picker";
import { Alert, Linking } from "react-native";

export type Access = "granted" | "undetermined" | "denied";

/**
 * Any platform status as an Access: "granted"/"authorized" is granted,
 * "undetermined"/"notDetermined" can still be asked, anything else
 * ("denied", "restricted", unknown) is denied.
 */
export function toAccess(status: string | null | undefined): Access {
  if (status === "granted" || status === "authorized") return "granted";
  if (status === "undetermined" || status === "notDetermined") return "undetermined";
  return "denied";
}

/**
 * What a feature built on several permissions may do.
 * - `any`: it shows what each permission allows on its own (Last week: the
 *   songs from the Music library, the photos from Photos), so one is enough.
 * - `all`: it needs every one at once (From before pairs a song from the
 *   library with photos from the same days), so all must be granted.
 * Not allowed: "undetermined" while one of them can still be asked, else
 * "denied" (only iOS Settings can change it).
 */
export function combineAccess(parts: readonly Access[], need: "any" | "all"): Access {
  const allowed = need === "any" ? parts.some((p) => p === "granted") : parts.length > 0 && parts.every((p) => p === "granted");
  if (allowed) return "granted";
  return parts.some((p) => p === "undetermined") ? "undetermined" : "denied";
}

/** Notifications, without asking. Rejects when iOS can't be asked. */
export async function notificationAccess(): Promise<Access> {
  return toAccess((await Notifications.getPermissionsAsync()).status);
}

/**
 * Asks for notifications (iOS shows its prompt only the first time; after a
 * "Don't Allow" it answers denied at once). Rejects when iOS can't be asked.
 */
export async function requestNotificationAccess(): Promise<Access> {
  return toAccess((await Notifications.requestPermissionsAsync()).status);
}

/** The photo library, without asking. Limited access counts as granted. Rejects when iOS can't be asked. */
export async function photosAccess(): Promise<Access> {
  return toAccess((await MediaLibrary.getPermissionsAsync()).status);
}

/** Asks for the photo library. Rejects when iOS can't be asked. */
export async function requestPhotosAccess(): Promise<Access> {
  return toAccess((await MediaLibrary.requestPermissionsAsync()).status);
}

/**
 * Asks for the camera; when it isn't allowed, says how to allow it and
 * offers iOS Settings. True when the camera can be used.
 */
export async function ensureCameraAccess(): Promise<boolean> {
  const { status } = await ImagePicker.requestCameraPermissionsAsync();
  if (status === "granted") return true;
  Alert.alert("Allow camera access", "To take a photo, allow camera access in Settings.", [
    { text: "Cancel", style: "cancel" },
    { text: "Open Settings", onPress: () => Linking.openSettings() },
  ]);
  return false;
}
