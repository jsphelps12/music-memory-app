import { describe, it, expect } from "vitest";
import { analyticsIdentityAction } from "../analyticsIdentity";

const ANON = "anon-1";

describe("analyticsIdentityAction", () => {
  it("keeps an anonymous visitor when nobody is signed in (every launch before sign-in)", () => {
    expect(analyticsIdentityAction(ANON, ANON, null)).toBe("keep");
  });

  it("keeps an anonymous visitor who signs up, so install and sign-up stay one person", () => {
    expect(analyticsIdentityAction(ANON, ANON, "u1")).toBe("keep");
  });

  it("resets when a signed-in person signs out", () => {
    expect(analyticsIdentityAction("u1", ANON, null)).toBe("reset");
  });

  it("resets before a different person is identified", () => {
    expect(analyticsIdentityAction("u1", ANON, "u2")).toBe("reset");
  });

  it("keeps the same person signing back in", () => {
    expect(analyticsIdentityAction("u1", ANON, "u1")).toBe("keep");
  });

  it("keeps when PostHog's storage hasn't loaded (ids read as empty)", () => {
    expect(analyticsIdentityAction("", "", null)).toBe("keep");
    expect(analyticsIdentityAction("", "", "u1")).toBe("keep");
  });
});
