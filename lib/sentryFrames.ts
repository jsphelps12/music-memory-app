/**
 * Keeps Hermes's own frames out of the bundle's sourcemap lookup.
 *
 * Hermes runs part of the language itself as built-in bytecode named
 * "InternalBytecode.js": the Promise implementation (`Promise`, `tryCallOne`,
 * `tryCallTwo`) and the async-function driver (`spawn`, `step`). Almost every
 * stack that passes through an `await` or a `.then` carries a few of them.
 *
 * The SDK's RewriteFrames integration renames every JS frame of an Expo iOS
 * app to `app:///main.jsbundle` before it checks for InternalBytecode.js (the
 * Expo branch returns first; @sentry/react-native 8.28). Those frames' columns
 * are offsets in Hermes's built-in code, not in our bundle, so Sentry looks
 * them up in main.jsbundle's sourcemap, finds nothing there, and flags the
 * whole event "Source maps weren't applied … doesn't match the source map
 * Sentry found by debug ID", although every frame from our code resolved.
 *
 * Runs before RewriteFrames (see `integrations` in app/_layout.tsx) and turns
 * those frames into "native" frames, which RewriteFrames and Sentry leave
 * alone: same function name, not in-app, no bundle position to look up.
 *
 * Pure (no SDK import) so the tests need no native module.
 */

export type FrameLike = {
  filename?: string;
  function?: string;
  lineno?: number;
  colno?: number;
  abs_path?: string;
  in_app?: boolean;
};

type StacktraceHolder = { stacktrace?: { frames?: FrameLike[] } | null };

export type EventLike = {
  exception?: { values?: StacktraceHolder[] | null } | null;
  threads?: { values?: StacktraceHolder[] | null } | null;
};

// The stack parser usually strips Hermes's "address at " prefix, but not
// always; accept both, with or without a leading path.
const HERMES_INTERNAL = /(?:^|\/|address at )InternalBytecode\.js$/;

export function isHermesInternalFrame(frame: FrameLike): boolean {
  return typeof frame.filename === "string" && HERMES_INTERNAL.test(frame.filename);
}

/** Marks Hermes's built-in frames as native, in place. Returns the event. */
export function markHermesInternalFrames<E extends EventLike>(event: E): E {
  const holders = [...(event.exception?.values ?? []), ...(event.threads?.values ?? [])];
  for (const holder of holders) {
    for (const frame of holder?.stacktrace?.frames ?? []) {
      if (!isHermesInternalFrame(frame)) continue;
      frame.filename = "native";
      frame.in_app = false;
      delete frame.lineno;
      delete frame.colno;
      delete frame.abs_path;
    }
  }
  return event;
}

/**
 * The integration to put ahead of the SDK's defaults:
 * `integrations: (defaults) => [hermesInternalFramesIntegration(), ...defaults]`.
 */
export function hermesInternalFramesIntegration() {
  return {
    name: "HermesInternalFrames",
    processEvent<E extends EventLike>(event: E): E {
      return markHermesInternalFrames(event);
    },
  };
}
