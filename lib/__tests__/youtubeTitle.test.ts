import { describe, it, expect } from "vitest";
import {
  artistFromChannel,
  artistMatches,
  cleanYouTubeTitle,
  pickYouTubeMatch,
  searchQueryFor,
} from "../youtubeTitle";

/** The best guess for a title and channel. */
function best(title: string, channel?: string) {
  return cleanYouTubeTitle(title, channel)[0];
}

describe("cleanYouTubeTitle", () => {
  describe("Artist - Song uploads", () => {
    it.each([
      ["Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)", "Rick Astley", "Never Gonna Give You Up", "Rick Astley"],
      ["Queen – Bohemian Rhapsody (Official Video Remastered)", "Queen Official", "Bohemian Rhapsody", "Queen"],
      ["The Weeknd - Blinding Lights (Official Video)", "TheWeekndVEVO", "Blinding Lights", "The Weeknd"],
      ["Adele - Hello (Official Music Video)", "AdeleVEVO", "Hello", "Adele"],
      ["Fleetwood Mac - Dreams (Official Music Video) [HD]", "Fleetwood Mac", "Dreams", "Fleetwood Mac"],
      ["Billie Eilish - bad guy (Official Audio)", "BillieEilishVEVO", "bad guy", "Billie Eilish"],
      ["Coldplay - Yellow (Official Video)", "Coldplay", "Yellow", "Coldplay"],
      ["Daft Punk - Get Lucky (Official Audio) ft. Pharrell Williams, Nile Rodgers", "Daft Punk", "Get Lucky", "Daft Punk"],
      ["Mark Ronson - Uptown Funk (Official Video) ft. Bruno Mars", "Mark Ronson", "Uptown Funk", "Mark Ronson"],
      ["Rihanna - Umbrella (Orange Version) ft. JAY-Z", "Rihanna", "Umbrella (Orange Version)", "Rihanna"],
      ["Calvin Harris feat. Rihanna - This Is What You Came For (Official Video)", "CalvinHarrisVEVO", "This Is What You Came For", "Calvin Harris"],
      ["Arctic Monkeys - Do I Wanna Know? (Official Video)", "ArcticMonkeysVEVO", "Do I Wanna Know?", "Arctic Monkeys"],
      ["Bob Marley & The Wailers - Three Little Birds (Official Music Video)", "Bob Marley", "Three Little Birds", "Bob Marley & The Wailers"],
      ["Bad Bunny - Tití Me Preguntó (Video Oficial) | Un Verano Sin Ti", "Bad Bunny", "Tití Me Preguntó - Un Verano Sin Ti", "Bad Bunny"],
      ["Gorillaz - Feel Good Inc. (Official Video)", "Gorillaz", "Feel Good Inc.", "Gorillaz"],
      ["Guns N' Roses - Sweet Child O' Mine (Official Music Video)", "Guns N' Roses", "Sweet Child O' Mine", "Guns N' Roses"],
      ["Kendrick Lamar - HUMBLE. (Official Video)", "KendrickLamarVEVO", "HUMBLE.", "Kendrick Lamar"],
      ["Tame Impala - The Less I Know The Better (Official Video) #tameimpala", "Tame Impala", "The Less I Know The Better", "Tame Impala"],
      ["Dua Lipa — Levitating [Official Lyrics Video]", "Dua Lipa", "Levitating", "Dua Lipa"],
      ["Taylor Swift - Clean", "Taylor Swift", "Clean", "Taylor Swift"],
      ["Cardi B - Up [Official Music Video]", "Cardi B", "Up", "Cardi B"],
      ["Oasis - Live Forever (Official HD Remastered Video)", "Oasis", "Live Forever", "Oasis"],
    ])("%s", (raw, channel, title, artist) => {
      expect(best(raw, channel)).toEqual({ title, artist });
    });

    it("drops trailing noise segments after the song", () => {
      expect(best("Hozier - Take Me To Church - Official Video", "Hozier")).toEqual({ title: "Take Me To Church", artist: "Hozier" });
      expect(best("Lorde - Royals | Lyrics", "Lyrics Vault")).toEqual({ title: "Royals", artist: "Lorde" });
      expect(best("The Beatles - Let It Be - Remastered 2009", "The Beatles")).toEqual({ title: "Let It Be", artist: "The Beatles" });
    });

    it("keeps the version a dash segment names", () => {
      expect(best("Nirvana - Come As You Are - Live", "Nirvana")).toEqual({ title: "Come As You Are (Live)", artist: "Nirvana" });
      expect(best("Queen - Bohemian Rhapsody - Live Aid 1985", "Queen Official")).toEqual({
        title: "Bohemian Rhapsody (Live Aid 1985)",
        artist: "Queen",
      });
      expect(best("Ed Sheeran - Perfect (Official Acoustic Video)", "Ed Sheeran")).toEqual({ title: "Perfect (Acoustic)", artist: "Ed Sheeran" });
      expect(best("MGMT - Electric Feel (Justice Remix)", "MGMT")).toEqual({ title: "Electric Feel (Justice Remix)", artist: "MGMT" });
    });

    it("offers the swapped reading too, first when the channel names the right half", () => {
      const guesses = cleanYouTubeTitle("Blinding Lights - The Weeknd", "The Weeknd");
      expect(guesses[0]).toEqual({ title: "Blinding Lights", artist: "The Weeknd" });
      expect(guesses[1]).toEqual({ title: "The Weeknd", artist: "Blinding Lights" });

      const forward = cleanYouTubeTitle("Lizzo - Juice", "Some Uploader");
      expect(forward).toEqual([
        { title: "Juice", artist: "Lizzo" },
        { title: "Lizzo", artist: "Juice" },
      ]);
    });
  });

  describe("Topic channels (YouTube Music's own uploads)", () => {
    it("takes the title as is and the artist from the channel", () => {
      expect(cleanYouTubeTitle("Gold Dust Woman (2004 Remaster)", "Fleetwood Mac - Topic")).toEqual([
        { title: "Gold Dust Woman", artist: "Fleetwood Mac" },
      ]);
      expect(cleanYouTubeTitle("Don't Stop (2004 Remaster)", "Fleetwood Mac - Topic")).toEqual([
        { title: "Don't Stop", artist: "Fleetwood Mac" },
      ]);
    });

    it("doesn't split a Topic title on its dash", () => {
      expect(best("Here Comes The Sun - Remastered 2009", "The Beatles - Topic")).toEqual({
        title: "Here Comes The Sun - Remastered 2009",
        artist: "The Beatles",
      });
    });

    it("keeps a version and drops a featured artist", () => {
      expect(best("Electric Feel (Justice Remix)", "MGMT - Topic")).toEqual({ title: "Electric Feel (Justice Remix)", artist: "MGMT" });
      expect(best("Señorita (feat. Camila Cabello)", "Shawn Mendes - Topic")).toEqual({ title: "Señorita", artist: "Shawn Mendes" });
    });
  });

  describe("song-only titles", () => {
    it("uses the channel as the artist", () => {
      expect(best("bad guy", "Billie Eilish")).toEqual({ title: "bad guy", artist: "Billie Eilish" });
      expect(best("Shape of You (Lyrics)", "Ed Sheeran")).toEqual({ title: "Shape of You", artist: "Ed Sheeran" });
    });

    it("strips unbracketed trailing noise only when it's clearly noise", () => {
      expect(best("Dynamite Official MV", "HYBE LABELS").title).toBe("Dynamite");
      expect(best("Feel the Music", "Someone").title).toBe("Feel the Music");
      expect(best("Video Games", "Lana Del Rey").title).toBe("Video Games");
      expect(best("Right Now", "Van Halen").title).toBe("Right Now");
    });

    it("has a null artist with no channel", () => {
      expect(best("Halo (Official Video)")).toEqual({ title: "Halo", artist: null });
    });
  });

  describe("quoted song names", () => {
    it.each([
      ["BTS (방탄소년단) 'Dynamite' Official MV", "HYBE LABELS", "Dynamite", "BTS"],
      ["BLACKPINK - 'Shut Down' M/V", "BLACKPINK", "Shut Down", "BLACKPINK"],
      ["YOASOBI「アイドル」Official Music Video", "Ayase / YOASOBI", "アイドル", "YOASOBI"],
      ["NewJeans (뉴진스) 'Super Shy' Official MV", "HYBE LABELS", "Super Shy", "NewJeans"],
    ])("%s", (raw, channel, title, artist) => {
      expect(best(raw, channel)).toEqual({ title, artist });
    });

    it("isn't fooled by apostrophes", () => {
      expect(best("Rock 'n' Roll Star", "Oasis")).toEqual({ title: "Rock 'n' Roll Star", artist: "Oasis" });
      expect(best("Don't Stop Me Now", "Queen Official")).toEqual({ title: "Don't Stop Me Now", artist: "Queen" });
    });
  });

  it("is empty for an empty or all-noise title", () => {
    expect(cleanYouTubeTitle("", "Someone")).toEqual([]);
    expect(cleanYouTubeTitle("   ", "Someone")).toEqual([]);
    expect(cleanYouTubeTitle("(Official Video)", "Someone")).toEqual([]);
  });
});

