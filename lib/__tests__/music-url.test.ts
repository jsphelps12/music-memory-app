import { describe, it, expect, vi, afterEach } from "vitest";

// Mock the provider registry before importing music-url — lib/providers pulls
// in react-native, which vitest can't parse.
vi.mock("@/lib/providers", () => ({
  getProvider: vi.fn(),
}));

vi.mock("@/modules/now-playing", () => ({ libraryAccessStatus: () => "unknown" }));

import {
  parseMusicUrl,
  extractMusicUrl,
  spotifyArtistFromHtml,
  stripTrackingParams,
  musicUrlFromShare,
  metaContent,
  spotifyUrlFromShortLinkHtml,
  youtubeAlbumFromHtml,
  resolveSpotifyShortLink,
  lookupSongFromUrl,
} from "../music-url";

describe("parseMusicUrl", () => {
  describe("Apple Music URLs", () => {
    it("parses album URL with ?i= song param", () => {
      const result = parseMusicUrl(
        "https://music.apple.com/us/album/some-album/123456789?i=987654321"
      );
      expect(result).toEqual({ service: "apple-music", id: "987654321" });
    });

    it("parses direct /song/ URL", () => {
      const result = parseMusicUrl(
        "https://music.apple.com/us/song/some-song/111222333"
      );
      expect(result).toEqual({ service: "apple-music", id: "111222333" });
    });

    it("parses album URL without ?i= (falls back to album ID)", () => {
      const result = parseMusicUrl(
        "https://music.apple.com/us/album/some-album/444555666"
      );
      expect(result).toEqual({ service: "apple-music", id: "444555666" });
    });

    it("parses geo.music.apple.com URLs", () => {
      const result = parseMusicUrl(
        "https://geo.music.apple.com/us/album/some-album/777888999?i=111222333"
      );
      expect(result).toEqual({ service: "apple-music", id: "111222333" });
    });

    it("returns null for Apple Music URL with no recognizable ID", () => {
      const result = parseMusicUrl("https://music.apple.com/us/browse");
      expect(result).toBeNull();
    });
  });

  describe("Spotify URLs", () => {
    it("parses a standard track URL", () => {
      const result = parseMusicUrl(
        "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"
      );
      expect(result).toEqual({
        service: "spotify",
        id: "4uLU6hMCjMI75M1A2tKUQC",
      });
    });

    it("parses a track URL with intl prefix", () => {
      const result = parseMusicUrl(
        "https://open.spotify.com/intl-gb/track/4uLU6hMCjMI75M1A2tKUQC"
      );
      expect(result).toEqual({
        service: "spotify",
        id: "4uLU6hMCjMI75M1A2tKUQC",
      });
    });

    it("returns null for a Spotify playlist URL", () => {
      const result = parseMusicUrl(
        "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M"
      );
      expect(result).toBeNull();
    });

    it("returns null for a Spotify artist URL", () => {
      const result = parseMusicUrl(
        "https://open.spotify.com/artist/06HL4z0CvFAxyc27GXpf02"
      );
      expect(result).toBeNull();
    });
  });

  describe("non-music URLs", () => {
    it("returns null for a random website", () => {
      expect(parseMusicUrl("https://example.com/some/page")).toBeNull();
    });

    it("returns null for an empty string", () => {
      expect(parseMusicUrl("")).toBeNull();
    });

    it("returns null for a malformed URL", () => {
      expect(parseMusicUrl("not a url at all")).toBeNull();
    });
  });
});

describe("extractMusicUrl", () => {
  it("extracts an Apple Music URL from text", () => {
    const text =
      "Check this out! https://music.apple.com/us/album/folklore/1527883677?i=1527883692 so good";
    expect(extractMusicUrl(text)).toBe(
      "https://music.apple.com/us/album/folklore/1527883677?i=1527883692"
    );
  });

  it("extracts a Spotify URL from text", () => {
    const text = "Listening to https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC right now";
    expect(extractMusicUrl(text)).toBe(
      "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"
    );
  });

  it("returns the URL when it is the entire text", () => {
    const url = "https://music.apple.com/us/song/bohemian-rhapsody/1440806523";
    expect(extractMusicUrl(url)).toBe(url);
  });

  it("returns null when no music URL is present", () => {
    expect(extractMusicUrl("just some random text with no links")).toBeNull();
  });

  it("returns null for a non-music URL in text", () => {
    expect(extractMusicUrl("visit https://example.com for details")).toBeNull();
  });

  it("returns null for empty text", () => {
    expect(extractMusicUrl("")).toBeNull();
  });
});

