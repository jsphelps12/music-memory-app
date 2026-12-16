import { describe, it, expect, vi } from "vitest";
import {
  DURATION_TOLERANCE_MS,
  guessesFor,
  matchPlayingTrack,
  pickNowPlayingMatch,
  playerName,
  type PlayingTrack,
} from "../nowPlayingMatch";
import type { Song } from "@/types";

function song(id: string, title: string, artistName: string, durationMs = 200_000): Song {
  return {
    id,
    title,
    artistName,
    albumName: "",
    artworkUrl: "",
    provider: "apple_music",
    appleMusicId: id,
    spotifyId: null,
    durationMs,
  };
}

function track(over: Partial<PlayingTrack>): PlayingTrack {
  return { title: "", artist: "", durationMs: 0, packageName: "com.spotify.music", ...over };
}

describe("playerName", () => {
  it("names known players from their package", () => {
    expect(playerName("com.spotify.music")).toBe("Spotify");
    expect(playerName("com.google.android.apps.youtube.music")).toBe("YouTube Music");
    expect(playerName("com.google.android.youtube")).toBe("YouTube");
    expect(playerName("com.android.chrome")).toBe("Chrome");
    expect(playerName("com.apple.android.music", "Music")).toBe("Apple Music");
  });

  it("falls back to the phone's label, then to nothing", () => {
    expect(playerName("com.example.player", "  Poweramp ")).toBe("Poweramp");
    expect(playerName("com.example.player", null)).toBeNull();
    expect(playerName("com.example.player", "  ")).toBeNull();
  });
});

describe("guessesFor", () => {
  it("takes a music app's title and artist as they are, first", () => {
    const g = guessesFor(track({ title: "Electric Feel", artist: "MGMT" }));
    expect(g[0]).toEqual({ title: "Electric Feel", artist: "MGMT" });
  });

  it("cleans a YouTube video's title and channel", () => {
    const g = guessesFor(
      track({
        title: "Rick Astley - Never Gonna Give You Up (Official Music Video)",
        artist: "Rick Astley",
        packageName: "com.android.chrome",
      })
    );
    expect(g[0]).toEqual({ title: "Never Gonna Give You Up", artist: "Rick Astley" });
  });

  it("reads a Topic channel as the artist", () => {
    const g = guessesFor(track({ title: "Dreams", artist: "Fleetwood Mac - Topic", packageName: "com.google.android.youtube" }));
    expect(g[0]).toEqual({ title: "Dreams", artist: "Fleetwood Mac" });
  });

  it("is empty without a title", () => {
    expect(guessesFor(track({ title: "  ", artist: "MGMT" }))).toEqual([]);
  });
});

