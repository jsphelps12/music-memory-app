/**
 * The onboarding bug (2026-11-13): a new user saved two moments in onboarding,
 * tapped "Go to my timeline", and saw "No moments yet". The timeline prefetch
 * had fired at sign-up, before the moments existed; the Journal tab mounted for
 * the first time after onboarding, consumed the stale flag onboarding set, and
 * still painted the empty prefetch. planFocusFetch makes that flag count on the
 * first load too.
 */
import { describe, it, expect, beforeEach } from "vitest";
import {
  planFocusFetch,
  markTimelineStale,
  consumeTimelineStale,
  resetTimelineRefresh,
  markTimelineDeleted,
  lastTimelineMarkAt,
  setListNotice,
  consumeListNotice,
  expectArrival,
  claimArrival,
  takeUnclaimedArrival,
} from "../timelineRefresh";
import type { Moment } from "@/types";

const COOLDOWN = 30_000;

describe("planFocusFetch", () => {
  it("bypasses the prefetch on first load when the timeline was marked stale (onboarding)", () => {
    expect(planFocusFetch({ hasFetched: false, stale: true, elapsedMs: 0, cooldownMs: COOLDOWN })).toBe(
      "initial_fresh"
    );
  });

  it("uses the prefetch on a plain first load", () => {
    expect(planFocusFetch({ hasFetched: false, stale: false, elapsedMs: 0, cooldownMs: COOLDOWN })).toBe(
      "initial"
    );
  });

  it("refreshes when stale, even inside the cooldown", () => {
    expect(planFocusFetch({ hasFetched: true, stale: true, elapsedMs: 1_000, cooldownMs: COOLDOWN })).toBe(
      "refresh"
    );
  });

  it("refreshes once the cooldown has elapsed", () => {
    expect(
      planFocusFetch({ hasFetched: true, stale: false, elapsedMs: COOLDOWN, cooldownMs: COOLDOWN })
    ).toBe("refresh");
  });

  it("does nothing inside the cooldown when nothing changed", () => {
    expect(
      planFocusFetch({ hasFetched: true, stale: false, elapsedMs: COOLDOWN - 1, cooldownMs: COOLDOWN })
    ).toBe("none");
  });
});

describe("timeline stale flag", () => {
  beforeEach(() => resetTimelineRefresh());

  it("reads once, then resets", () => {
    markTimelineStale();
    expect(consumeTimelineStale().stale).toBe(true);
    expect(consumeTimelineStale().stale).toBe(false);
  });

  it("keeps every saved moment until consumed, one per id, the latest version", () => {
    const a1 = { id: "a", songTitle: "1" } as Moment;
    const b = { id: "b" } as Moment;
    const a2 = { id: "a", songTitle: "2" } as Moment;
    markTimelineStale(a1);
    markTimelineStale(b);
    markTimelineStale(a2);
    expect(consumeTimelineStale()).toEqual({ stale: true, pendingMoments: [b, a2], deletedMomentIds: [] });
    expect(consumeTimelineStale()).toEqual({ stale: false, pendingMoments: [], deletedMomentIds: [] });
  });

  it("keeps every deleted id, and a deleted moment is no longer pending", () => {
    markTimelineStale({ id: "a" } as Moment);
    markTimelineDeleted("a");
    markTimelineDeleted("b");
    markTimelineDeleted("b");
    expect(consumeTimelineStale()).toEqual({ stale: true, pendingMoments: [], deletedMomentIds: ["a", "b"] });
  });

  it("is cleared on sign-out", () => {
    markTimelineStale({ id: "a" } as Moment);
    markTimelineDeleted("b");
    resetTimelineRefresh();
    expect(consumeTimelineStale()).toEqual({ stale: false, pendingMoments: [], deletedMomentIds: [] });
  });
});

describe("lastTimelineMarkAt (prefetch age check)", () => {
  beforeEach(() => resetTimelineRefresh());

  it("is 0 until something is marked", () => {
    expect(lastTimelineMarkAt()).toBe(0);
  });

  it("records the time of the last mark or delete, and survives consuming", () => {
    const before = Date.now();
    markTimelineStale();
    expect(lastTimelineMarkAt()).toBeGreaterThanOrEqual(before);
    consumeTimelineStale();
    expect(lastTimelineMarkAt()).toBeGreaterThanOrEqual(before);

    resetTimelineRefresh();
    markTimelineDeleted("x");
    expect(lastTimelineMarkAt()).toBeGreaterThanOrEqual(before);
  });

  it("is cleared on sign-out", () => {
    markTimelineStale();
    resetTimelineRefresh();
    expect(lastTimelineMarkAt()).toBe(0);
  });
});

describe("list notice", () => {
  beforeEach(() => resetTimelineRefresh());

  it("is consumed once", () => {
    setListNotice("Saved on your phone.");
    expect(consumeListNotice()).toBe("Saved on your phone.");
    expect(consumeListNotice()).toBeNull();
  });

  it("is dropped on sign-out (resetTimelineRefresh)", () => {
    setListNotice("Saved on your phone.");
    resetTimelineRefresh();
    expect(consumeListNotice()).toBeNull();
  });

  it("doesn't touch the stale flag", () => {
    setListNotice("x");
    expect(consumeTimelineStale().stale).toBe(false);
  });
});

describe("arrival hand-over (one success haptic per save)", () => {
  beforeEach(() => resetTimelineRefresh());
  const WITHIN = 1_000;

  it("the Journal claims it once; capture's fallback then finds nothing to do", () => {
    expectArrival("m1", 0);
    expect(claimArrival(WITHIN, 100)).toBe("m1");
    expect(claimArrival(WITHIN, 200)).toBeNull();
    expect(takeUnclaimedArrival("m1")).toBe(false);
  });

  it("unclaimed, the fallback takes it, and a late Journal focus doesn't land it", () => {
    expectArrival("m1", 0);
    expect(takeUnclaimedArrival("m1")).toBe(true);
    expect(claimArrival(WITHIN, 50)).toBeNull();
  });

  it("a claim after the window is dropped (its haptic came from the fallback)", () => {
    expectArrival("m1", 0);
    expect(claimArrival(WITHIN, WITHIN + 1)).toBeNull();
  });

  it("a newer save's arrival isn't taken by an older save's fallback", () => {
    expectArrival("m1", 0);
    expectArrival("m2", 10);
    expect(takeUnclaimedArrival("m1")).toBe(false);
    expect(claimArrival(WITHIN, 20)).toBe("m2");
  });

  it("is forgotten on sign-out", () => {
    expectArrival("m1", 0);
    resetTimelineRefresh();
    expect(claimArrival(WITHIN, 1)).toBeNull();
  });
});