describe("spotifyArtistFromHtml", () => {
  it("reads the artist Spotify's track page names", () => {
    const html = '<meta property="og:title" content="Lovely Day"/><meta name="music:musician_description" content="Bill Withers"/>';
    expect(spotifyArtistFromHtml(html)).toBe("Bill Withers");
  });

  it("decodes entities", () => {
    expect(spotifyArtistFromHtml('<meta name="music:musician_description" content="Simon &amp; Garfunkel"/>')).toBe("Simon & Garfunkel");
    expect(spotifyArtistFromHtml('<meta name="music:musician_description" content="Guns N&#x27; Roses"/>')).toBe("Guns N' Roses");
  });

  it("is empty when the page doesn't say", () => {
    expect(spotifyArtistFromHtml("<html></html>")).toBe("");
  });
});

describe("parseMusicUrl: YouTube and YouTube Music", () => {
  it.each([
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abcDEF123",
    "https://music.youtube.com/watch?v=dQw4w9WgXcQ&list=RDAMVMdQw4w9WgXcQ",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://youtube.com/watch?v=dQw4w9WgXcQ&feature=shared",
    "https://m.youtube.com/watch?v=dQw4w9WgXcQ&pp=ygUJcmljayByb2xs",
    "https://youtu.be/dQw4w9WgXcQ",
    "https://youtu.be/dQw4w9WgXcQ?si=Xyz_123-abc",
    "https://www.youtube.com/watch?feature=share&v=dQw4w9WgXcQ",
    "https://WWW.YOUTUBE.COM/watch?v=dQw4w9WgXcQ",
  ])("reads the video id from %s", (url) => {
    expect(parseMusicUrl(url)).toEqual({ service: "youtube", id: "dQw4w9WgXcQ" });
  });

  it("reads a YouTube Music album playlist as an album", () => {
    expect(parseMusicUrl("https://music.youtube.com/playlist?list=OLAK5uy_nVaA0orpORfdRjNAGyfMZhGkvrYkkgMHI&si=abc")).toEqual({
      service: "youtube-album",
      url: "https://music.youtube.com/playlist?list=OLAK5uy_nVaA0orpORfdRjNAGyfMZhGkvrYkkgMHI",
    });
    expect(parseMusicUrl("https://www.youtube.com/playlist?list=OLAK5uy_nVaA0orpORfdRjNAGyfMZhGkvrYkkgMHI")).toEqual({
      service: "youtube-album",
      url: "https://music.youtube.com/playlist?list=OLAK5uy_nVaA0orpORfdRjNAGyfMZhGkvrYkkgMHI",
    });
  });

  it("reads a YouTube Music album browse page as an album", () => {
    expect(parseMusicUrl("https://music.youtube.com/browse/MPREb_4pL8gzRtw1p")).toEqual({
      service: "youtube-album",
      url: "https://music.youtube.com/browse/MPREb_4pL8gzRtw1p",
    });
  });

  it.each([
    ["someone's playlist", "https://music.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI"],
    ["a channel", "https://music.youtube.com/channel/UCiMhD4jzUqG-IgPzUmmytRQ"],
    ["a non-album browse page", "https://music.youtube.com/browse/UCiMhD4jzUqG-IgPzUmmytRQ"],
    ["the home page", "https://www.youtube.com/"],
    ["a watch link with no id", "https://www.youtube.com/watch"],
    ["a malformed id", "https://www.youtube.com/watch?v=short"],
    ["a malformed youtu.be id", "https://youtu.be/not-an-id-at-all"],
    ["a lookalike host", "https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ"],
  ])("is null for %s", (_label, url) => {
    expect(parseMusicUrl(url)).toBeNull();
  });
});

describe("parseMusicUrl: Spotify short links", () => {
  it("reads spotify.link and spotify.app.link", () => {
    expect(parseMusicUrl("https://spotify.link/hRkBrwub9xb")).toEqual({
      service: "spotify-short",
      url: "https://spotify.link/hRkBrwub9xb",
    });
    expect(parseMusicUrl("https://spotify.app.link/zLIDHxA0bKb?_p=c61329c0")).toEqual({
      service: "spotify-short",
      url: "https://spotify.app.link/zLIDHxA0bKb",
    });
  });

  it("is null for a short-link host with no code", () => {
    expect(parseMusicUrl("https://spotify.link/")).toBeNull();
    expect(parseMusicUrl("https://spotify.link/a/b")).toBeNull();
  });
});

