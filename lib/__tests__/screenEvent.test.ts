import { describe, it, expect } from "vitest";
import { screenEvent } from "../screenEvent";

describe("screenEvent", () => {
  it("names the route pattern, not the path", () => {
    expect(screenEvent(["friend", "[token]"], { token: "abc123secret" }).name).toBe("/friend/[token]");
    expect(screenEvent(["m", "[token]"], { token: "share-token" }).name).toBe("/m/[token]");
    expect(screenEvent(["moment", "[id]"], { id: "uuid" }).name).toBe("/moment/[id]");
  });

  it("drops route groups and names the root", () => {
    expect(screenEvent(["(tabs)", "albums"], {}).name).toBe("/albums");
    expect(screenEvent(["(tabs)"], {}).name).toBe("/");
    expect(screenEvent([], {}).name).toBe("/");
  });

  it("sends no params but a short source tag", () => {
    const e = screenEvent(["create"], {
      source: "widget",
      photos: "file:///private/photo.jpg",
      peopleNames: "Sam,Alex",
      placeLat: "40.1",
      code: "invite-code",
    });
    expect(e.properties).toEqual({ source: "widget" });
    expect(screenEvent(["create"], { source: "a very long or odd value!" }).properties).toEqual({});
    expect(screenEvent(["create"], { source: ["a", "b"] }).properties).toEqual({});
  });
});
