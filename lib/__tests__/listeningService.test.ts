import { describe, it, expect } from "vitest";
import {
  LISTENING_SERVICES,
  asksForMusicAccess,
  defaultListeningService,
  isListeningService,
  openInLabel,
  openInUrl,
  playbackMayAskForAccess,
} from "../listeningService";

const song = { title: "Lovely Day", artistName: "Bill Withers", appleMusicId: "391725492", spotifyId: "0bRXwKfigvpKZUurwqAlEh" };
const noIds = { ...song, appleMusicId: null, spotifyId: null };

describe("openInUrl", () => {
  it("opens the song itself when we know its id there", () => {
    expect(openInUrl("apple_music", song)).toBe("https://music.apple.com/song/391725492");
    expect(openInUrl("spotify", song)).toBe("https://open.spotify.com/track/0bRXwKfigvpKZUurwqAlEh");
  });

  it("searches by title and artist otherwise", () => {
    expect(openInUrl("apple_music", noIds)).toBe("https://music.apple.com/search?term=Lovely%20Day%20Bill%20Withers");
    expect(openInUrl("spotify", noIds)).toBe("https://open.spotify.com/search/Lovely%20Day%20Bill%20Withers");
    expect(openInUrl("youtube_music", song)).toBe("https://music.youtube.com/search?q=Lovely%20Day%20Bill%20Withers");
    expect(openInUrl("amazon_music", song)).toBe("https://music.amazon.com/search/Lovely%20Day%20Bill%20Withers");
    expect(openInUrl("tidal", song)).toBe("https://tidal.com/search?q=Lovely%20Day%20Bill%20Withers");
  });

  it("escapes what would break a path or query", () => {
    const odd = { ...noIds, title: "AC/DC? #1 & more", artistName: "  " };
    expect(openInUrl("spotify", odd)).toBe("https://open.spotify.com/search/AC%2FDC%3F%20%231%20%26%20more");
    expect(openInUrl("tidal", odd)).toBe("https://tidal.com/search?q=AC%2FDC%3F%20%231%20%26%20more");
  });

  it("has nowhere to open for Something else", () => {
    expect(openInUrl("other", song)).toBeNull();
    expect(openInLabel("other")).toBeNull();
    expect(openInLabel("youtube_music")).toBe("Open in YouTube Music");
  });

  it("covers every listed service", () => {
    for (const { type } of LISTENING_SERVICES) {
      if (type !== "other") expect(openInUrl(type, song)).toMatch(/^https:\/\//);
    }
  });
});

describe("defaults and access", () => {
  it("defaults from the catalog for people who joined before the question", () => {
    expect(defaultListeningService("spotify")).toBe("spotify");
    expect(defaultListeningService("apple_music")).toBe("apple_music");
  });

  it("asks only Apple Music listeners for Music access", () => {
    expect(LISTENING_SERVICES.filter((s) => asksForMusicAccess(s.type)).map((s) => s.type)).toEqual(["apple_music"]);
  });

  it("recognizes only the listed services", () => {
    expect(isListeningService("tidal")).toBe(true);
    expect(isListeningService("deezer")).toBe(false);
    expect(isListeningService(null)).toBe(false);
  });
});

describe("playbackMayAskForAccess", () => {
  it("never asks before the answer is read", () => {
    expect(playbackMayAskForAccess({ loaded: false, service: null })).toBe(false);
    expect(playbackMayAskForAccess({ loaded: false, service: "apple_music" })).toBe(false);
  });

  it("asks Apple Music listeners, and accounts that never answered", () => {
    expect(playbackMayAskForAccess({ loaded: true, service: "apple_music" })).toBe(true);
    expect(playbackMayAskForAccess({ loaded: true, service: null })).toBe(true);
  });

  it("never asks someone who listens elsewhere", () => {
    for (const s of ["spotify", "youtube_music", "amazon_music", "tidal", "other"] as const) {
      expect(playbackMayAskForAccess({ loaded: true, service: s })).toBe(false);
    }
  });
});
