import { requireOptionalNativeModule } from "expo";

export interface ShazamResult {
  title: string;
  artist: string;
  artworkUrl: string;
  appleMusicId: string;
}

// iOS only (ShazamKit): null on Android, where Identify hides itself
// (isIdentifyAvailable) instead of offering a button that can't listen.
const ShazamKitNative = requireOptionalNativeModule("ShazamKit");

/** Whether this binary can identify a song (false on Android). */
export function isIdentifyAvailable(): boolean {
  return ShazamKitNative !== null;
}

export async function identifyAudio(): Promise<ShazamResult> {
  if (!ShazamKitNative) throw Object.assign(new Error("Identify isn't available"), { code: "UNAVAILABLE" });
  return ShazamKitNative.identifyAudio();
}

export async function stopShazamListening(): Promise<void> {
  if (!ShazamKitNative) return;
  return ShazamKitNative.stopListening();
}