describe("stripTrackingParams", () => {
  it.each([
    ["https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC?si=abc123&utm_source=copy-link", "https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC"],
    ["https://youtu.be/dQw4w9WgXcQ?si=Xyz_123-abc", "https://youtu.be/dQw4w9WgXcQ"],
    ["https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=abc&feature=share", "https://music.youtube.com/watch?v=dQw4w9WgXcQ"],
    ["https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_x&pp=ygU&t=42", "https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=OLAK5uy_x"],
    ["https://music.apple.com/us/album/folklore/1527883677?i=1527883692&ls=1&uo=4", "https://music.apple.com/us/album/folklore/1527883677?i=1527883692"],
    ["https://open.spotify.com/track/abc#section", "https://open.spotify.com/track/abc"],
    ["https://spotify.link/hRkBrwub9xb", "https://spotify.link/hRkBrwub9xb"],
  ])("%s", (url, clean) => {
    expect(stripTrackingParams(url)).toBe(clean);
  });

  it("returns unparseable input unchanged", () => {
    expect(stripTrackingParams("not a url")).toBe("not a url");
  });
});

describe("extractMusicUrl: real share texts", () => {
  it.each([
    [
      "YouTube Music",
      "Listen to Never Gonna Give You Up by Rick Astley on YouTube Music https://music.youtube.com/watch?v=dQw4w9WgXcQ&si=AbC-123_xyz",
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    ],
    ["YouTube", "https://youtu.be/dQw4w9WgXcQ?si=Xyz_123-abc", "https://youtu.be/dQw4w9WgXcQ"],
    [
      "Spotify",
      "Lovely Day · Bill Withers https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh?si=7b1c2d3e4f5a6b7c",
      "https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh",
    ],
    ["Spotify short link", "Lovely Day · Bill Withers https://spotify.link/hRkBrwub9xb", "https://spotify.link/hRkBrwub9xb"],
    ["a link in parentheses", "this one (https://youtu.be/dQw4w9WgXcQ)", "https://youtu.be/dQw4w9WgXcQ"],
    ["a link ending a sentence", "Listen: https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh.", "https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh"],
    [
      "a non-music link first",
      "see https://example.com/page and https://music.youtube.com/watch?v=dQw4w9WgXcQ",
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ",
    ],
    [
      "a Spotify playlist then a track",
      "https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M then https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh",
      "https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh",
    ],
    ["a newline before the link", "Bohemian Rhapsody\nhttps://youtu.be/fJ9rUzIMcZQ", "https://youtu.be/fJ9rUzIMcZQ"],
  ])("from %s", (_label, text, url) => {
    expect(extractMusicUrl(text)).toBe(url);
  });

  it("is null for a YouTube channel or playlist that names no song", () => {
    expect(extractMusicUrl("my mix https://music.youtube.com/playlist?list=PLFgquLnL59alCl_2TQvOiD5Vgm1hCaGSI")).toBeNull();
  });
});