describe("pickNowPlayingMatch", () => {
  const spotify = track({ title: "Electric Feel", artist: "MGMT", durationMs: 229_000 });

  it("takes the same title, version and artist", () => {
    const results = [song("1", "Electric Feel (Justice Remix)", "MGMT"), song("2", "Electric Feel", "MGMT", 229_640)];
    expect(pickNowPlayingMatch(spotify, results)).toEqual({ kind: "match", song: results[1] });
  });

  it("prefers the closest length among sure matches", () => {
    const results = [song("1", "Electric Feel", "MGMT", 260_000), song("2", "Electric Feel", "MGMT", 229_000)];
    const picked = pickNowPlayingMatch(spotify, results);
    expect(picked.kind === "match" && picked.song.id).toBe("2");
  });

  it("prefers the title exactly as played over a bracketed edition", () => {
    const video = track({ title: "Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)", artist: "Rick Astley", durationMs: 213_000, packageName: "com.google.android.youtube" });
    const results = [
      song("1", "Never Gonna Give You Up (2022 Remaster)", "Rick Astley", 213_560),
      song("2", "Never Gonna Give You Up (Pianoforte)", "Rick Astley", 209_413),
      song("3", "Never Gonna Give You Up", "Rick Astley", 213_573),
    ];
    const picked = pickNowPlayingMatch(video, results);
    expect(picked.kind === "match" && picked.song.id).toBe("3");
  });

  it("is unsure when a music app's length is far off", () => {
    const results = [song("1", "Electric Feel", "MGMT", 229_000 + DURATION_TOLERANCE_MS + 1_000)];
    const picked = pickNowPlayingMatch(spotify, results);
    expect(picked.kind).toBe("unsure");
  });

  it("ignores a video's length (intros, outros)", () => {
    const video = track({ title: "MGMT - Electric Feel (Official HD Video)", artist: "MGMTVEVO", durationMs: 300_000, packageName: "com.google.android.youtube" });
    const picked = pickNowPlayingMatch(video, [song("1", "Electric Feel", "MGMT", 229_000)]);
    expect(picked.kind).toBe("match");
  });

  it("never takes a cover or another artist's song of the same name", () => {
    const results = [song("1", "Electric Feel", "Some Cover Band"), song("2", "Kids", "MGMT"), song("3", "Unrelated", "Someone")];
    const picked = pickNowPlayingMatch(spotify, results);
    expect(picked).toEqual({ kind: "unsure", candidates: [results[0], results[1]], query: "Electric Feel MGMT" });
  });

  it("never takes a different version", () => {
    const picked = pickNowPlayingMatch(spotify, [song("1", "Electric Feel (Live)", "MGMT")]);
    expect(picked.kind).toBe("unsure");
  });

  it("has nothing to offer when no result is close", () => {
    expect(pickNowPlayingMatch(spotify, [song("1", "Other", "Someone")])).toEqual({ kind: "none", query: "Electric Feel MGMT" });
    expect(pickNowPlayingMatch(spotify, [])).toEqual({ kind: "none", query: "Electric Feel MGMT" });
  });

  it("doesn't match a title alone (no artist)", () => {
    const noArtist = track({ title: "Electric Feel", artist: "", packageName: "com.example.player" });
    expect(pickNowPlayingMatch(noArtist, [song("1", "Electric Feel", "MGMT")]).kind).toBe("unsure");
  });

  it("caps the candidates", () => {
    const results = Array.from({ length: 9 }, (_, i) => song(String(i), "Electric Feel", `Band ${i}`));
    const picked = pickNowPlayingMatch(spotify, results);
    expect(picked.kind === "unsure" && picked.candidates.length).toBe(5);
  });
});

describe("matchPlayingTrack", () => {
  it("searches the first guess and stops at a sure match", async () => {
    const search = vi.fn(async () => [song("1", "Never Gonna Give You Up", "Rick Astley")]);
    const picked = await matchPlayingTrack(
      track({ title: "Rick Astley - Never Gonna Give You Up (Official Video)", artist: "Rick Astley", packageName: "com.android.chrome" }),
      search
    );
    expect(picked.kind).toBe("match");
    expect(search).toHaveBeenCalledTimes(1);
    expect(search).toHaveBeenCalledWith("Never Gonna Give You Up Rick Astley");
  });

  it("tries the other reading of a video title before giving up", async () => {
    const search = vi.fn(async (q: string) => (q === "Song A Artist B" ? [song("7", "Song A", "Artist B")] : []));
    // "Song A - Artist B" read as artist "Song A", title "Artist B" first.
    const picked = await matchPlayingTrack(track({ title: "Song A - Artist B", artist: "", packageName: "com.google.android.youtube" }), search);
    expect(search).toHaveBeenCalledTimes(2);
    expect(picked.kind === "match" && picked.song.id).toBe("7");
  });

  it("treats a failed search as no results", async () => {
    const picked = await matchPlayingTrack(track({ title: "Electric Feel", artist: "MGMT" }), async () => {
      throw new Error("offline");
    });
    expect(picked).toEqual({ kind: "none", query: "Electric Feel MGMT" });
  });

  it("does nothing without a title", async () => {
    const search = vi.fn(async () => []);
    expect(await matchPlayingTrack(track({ title: "" }), search)).toEqual({ kind: "none", query: "" });
    expect(search).not.toHaveBeenCalled();
  });
});
