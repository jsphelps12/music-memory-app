/**
 * lib/momentsChanged.ts: one call tells both layers that hold moments, the
 * React Query caches and the Journal's own list. An edit hands over the saved
 * moment, so the Journal can replace its row by id.
 */
import { describe, it, expect, beforeEach } from "vitest";
import { QueryClient } from "@tanstack/react-query";
import type { Moment } from "@/types";
import { momentsChanged } from "../momentsChanged";
import { consumeTimelineStale, resetTimelineRefresh } from "../timelineRefresh";

const USER = "user-aaa";
let qc: QueryClient;

beforeEach(() => {
  resetTimelineRefresh();
  qc = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } });
  qc.setQueryData(["browseMeta", USER], []);
  qc.setQueryData(["insightMoments", USER, "mood", "happy", ["m1"]], []);
});

const invalidated = (key: readonly unknown[]) => qc.getQueryState(key)?.isInvalidated === true;

describe("momentsChanged", () => {
  it("an edit: hands the saved moment to the Journal and invalidates the caches", () => {
    const saved = { id: "m1", songTitle: "edited" } as Moment;
    momentsChanged(qc, USER, { moment: saved });
    expect(consumeTimelineStale()).toEqual({ stale: true, pendingMoments: [saved], deletedMomentIds: [] });
    expect(invalidated(["browseMeta", USER])).toBe(true);
    expect(invalidated(["insightMoments", USER, "mood", "happy", ["m1"]])).toBe(true);
  });

  it("a delete: tells the Journal which row goes", () => {
    momentsChanged(qc, USER, { deletedId: "m1" });
    expect(consumeTimelineStale()).toEqual({ stale: true, pendingMoments: [], deletedMomentIds: ["m1"] });
    expect(invalidated(["browseMeta", USER])).toBe(true);
  });

  it("with nothing to hand over: just marks the Journal stale", () => {
    momentsChanged(qc, USER);
    expect(consumeTimelineStale()).toEqual({ stale: true, pendingMoments: [], deletedMomentIds: [] });
  });
});
