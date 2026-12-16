import { requireOptionalNativeModule, EventEmitter, type EventSubscription } from "expo";

/**
 * What another app is playing, from its Android media session. Raw player
 * metadata: a music app's title and artist, or a video's title and channel
 * (YouTube, a browser). lib/nowPlayingMatch.ts turns it into a catalog song.
 */
export interface MediaSessionTrack {
  title: string;
  /** Artist, else album artist, else the session's subtitle; "" if none. */
  artist: string;
  album: string;
  /** 0 when the player doesn't say. */
  durationMs: number;
  /** The player's package, e.g. com.spotify.music. */
  packageName: string;
  /** The player's name on this phone, when the app may see that package. */
  appLabel: string | null;
  /** An https cover link, when the player gives one. */
  artworkUri: string | null;
}

type MediaSessionsEvents = {
  onPlayingTrackChanged: (event: { track: MediaSessionTrack | null }) => void;
};

// Android only (expo-module.config.json): on iOS this is null and every
// export answers "no access, nothing playing". Nothing read here is stored
// or uploaded; listening data stays on the phone.
const native = requireOptionalNativeModule("MediaSessions");
const emitter = native ? new EventEmitter<MediaSessionsEvents>(native) : null;

/** Whether this build can read other apps' players at all (Android with the module). */
export function isMediaSessionsAvailable(): boolean {
  return !!native;
}

/** Whether the person has turned on Notification access for Soundtracks. */
export function hasMediaAccess(): boolean {
  try {
    return !!native?.hasAccess();
  } catch {
    return false;
  }
}

/** Opens the system's Notification access page (this app's switch where it can). */
export function openMediaAccessSettings(): void {
  try {
    native?.openAccessSettings();
  } catch {}
}

/** The track a player is playing right now, or null (also without access). */
export async function getPlayingTrack(): Promise<MediaSessionTrack | null> {
  if (!native) return null;
  try {
    return ((await native.getPlayingTrack()) as MediaSessionTrack | null) ?? null;
  } catch {
    return null;
  }
}

/**
 * Called when the playing track changes, including to nothing. Watching only
 * starts once access is granted: subscribe again after it is.
 */
export function addPlayingTrackListener(
  callback: (track: MediaSessionTrack | null) => void
): EventSubscription {
  if (!emitter) return { remove: () => {} };
  return emitter.addListener("onPlayingTrackChanged", (event) => callback(event.track));
}