describe("artistFromChannel", () => {
  it.each([
    ["Fleetwood Mac - Topic", "Fleetwood Mac"],
    ["TaylorSwiftVEVO", "Taylor Swift"],
    ["Queen Official", "Queen"],
    ["Ed Sheeran", "Ed Sheeran"],
    ["Official Rick Astley", "Rick Astley"],
    ["Coldplay - Official", "Coldplay"],
    ["VEVO", "VEVO"],
  ])("%s → %s", (channel, artist) => {
    expect(artistFromChannel(channel)).toBe(artist);
  });

  it("is null for nothing", () => {
    expect(artistFromChannel("")).toBeNull();
    expect(artistFromChannel(undefined)).toBeNull();
  });
});

describe("artistMatches", () => {
  it("matches the same artist written differently", () => {
    expect(artistMatches("The Weeknd", "Weeknd")).toBe(true);
    expect(artistMatches("Beyoncé", "Beyonce")).toBe(true);
    expect(artistMatches("Guns N' Roses", "Guns N Roses")).toBe(true);
    expect(artistMatches("Taylor Swift", "TaylorSwift")).toBe(true);
  });

  it("matches one named artist of several", () => {
    expect(artistMatches("Calvin Harris & Rihanna", "Rihanna")).toBe(true);
    expect(artistMatches("Daft Punk", "Daft Punk feat. Pharrell Williams")).toBe(true);
    expect(artistMatches("Anitta", "Anitta x Cardi B")).toBe(true);
  });

  it("doesn't match a different artist", () => {
    expect(artistMatches("Glee Cast", "Journey")).toBe(false);
    expect(artistMatches("Lyrics Vault", "Lorde")).toBe(false);
    expect(artistMatches("X", "Y")).toBe(false);
    expect(artistMatches("", "Adele")).toBe(false);
  });
});

