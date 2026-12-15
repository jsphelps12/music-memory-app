/**
 * Spotify moments borrow their 30-second preview from the matching iTunes
 * track. A wrong match plays the wrong song under someone's memory, which is
 * worse than silence, so matching is strict and these tests pin that.
 */
import { describe, it, expect, vi, afterEach } from "vitest";
import {
  normalizeTitle,
  versionKey,
  pickItunesMatch,
  itunesTrackToSong,
  artworkUrlAtSize,
  lookupItunesSong,
  lookupItunesSongs,
  searchItunesCatalog,
  type ItunesTrack,
} from "../itunes";

const track = (over: Partial<ItunesTrack>): ItunesTrack => ({
  trackId: 1,
  trackName: "Bohemian Rhapsody",
  artistName: "Queen",
  previewUrl: "https://audio/preview.m4a",
  ...over,
});

describe("normalizeTitle", () => {
  it("ignores case, punctuation and edition suffixes", () => {
    expect(normalizeTitle("Bohemian Rhapsody - Remastered 2011")).toBe("bohemian rhapsody");
    expect(normalizeTitle("Lovely Day (feat. Someone)")).toBe("lovely day");
    expect(normalizeTitle("Don't Stop Me Now [Live]")).toBe("dont stop me now");
  });
});

describe("pickItunesMatch", () => {
  it("matches the same title by the same artist", () => {
    const got = pickItunesMatch([track({})], "Bohemian Rhapsody - Remastered 2011", "Queen");
    expect(got?.trackId).toBe(1);
  });

  it("rejects a same-titled song by someone else (a cover is not a preview)", () => {
    const cover = track({ trackId: 2, artistName: "Panic! At the Disco" });
    expect(pickItunesMatch([cover], "Bohemian Rhapsody", "Queen")).toBeNull();
  });

  it("prefers the real recording when a cover is listed first", () => {
    const cover = track({ trackId: 2, artistName: "Panic! At the Disco" });
    const real = track({ trackId: 3 });
    expect(pickItunesMatch([cover, real], "Bohemian Rhapsody", "Queen")?.trackId).toBe(3);
  });

  it("accepts any one of Spotify's comma-joined artists", () => {
    const t = track({ trackName: "Under Pressure", artistName: "David Bowie" });
    expect(pickItunesMatch([t], "Under Pressure", "Queen, David Bowie")?.trackName).toBe("Under Pressure");
  });

  it("rejects a different song by the same artist", () => {
    expect(pickItunesMatch([track({ trackName: "Somebody to Love" })], "Bohemian Rhapsody", "Queen")).toBeNull();
  });

  it("returns null for empty input rather than guessing", () => {
    expect(pickItunesMatch([], "Bohemian Rhapsody", "Queen")).toBeNull();
    expect(pickItunesMatch([track({})], "", "Queen")).toBeNull();
    expect(pickItunesMatch([track({ trackId: undefined })], "Bohemian Rhapsody", "Queen")).toBeNull();
  });
});

describe("itunesTrackToSong", () => {
  it("maps to an Apple Music song with a large artwork URL", () => {
    const song = itunesTrackToSong(track({ trackId: 42, artworkUrl100: "https://a/100x100bb.jpg" }));
    expect(song).toMatchObject({ id: "42", appleMusicId: "42", provider: "apple_music", spotifyId: null });
    expect(song.artworkUrl).toBe("https://a/600x600bb.jpg");
  });
});

describe("versionKey", () => {
  it("is empty for the original recording, remasters and features", () => {
    expect(versionKey("Electric Feel")).toBe("");
    expect(versionKey("Bohemian Rhapsody - Remastered 2011")).toBe("");
    expect(versionKey("Lovely Day (feat. Someone)")).toBe("");
  });

  it("reads remix, live and edit markers in parens, brackets or after a dash", () => {
    expect(versionKey("Electric Feel (Justice Remix)")).toBe("justice remix");
    expect(versionKey("Electric Feel - Justice Remix")).toBe("justice remix");
    expect(versionKey("Don't Stop Me Now [Live]")).toBe("live");
    expect(versionKey("Song - Radio Edit")).toBe("radio edit");
  });
});

describe("pickItunesMatch versions", () => {
  const original = track({ trackId: 1, trackName: "Electric Feel", artistName: "MGMT" });
  const justice = track({ trackId: 2, trackName: "Electric Feel (Justice Remix)", artistName: "MGMT" });

  it("never gives the original a remix's preview", () => {
    expect(pickItunesMatch([justice], "Electric Feel", "MGMT")).toBeNull();
    expect(pickItunesMatch([justice, original], "Electric Feel", "MGMT")?.trackId).toBe(1);
  });

  it("gives a picked remix the remix's preview, not the original's", () => {
    expect(pickItunesMatch([original, justice], "Electric Feel - Justice Remix", "MGMT")?.trackId).toBe(2);
    expect(pickItunesMatch([original], "Electric Feel (Justice Remix)", "MGMT")).toBeNull();
  });
});

describe("artworkUrlAtSize", () => {
  it("asks Apple's CDN for the drawn size", () => {
    expect(
      artworkUrlAtSize("https://is1-ssl.mzstatic.com/image/thumb/Music/ab/cd/600x600bb.jpg", 160)
    ).toBe("https://is1-ssl.mzstatic.com/image/thumb/Music/ab/cd/160x160bb.jpg");
  });

  it("rewrites what itunesTrackToSong stores", () => {
    const url = itunesTrackToSong(
      track({ artworkUrl100: "https://is2-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg" })
    ).artworkUrl;
    expect(artworkUrlAtSize(url, 200)).toBe("https://is2-ssl.mzstatic.com/image/thumb/x/200x200bb.jpg");
  });

  it("leaves other URLs and empty values alone", () => {
    expect(artworkUrlAtSize("https://i.scdn.co/image/abc", 160)).toBe("https://i.scdn.co/image/abc");
    expect(artworkUrlAtSize("data:image/png;base64,AA", 160)).toBe("data:image/png;base64,AA");
    expect(artworkUrlAtSize("", 160)).toBe("");
    expect(artworkUrlAtSize(null, 160)).toBeNull();
  });
});

describe("the iTunes client", () => {
  afterEach(() => vi.unstubAllGlobals());

  /** A fetch answering each call with the next body, or a status. */
  function stubFetch(...answers: (object | number)[]) {
    const fetch = vi.fn(async (_url: string) => {
      const next = answers.shift();
      if (typeof next === "number") return { ok: false, status: next, json: async () => ({}) };
      return { ok: true, status: 200, json: async () => next };
    });
    vi.stubGlobal("fetch", fetch);
    return fetch;
  }

  it("looks up one song, and is null on an HTTP failure", async () => {
    stubFetch({ results: [track({ trackId: 7, trackName: "Seven" })] }, 503);
    expect((await lookupItunesSong("7"))?.title).toBe("Seven");
    expect(await lookupItunesSong("7")).toBeNull();
  });

  it("looks up many songs in batches of 50, keeping what came back", async () => {
    const ids = Array.from({ length: 60 }, (_, i) => String(i + 1));
    const fetch = stubFetch({ results: [track({ trackId: 1, trackName: "One" })] }, 500);
    const found = await lookupItunesSongs(ids);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(String(fetch.mock.calls[0][0])).toContain(`id=${ids.slice(0, 50).join(",")}&entity=song`);
    expect(Object.keys(found)).toEqual(["1"]);
  });

  it("search throws on an HTTP failure so callers choose the fallback", async () => {
    stubFetch(500);
    await expect(searchItunesCatalog("x", "song", 5)).rejects.toThrow("itunes_500");
  });
});
