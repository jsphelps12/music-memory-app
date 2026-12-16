import decodeJpeg from "jpeg-js/lib/decoder";
import { glowChroma } from "@/lib/artLight";
import { coverColors, type CoverColors } from "@/lib/coverColor";
import { artworkUrlAtSize } from "@/lib/itunes";

/**
 * A cover, measured once from a 16×16 copy Apple's artwork CDN serves at any
 * size: a few hundred bytes, decoded in JS (jpeg-js), no native code. It
 * gives how colorful the cover is once blurred (lib/artLight.ts glowChroma,
 * for its light) and its main and second colour (lib/coverColor.ts, for the
 * shapes that wear it).
 *
 * Only https covers on Apple's CDN (*.mzstatic.com) are fetched: shared
 * moments carry other people's URLs, so anything else is never downloaded
 * (null). A read is cut off after TIMEOUT_MS and refused past MAX_ART_BYTES,
 * by its Content-Length and by what actually arrived.
 *
 * Results live in memory for the session (cleared on sign-out with the other
 * per-user stores); at most a few run at once.
 */

const SIZE = 16;
const MAX_AT_ONCE = 3;
const MAX_CACHED = 600;
const TIMEOUT_MS = 5000;
/** The most a cover may weigh (a 16×16 JPEG is well under 1 KB). */
export const MAX_ART_BYTES = 256 * 1024;

interface Measured {
  chroma: number;
  colors: CoverColors;
}

const cache = new Map<string, Measured | null>();
const inFlight = new Map<string, Promise<Measured | null>>();
const waiting: Array<() => void> = [];
let running = 0;
let generation = 0;

/** A cover's measured chroma if already known (undefined = not yet). */
export function cachedArtChroma(artworkUrl: string): number | null | undefined {
  const m = cache.get(artworkUrl);
  return m === undefined ? undefined : (m?.chroma ?? null);
}

/** Measure a cover's chroma (cached; null if it can't be measured). Never throws. */
export function measureArtChroma(artworkUrl: string): Promise<number | null> {
  return measure(artworkUrl).then((m) => m?.chroma ?? null);
}

/** A cover's colours if already known (undefined = not yet, null = can't be). */
export function cachedCoverColors(artworkUrl: string): CoverColors | null | undefined {
  const m = cache.get(artworkUrl);
  return m === undefined ? undefined : (m?.colors ?? null);
}

/** Measure a cover's main and second colour (cached; null if it can't be). Never throws. */
export function measureCoverColors(artworkUrl: string): Promise<CoverColors | null> {
  return measure(artworkUrl).then((m) => m?.colors ?? null);
}

/**
 * Whether a cover may be downloaded to measure it: https on Apple's artwork
 * CDN only. A lookalike host (evilmzstatic.com, mzstatic.com.example),
 * plain http or credentials in the URL are refused.
 */
export function isMeasurableArtUrl(url: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return false;
  }
  if (parsed.protocol !== "https:" || parsed.username || parsed.password) return false;
  if (parsed.port && parsed.port !== "443") return false;
  const host = parsed.hostname.toLowerCase();
  return host === "mzstatic.com" || host.endsWith(".mzstatic.com");
}

/** A Content-Length that says the body is over the cap, or isn't a length (absent: allowed, checked after). */
export function declaredTooLarge(contentLength: string | null | undefined, max = MAX_ART_BYTES): boolean {
  if (contentLength == null) return false;
  const n = Number(contentLength);
  return !Number.isFinite(n) || n < 0 || n > max;
}

/** The body only if what arrived really is within the cap. */
export function withinCap(bytes: ArrayBuffer, max = MAX_ART_BYTES): Uint8Array | null {
  return bytes.byteLength > 0 && bytes.byteLength <= max ? new Uint8Array(bytes) : null;
}

function measure(artworkUrl: string): Promise<Measured | null> {
  if (cache.has(artworkUrl)) return Promise.resolve(cache.get(artworkUrl) ?? null);
  const pending = inFlight.get(artworkUrl);
  if (pending) return pending;
  const tiny = artworkUrlAtSize(artworkUrl, SIZE);
  if (tiny === artworkUrl || !isMeasurableArtUrl(artworkUrl) || !isMeasurableArtUrl(tiny)) {
    // Not Apple's CDN, or not resizable: never download a full-size image here.
    remember(artworkUrl, null);
    return Promise.resolve(null);
  }
  const gen = generation;
  const job = slot()
    .then(() => read(tiny))
    .then((measured) => {
      if (gen === generation) remember(artworkUrl, measured);
      return measured;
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

async function read(url: string): Promise<Measured | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok || declaredTooLarge(res.headers?.get?.("content-length"))) {
      controller.abort();
      return null;
    }
    const bytes = withinCap(await res.arrayBuffer());
    if (!bytes) return null;
    const image = decodeJpeg(bytes, { useTArray: true, formatAsRGBA: true, maxResolutionInMP: 1, maxMemoryUsageInMB: 4 });
    return {
      chroma: glowChroma(image.data, image.width, image.height),
      colors: coverColors(image.data, image.width, image.height),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function remember(key: string, value: Measured | null) {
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