describe("pickYouTubeMatch", () => {
  const song = (title: string, artistName: string) => ({ title, artistName });

  it("picks the same song by the same artist", () => {
    const results = [
      song("Never Gonna Give You Up (Cover)", "Some Band"),
      song("Never Gonna Give You Up", "Rick Astley"),
    ];
    expect(pickYouTubeMatch(results, cleanYouTubeTitle("Rick Astley - Never Gonna Give You Up (Official Video) (4K Remaster)", "Rick Astley")))
      .toBe(results[1]);
  });

  it("ignores catalog suffixes like Remastered and feat.", () => {
    const results = [song("Dreams (2004 Remaster)", "Fleetwood Mac"), song("Umbrella (feat. JAY-Z)", "Rihanna")];
    expect(pickYouTubeMatch(results, [{ title: "Dreams", artist: "Fleetwood Mac" }])).toBe(results[0]);
    expect(pickYouTubeMatch(results, [{ title: "Umbrella", artist: "Rihanna" }])).toBe(results[1]);
  });

  it("won't take a cover, a different version or a different song", () => {
    const results = [
      song("Don't Stop Believin'", "Glee Cast"),
      song("Bohemian Rhapsody (Live Aid)", "Queen"),
      song("Hello", "Lionel Richie"),
    ];
    expect(pickYouTubeMatch(results, [{ title: "Don't Stop Believin'", artist: "Journey" }])).toBeNull();
    expect(pickYouTubeMatch(results, [{ title: "Bohemian Rhapsody", artist: "Queen" }])).toBeNull();
    expect(pickYouTubeMatch(results, [{ title: "Hello", artist: "Adele" }])).toBeNull();
  });

  it("matches a live version to a live version", () => {
    const results = [song("Come As You Are", "Nirvana"), song("Come As You Are (Live)", "Nirvana")];
    expect(pickYouTubeMatch(results, [{ title: "Come As You Are (Live)", artist: "Nirvana" }])).toBe(results[1]);
    expect(pickYouTubeMatch(results, [{ title: "Come As You Are", artist: "Nirvana" }])).toBe(results[0]);
  });

  it("never matches on a title alone", () => {
    expect(pickYouTubeMatch([song("Halo", "Beyoncé")], [{ title: "Halo", artist: null }])).toBeNull();
  });

  it("tries the swapped reading", () => {
    const results = [song("Juice", "Lizzo")];
    expect(pickYouTubeMatch(results, cleanYouTubeTitle("Juice - Lizzo", "Uploader"))).toBe(results[0]);
  });

  it("is null for no results", () => {
    expect(pickYouTubeMatch([], [{ title: "Hello", artist: "Adele" }])).toBeNull();
  });
});

describe("searchQueryFor", () => {
  it("joins the title and artist", () => {
    expect(searchQueryFor({ title: "Dreams", artist: "Fleetwood Mac" })).toBe("Dreams Fleetwood Mac");
    expect(searchQueryFor({ title: "Halo", artist: null })).toBe("Halo");
  });
});
