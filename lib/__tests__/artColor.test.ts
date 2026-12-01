import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encode } from "jpeg-js";
import { cachedArtChroma, clearArtColorCache, measureArtChroma } from "../artColor";

const APPLE = (name: string) => `https://is1-ssl.mzstatic.com/image/thumb/Music/v4/${name}.jpg/600x600bb.jpg`;

function jpegOf([r, g, b]: [number, number, number]): Uint8Array {
  const data = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) data.set([r, g, b, 255], i * 4);
  return new Uint8Array(encode({ width: 16, height: 16, data }, 100).data);
}

function respond(bytes: Uint8Array, ok = true) {
  return { ok, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
}

describe("measureArtChroma", () => {
  let fetchMock: ReturnType<typeof vi.fn>;
  beforeEach(() => {
    clearArtColorCache();
    fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("reads a 16×16 copy of an Apple cover and caches the result", async () => {
    fetchMock.mockResolvedValue(respond(jpegOf([220, 40, 30])));
    const chroma = await measureArtChroma(APPLE("red"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toMatch(/\/16x16bb\.jpg$/);
    expect(chroma).toBeGreaterThan(150);
    expect(cachedArtChroma(APPLE("red"))).toBe(chroma);
    await measureArtChroma(APPLE("red"));
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks once for the same cover even while the first read is in flight", async () => {
    fetchMock.mockResolvedValue(respond(jpegOf([90, 90, 90])));
    const [a, b] = await Promise.all([measureArtChroma(APPLE("gray")), measureArtChroma(APPLE("gray"))]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
    expect(a).toBeLessThan(3);
  });

  it("never downloads a cover it can't resize, and calls it unmeasured", async () => {
    expect(await measureArtChroma("https://i.scdn.co/image/abc")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is null, not an error, when the image fails or isn't a JPEG", async () => {
    fetchMock.mockResolvedValueOnce(respond(new Uint8Array(0), false));
    expect(await measureArtChroma(APPLE("missing"))).toBeNull();
    fetchMock.mockResolvedValueOnce(respond(new Uint8Array([1, 2, 3])));
    expect(await measureArtChroma(APPLE("junk"))).toBeNull();
    fetchMock.mockRejectedValueOnce(new Error("offline"));
    expect(await measureArtChroma(APPLE("offline"))).toBeNull();
  });

  it("forgets everything on sign-out, including a read that lands afterwards", async () => {
    let finish: (v: unknown) => void = () => {};
    fetchMock.mockReturnValueOnce(new Promise((r) => (finish = r)));
    const pending = measureArtChroma(APPLE("late"));
    clearArtColorCache();
    finish(respond(jpegOf([220, 40, 30])));
    await pending;
    expect(cachedArtChroma(APPLE("late"))).toBeUndefined();
  });
});
