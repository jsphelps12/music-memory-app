/**
 * lib/momentArrival.ts: when a saved moment's row animates into the Journal,
 * and whether capture is closing back to the Journal at all.
 */
import { describe, expect, it } from "vitest";
import {
  ARRIVAL_MAX_INDEX,
  ARRIVAL_NEAR_TOP,
  journalIsBeneath,
  shouldAnimateArrival,
} from "../momentArrival";

describe("shouldAnimateArrival", () => {
  const top = { index: 0, scrollY: 0, listShowing: true };

  it("animates the new first row with the list at the top", () => {
    expect(shouldAnimateArrival(top)).toBe(true);
  });

  it("still animates near the top, not once scrolled away", () => {
    expect(shouldAnimateArrival({ ...top, scrollY: ARRIVAL_NEAR_TOP })).toBe(true);
    expect(shouldAnimateArrival({ ...top, scrollY: ARRIVAL_NEAR_TOP + 1 })).toBe(false);
  });

  it("animates a backdated moment only if it lands among the first rows", () => {
    expect(shouldAnimateArrival({ ...top, index: ARRIVAL_MAX_INDEX })).toBe(true);
    expect(shouldAnimateArrival({ ...top, index: ARRIVAL_MAX_INDEX + 1 })).toBe(false);
  });

  it("doesn't animate a moment that isn't in the list", () => {
    expect(shouldAnimateArrival({ ...top, index: -1 })).toBe(false);
  });

  it("doesn't animate behind the calendar or the Shared pane", () => {
    expect(shouldAnimateArrival({ ...top, listShowing: false })).toBe(false);
  });
});

describe("journalIsBeneath", () => {
  const tabs = (active: string, index = 0) => ({
    name: "(tabs)",
    state: { index, routes: [{ name: active }] },
  });

  it("is true when capture sits on the tabs showing the Journal", () => {
    expect(journalIsBeneath({ index: 1, routes: [tabs("index"), { name: "create" }] })).toBe(true);
  });

  it("is true for tabs that haven't kept a state (first tab, the Journal)", () => {
    expect(journalIsBeneath({ index: 1, routes: [{ name: "(tabs)" }, { name: "create" }] })).toBe(true);
  });

  it("reads the active tab by its index", () => {
    const state = {
      index: 1,
      routes: [
        { name: "(tabs)", state: { index: 1, routes: [{ name: "index" }, { name: "albums" }] } },
        { name: "create" },
      ],
    };
    expect(journalIsBeneath(state)).toBe(false);
  });

  it("is false over another tab, an album or any other screen", () => {
    expect(journalIsBeneath({ routes: [tabs("reflections"), { name: "create" }] })).toBe(false);
    expect(journalIsBeneath({ routes: [tabs("index"), { name: "album/[id]" }, { name: "create" }] })).toBe(false);
    expect(journalIsBeneath({ routes: [tabs("index"), { name: "last-week" }, { name: "create" }] })).toBe(false);
  });

  it("is false with no capture in the stack, or nothing under it", () => {
    expect(journalIsBeneath({ routes: [tabs("index")] })).toBe(false);
    expect(journalIsBeneath({ routes: [{ name: "create" }] })).toBe(false);
    expect(journalIsBeneath(undefined)).toBe(false);
  });
});
