import { describe, it, expect, vi } from "vitest";
import { appliesTo, createCleanupRegistry } from "../cleanupRegistry";

describe("createCleanupRegistry", () => {
  it("runs every entry with the context, all at once", async () => {
    const reg = createCleanupRegistry();
    const order: string[] = [];
    let releaseSlow: () => void = () => {};
    reg.register({
      name: "slow",
      clear: () =>
        new Promise<void>((resolve) => {
          releaseSlow = () => {
            order.push("slow");
            resolve();
          };
        }),
    });
    const fast = vi.fn(() => order.push("fast"));
    reg.register({ name: "fast", clear: fast });
    const done = reg.run({ reason: "sign_out", userId: "u1" });
    // The fast one doesn't wait for the slow one.
    await Promise.resolve();
    expect(fast).toHaveBeenCalledWith({ reason: "sign_out", userId: "u1" });
    releaseSlow();
    expect(await done).toEqual([]);
    expect(order).toEqual(["fast", "slow"]);
  });

  it("skips keepOnSessionLoss entries only when the session was lost", async () => {
    const reg = createCleanupRegistry();
    const kept = vi.fn();
    const always = vi.fn();
    reg.register({ name: "drafts", keepOnSessionLoss: true, clear: kept });
    reg.register({ name: "cache", clear: always });

    await reg.run({ reason: "session_lost", userId: "u1" });
    expect(kept).not.toHaveBeenCalled();
    expect(always).toHaveBeenCalledTimes(1);

    await reg.run({ reason: "sign_out", userId: "u1" });
    expect(kept).toHaveBeenCalledTimes(1);
    expect(always).toHaveBeenCalledTimes(2);
  });

  it("a failing entry, thrown or rejected, doesn't stop the others and is named", async () => {
    const reg = createCleanupRegistry();
    const after = vi.fn();
    reg.register({
      name: "throws",
      clear: () => {
        throw new Error("sync");
      },
    });
    reg.register({ name: "rejects", clear: () => Promise.reject(new Error("async")) });
    reg.register({ name: "fine", clear: after });
    await expect(reg.run({ reason: "sign_out" })).resolves.toEqual(["throws", "rejects"]);
    expect(after).toHaveBeenCalled();
  });

  it("refuses a name twice", () => {
    const reg = createCleanupRegistry();
    reg.register({ name: "a", clear: () => {} });
    expect(() => reg.register({ name: "a", clear: () => {} })).toThrow(/twice/);
    expect(reg.names()).toEqual(["a"]);
  });
});

describe("appliesTo", () => {
  it("keeps only the marked entries on session loss", () => {
    const kept = { name: "k", keepOnSessionLoss: true, clear: () => {} };
    const plain = { name: "p", clear: () => {} };
    expect(appliesTo(kept, { reason: "session_lost" })).toBe(false);
    expect(appliesTo(kept, { reason: "sign_out" })).toBe(true);
    expect(appliesTo(plain, { reason: "session_lost" })).toBe(true);
  });
});
