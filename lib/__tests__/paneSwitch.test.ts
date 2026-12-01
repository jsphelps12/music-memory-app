import { describe, expect, it } from "vitest";
import { needsResync, restingPage } from "../paneSwitch";

describe("restingPage", () => {
  it("is the page at the left edge when nothing is scrolled past it", () => {
    expect(restingPage(0, 0)).toBe(0);
    expect(restingPage(1, 0)).toBe(1);
  });

  it("allows for float noise at the end of an animation", () => {
    expect(restingPage(1, 0.004)).toBe(1);
    expect(restingPage(0, 0.997)).toBe(1);
    expect(restingPage(1, -0.002)).toBe(1);
  });

  it("is null between pages", () => {
    expect(restingPage(0, 0.5)).toBeNull();
    expect(restingPage(0, 0.02)).toBeNull();
    expect(restingPage(0, 0.98)).toBeNull();
  });

  it("is null for a malformed event", () => {
    expect(restingPage(NaN, 0)).toBeNull();
    expect(restingPage(0, Infinity)).toBeNull();
  });
});

describe("needsResync", () => {
  it("nudges when the pager rests somewhere other than the tapped page", () => {
    expect(needsResync(1, 0, true)).toBe(true);
  });

  it("leaves a pager that got there alone", () => {
    expect(needsResync(0, 0, true)).toBe(false);
  });

  it("never nudges a pager whose scroll events haven't been seen", () => {
    expect(needsResync(1, 0, false)).toBe(false);
  });
});