describe("musicUrlFromShare", () => {
  it("prefers the shared link", () => {
    expect(musicUrlFromShare("https://youtu.be/dQw4w9WgXcQ?si=x", "Listen https://youtu.be/fJ9rUzIMcZQ")).toBe("https://youtu.be/dQw4w9WgXcQ");
  });

  it("falls back to the text when the link isn't a music one", () => {
    expect(musicUrlFromShare("https://example.com/", "https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh?si=1")).toBe(
      "https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh"
    );
    expect(musicUrlFromShare(null, "Listen to X on YouTube Music https://music.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "https://music.youtube.com/watch?v=dQw4w9WgXcQ"
    );
  });

  it("is null with nothing to read", () => {
    expect(musicUrlFromShare(null, null)).toBeNull();
    expect(musicUrlFromShare(undefined, "just words")).toBeNull();
  });
});

describe("metaContent", () => {
  it("reads either attribute order and decodes", () => {
    expect(metaContent('<meta property="og:title" content="Rumours">', "og:title")).toBe("Rumours");
    expect(metaContent('<meta content="Simon &amp; Garfunkel" name="og:title"/>', "og:title")).toBe("Simon & Garfunkel");
    expect(metaContent("<html></html>", "og:title")).toBe("");
  });
});

describe("spotifyUrlFromShortLinkHtml", () => {
  it("reads og:url", () => {
    const html =
      '<meta property="al:ios:url" content="spotify://track/abc"/><meta property="og:url" content="https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw?si&#x3D;kSFe&amp;utm_source&#x3D;copy-link" />';
    expect(spotifyUrlFromShortLinkHtml(html)).toBe("https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw");
  });

  it("falls back to a URL in the redirect script", () => {
    const html = '<script>window.location = "https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw?si=abc";</script>';
    expect(spotifyUrlFromShortLinkHtml(html)).toBe("https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw");
  });

  it("is null for a page that names no Spotify URL", () => {
    expect(spotifyUrlFromShortLinkHtml("<title>Spotify</title>")).toBeNull();
  });
});

describe("youtubeAlbumFromHtml", () => {
  it("reads the album and artist", () => {
    const html = '<meta property="og:title" content="Rumours"><meta property="og:description" content="Album • Fleetwood Mac">';
    expect(youtubeAlbumFromHtml(html)).toEqual({ album: "Rumours", artist: "Fleetwood Mac" });
    const ep = '<meta property="og:title" content="Pink Moon EP"><meta property="og:description" content="EP • Nick Drake • 1972">';
    expect(youtubeAlbumFromHtml(ep)).toEqual({ album: "Pink Moon EP", artist: "Nick Drake" });
  });

  it("is null for a page that isn't an album", () => {
    const html = '<meta property="og:title" content="Never Gonna Give You Up"><meta property="og:description" content="Rick Astley">';
    expect(youtubeAlbumFromHtml(html)).toBeNull();
  });
});

// ── Network paths, with fetch mocked ─────────────────────────────────────────

interface FakeResponse {
  ok?: boolean;
  url?: string;
  body?: string;
  json?: unknown;
}

/** Stubs fetch: the first route whose key the requested URL contains answers. */
function stubFetch(routes: Record<string, FakeResponse | Error>) {
  const fetchMock = vi.fn(async (input: string) => {
    const key = Object.keys(routes).find((k) => input.includes(k));
    if (!key) throw new Error(`unexpected fetch ${input}`);
    const r = routes[key];
    if (r instanceof Error) throw r;
    return {
      ok: r.ok ?? true,
      status: r.ok === false ? 404 : 200,
      url: r.url ?? input,
      text: async () => r.body ?? JSON.stringify(r.json ?? {}),
      json: async () => r.json ?? JSON.parse(r.body ?? "{}"),
    };
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const itunesTrack = (trackId: number, trackName: string, artistName: string, collectionName = "Album") => ({
  trackId,
  trackName,
  artistName,
  collectionName,
  artworkUrl100: "https://is1-ssl.mzstatic.com/x/100x100bb.jpg",
  trackTimeMillis: 200000,
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("resolveSpotifyShortLink", () => {
  it("returns where the redirects ended, without tracking", async () => {
    stubFetch({
      "spotify.link/hRkBrwub9xb": {
        url: "https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw?si=kSFe&utm_source=copy-link&_branch_match_id=1",
        body: "<html>track page</html>",
      },
    });
    await expect(resolveSpotifyShortLink("https://spotify.link/hRkBrwub9xb")).resolves.toBe(
      "https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw"
    );
  });

  it("reads the link's own page when it doesn't redirect", async () => {
    stubFetch({
      "spotify.link/abc123": {
        url: "https://spotify.link/abc123",
        body: '<meta property="og:url" content="https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw?si&#x3D;x" />',
      },
    });
    await expect(resolveSpotifyShortLink("https://spotify.link/abc123")).resolves.toBe(
      "https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw"
    );
  });

  it("is null when the link goes to the App Store", async () => {
    stubFetch({
      "spotify.link/expired": {
        url: "https://apps.apple.com/us/app/spotify-music-and-podcasts/id324684580",
        body: '<a href="https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw">not this</a>',
      },
    });
    await expect(resolveSpotifyShortLink("https://spotify.link/expired")).resolves.toBeNull();
  });

  it("is null on a network failure or an error page", async () => {
    stubFetch({ "spotify.link/offline": new TypeError("Network request failed") });
    await expect(resolveSpotifyShortLink("https://spotify.link/offline")).resolves.toBeNull();
    stubFetch({ "spotify.link/gone": { ok: false, url: "https://spotify.link/gone", body: "" } });
    await expect(resolveSpotifyShortLink("https://spotify.link/gone")).resolves.toBeNull();
  });
});

describe("lookupSongFromUrl", () => {
  it("finds a YouTube Music song in the catalog", async () => {
    const fetchMock = stubFetch({
      "youtube.com/oembed": {
        json: {
          title: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)",
          author_name: "Rick Astley",
        },
      },
      "itunes.apple.com/search": {
        json: {
          results: [
            itunesTrack(1, "Never Gonna Give You Up (Cover)", "Some Band"),
            itunesTrack(2, "Never Gonna Give You Up", "Rick Astley", "Whenever You Need Somebody"),
          ],
        },
      },
    });
    const result = await lookupSongFromUrl("https://music.youtube.com/watch?v=dQw4w9WgXcQ");
    expect(result.song?.appleMusicId).toBe("2");
    expect(result.candidates).toBeUndefined();
    // oEmbed is asked about the bare watch URL (no si, no list).
    expect(fetchMock.mock.calls[0][0]).toContain(encodeURIComponent("https://www.youtube.com/watch?v=dQw4w9WgXcQ"));
    expect(new URL(String(fetchMock.mock.calls[1][0])).searchParams.get("term")).toBe("Never Gonna Give You Up Rick Astley");
  });

  it("comes back empty when the match isn't sure", async () => {
    stubFetch({
      "youtube.com/oembed": { json: { title: "Don't Stop Believin' (Lyrics)", author_name: "Lyrics Hub" } },
      "itunes.apple.com/search": {
        json: { results: [itunesTrack(3, "Don't Stop Believin'", "Journey"), itunesTrack(4, "Don't Stop Believin'", "Glee Cast")] },
      },
    });
    await expect(lookupSongFromUrl("https://youtu.be/1k8craCGpgs")).resolves.toEqual({ song: null });
  });

  it("comes back empty when oEmbed fails", async () => {
    stubFetch({ "youtube.com/oembed": { ok: false } });
    await expect(lookupSongFromUrl("https://youtu.be/dQw4w9WgXcQ")).resolves.toEqual({ song: null });
  });

  it("offers a YouTube Music album's songs to pick from", async () => {
    stubFetch({
      "music.youtube.com/playlist": {
        body: '<meta property="og:title" content="Rumours"><meta property="og:description" content="Album • Fleetwood Mac">',
      },
      "itunes.apple.com/search": {
        json: {
          results: [
            itunesTrack(10, "Dreams", "Fleetwood Mac", "Rumours"),
            itunesTrack(11, "Dreams", "Fleetwood Mac", "Greatest Hits"),
            itunesTrack(12, "Go Your Own Way", "Fleetwood Mac", "Rumours"),
            itunesTrack(14, "Dreams", "Fleetwood Mac", "Rumours (Super Deluxe Edition)"),
            itunesTrack(13, "Rumours", "Someone Else", "Rumours"),
          ],
        },
      },
    });
    const result = await lookupSongFromUrl("https://music.youtube.com/playlist?list=OLAK5uy_nVaA0orpORfdRjNAGyfMZhGkvrYkkgMHI");
    expect(result.song?.appleMusicId).toBe("10");
    expect(result.candidates?.map((s) => s.appleMusicId)).toEqual(["10", "12"]);
  });

  it("resolves a Spotify short link and takes the Spotify path", async () => {
    stubFetch({
      "spotify.link/hRkBrwub9xb": { url: "https://open.spotify.com/track/7xtG2Kac0KPcd1ThPEGbZw?si=abc" },
      "open.spotify.com/oembed": { json: { title: "Lovely Day", author_name: "Bill Withers" } },
      "itunes.apple.com/search": { json: { results: [itunesTrack(20, "Lovely Day", "Bill Withers")] } },
    });
    const result = await lookupSongFromUrl("https://spotify.link/hRkBrwub9xb");
    expect(result.song?.appleMusicId).toBe("20");
  });

  it("comes back empty for a short link that isn't a track", async () => {
    stubFetch({
      "spotify.link/jam": { url: "https://apps.apple.com/app/id324684580", body: "" },
    });
    await expect(lookupSongFromUrl("https://spotify.link/jam")).resolves.toEqual({ song: null });
  });
});
