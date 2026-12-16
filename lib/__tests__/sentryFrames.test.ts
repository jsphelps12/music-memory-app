import { describe, it, expect } from "vitest";
// The parser @sentry/react-native uses (it imports it from @sentry/react).
import { defaultStackParser } from "@sentry/react";
import {
  hermesInternalFramesIntegration,
  isHermesInternalFrame,
  markHermesInternalFrames,
  type EventLike,
} from "../sentryFrames";

// Shaped like the 1.4.1 build 16 storage errors: Hermes prints its built-in
// frames as "address at InternalBytecode.js", ours as the bundle path.
const HERMES_STACK = [
  "Error: request timed out",
  "    at StorageError (address at /private/var/containers/Bundle/Application/X/Soundtracks.app/main.jsbundle:1:4410211)",
  "    at tryCallOne (address at InternalBytecode.js:1:27620)",
  "    at anonymous (address at InternalBytecode.js:1:37025)",
  "    at next (native)",
].join("\n");

function eventFrom(stack: string): EventLike & { exception: { values: { stacktrace: { frames: any[] } }[] } } {
  return { exception: { values: [{ stacktrace: { frames: defaultStackParser(stack) } }] } };
}

describe("isHermesInternalFrame", () => {
  it("matches Hermes's built-in bytecode however the filename arrives", () => {
    expect(isHermesInternalFrame({ filename: "InternalBytecode.js" })).toBe(true);
    expect(isHermesInternalFrame({ filename: "address at InternalBytecode.js" })).toBe(true);
    expect(isHermesInternalFrame({ filename: "/InternalBytecode.js" })).toBe(true);
  });

  it("leaves the app bundle and native frames alone", () => {
    expect(isHermesInternalFrame({ filename: "app:///main.jsbundle" })).toBe(false);
    expect(isHermesInternalFrame({ filename: "/x/Soundtracks.app/main.jsbundle" })).toBe(false);
    expect(isHermesInternalFrame({ filename: "native" })).toBe(false);
    expect(isHermesInternalFrame({ filename: "MyInternalBytecode.js.map" })).toBe(false);
    expect(isHermesInternalFrame({})).toBe(false);
  });
});

describe("markHermesInternalFrames", () => {
  it("turns the SDK-parsed built-in frames into native ones and keeps ours", () => {
    const event = markHermesInternalFrames(eventFrom(HERMES_STACK));
    const frames = event.exception.values[0].stacktrace.frames;
    const byName = Object.fromEntries(frames.map((f) => [f.function, f]));

    expect(byName.tryCallOne).toEqual({ filename: "native", function: "tryCallOne", in_app: false });
    expect(byName.anonymous).toEqual({ filename: "native", function: "anonymous", in_app: false });
    // Our frame keeps its bundle position for the sourcemap.
    expect(byName.StorageError.filename).toMatch(/main\.jsbundle$/);
    expect(byName.StorageError.colno).toBe(4410211);
  });

  it("covers every exception in a chain and thread stacks", () => {
    const event: EventLike = {
      exception: {
        values: [
          { stacktrace: { frames: [{ filename: "InternalBytecode.js", lineno: 1, colno: 5 }] } },
          { stacktrace: null },
          {},
        ],
      },
      threads: { values: [{ stacktrace: { frames: [{ filename: "InternalBytecode.js", colno: 9 }] } }] },
    };
    markHermesInternalFrames(event);
    expect(event.exception!.values![0].stacktrace!.frames![0].filename).toBe("native");
    expect(event.threads!.values![0].stacktrace!.frames![0].filename).toBe("native");
  });

  it("passes events without stacks through", () => {
    expect(markHermesInternalFrames({})).toEqual({});
    expect(markHermesInternalFrames({ exception: null, threads: { values: null } })).toEqual({
      exception: null,
      threads: { values: null },
    });
  });
});

describe("hermesInternalFramesIntegration", () => {
  it("is a named integration whose processEvent marks the frames", () => {
    const integration = hermesInternalFramesIntegration();
    expect(integration.name).toBe("HermesInternalFrames");
    const event = integration.processEvent(eventFrom(HERMES_STACK));
    const names = event.exception.values[0].stacktrace.frames.filter((f) => f.filename === "native").map((f) => f.function);
    expect(names.sort()).toEqual(["anonymous", "next", "tryCallOne"]);
  });
});
