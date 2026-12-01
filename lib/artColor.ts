import decodeJpeg from "jpeg-js/lib/decoder";
import { glowChroma } from "@/lib/artLight";
import { artworkUrlAtSize } from "@/lib/itunes";

/**
 * How colorful a cover is once blurred (lib/artLight.ts glowChroma), read
 * from a 16×16 copy Apple's artwork CDN serves at any size: a few hundred
 * bytes, decoded in JS (jpeg-js), no native code. Only Apple artwork URLs
 * (mzstatic) can be resized, so anything else is never measured (null).
 *
 * Results live in memory for the session (cleared on sign-out with the other
 * per-user stores); at most a few run at once.
 */

const SIZE = 16;
const MAX_AT_ONCE = 3;
const MAX_CACHED = 600;
const TIMEOUT_MS = 6000;

const cache = new Map<string, number | null>();
const inFlight = new Map<string, Promise<number | null>>();
const waiting: Array<() => void> = [];
let running = 0;
let generation = 0;

/** A cover's measured chroma if already known (undefined = not yet). */
export function cachedArtChroma(artworkUrl: string): number | null | undefined {
  return cache.get(artworkUrl);
}

/** Measure a cover (cached; null if it can't be measured). Never throws. */
export function measureArtChroma(artworkUrl: string): Promise<number | null> {
  if (cache.has(artworkUrl)) return Promise.resolve(cache.get(artworkUrl) ?? null);
  const pending = inFlight.get(artworkUrl);
  if (pending) return pending;
  const tiny = artworkUrlAtSize(artworkUrl, SIZE);
  if (tiny === artworkUrl) {
    // Not resizable (not Apple's CDN): never download a full-size image here.
    remember(artworkUrl, null);
    return Promise.resolve(null);
  }
  const gen = generation;
  const job = slot()
    .then(() => read(tiny))
    .then((chroma) => {
      if (gen === generation) remember(artworkUrl, chroma);
      return chroma;
    })
    .finally(() => {
      inFlight.delete(artworkUrl);
      release();
    });
  inFlight.set(artworkUrl, job);
  return job;
}

/** Sign-out: forget what this person's covers measured. */
export function clearArtColorCache(): void {
  generation++;
  cache.clear();
}

async function read(url: string): Promise<number | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const bytes = new Uint8Array(await res.arrayBuffer());
    const image = decodeJpeg(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 1, maxMemoryUsageInMB: 4 });
    return glowChroma(image.data, image.width, image.height);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function remember(key: string, value: number | null) {
  if (cache.size >= MAX_CACHED) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, value);
}

function slot(): Promise<void> {
  if (running < MAX_AT_ONCE) {
    running++;
    return Promise.resolve();
  }
  return new Promise((resolve) => waiting.push(() => {
    running++;
    resolve();
  }));
}

function release() {
  running--;
  waiting.shift()?.();
}
