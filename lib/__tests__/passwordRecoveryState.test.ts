import { beforeEach, describe, expect, it } from "vitest";
import {
  beginAuthExchange,
  clearPasswordRecovery,
  endAuthExchange,
  endPasswordRecovery,
  getRecoveryState,
  markPasswordRecovery,
  subscribeRecoveryState,
} from "../passwordRecoveryState";

describe("passwordRecoveryState", () => {
  beforeEach(() => {
    endPasswordRecovery();
    // Drain any exchange a failed test left open.
    while (getRecoveryState() === "exchanging") endAuthExchange(false);
  });

  it("holds while a code is exchanged and goes straight to recovering for a reset", () => {
    const seen: string[] = [];
    const unsubscribe = subscribeRecoveryState(() => seen.push(getRecoveryState()));
    beginAuthExchange();
    endAuthExchange(true);
    unsubscribe();
    // Never "idle" between the two, or the gate would route to the app.
    expect(seen).toEqual(["exchanging", "recovering"]);
  });

  it("goes back to idle after a sign-up link", () => {
    beginAuthExchange();
    endAuthExchange(false);
    expect(getRecoveryState()).toBe("idle");
  });

  it("stays exchanging until every exchange in flight ends", () => {
    beginAuthExchange();
    beginAuthExchange();
    endAuthExchange(false);
    expect(getRecoveryState()).toBe("exchanging");
    endAuthExchange(false);
    expect(getRecoveryState()).toBe("idle");
  });

  it("ends a reset when the password is set or on sign-out", () => {
    markPasswordRecovery();
    expect(getRecoveryState()).toBe("recovering");
    endPasswordRecovery();
    expect(getRecoveryState()).toBe("idle");
    markPasswordRecovery();
    clearPasswordRecovery();
    expect(getRecoveryState()).toBe("idle");
  });

  it("a lost session on a signed-out launch doesn't drop an exchange in flight", () => {
    beginAuthExchange();
    clearPasswordRecovery();
    expect(getRecoveryState()).toBe("exchanging");
    endAuthExchange(true);
    expect(getRecoveryState()).toBe("recovering");
  });
});
