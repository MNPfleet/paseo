import { describe, expect, it, vi } from "vitest";
import {
  listVoiceGestureActions,
  registerVoiceGestureAction,
  runVoiceGestureAction,
} from "./gesture-actions";

function createContext(
  overrides: { voice?: { toggleMute: () => void; stopVoice: () => void } | null } = {},
) {
  const voice = overrides.voice ?? { toggleMute: vi.fn(), stopVoice: vi.fn() };
  return { voice, startCall: vi.fn(), dispatch: vi.fn() };
}

describe("voice gesture actions", () => {
  it("mutes and ends the call through the voice runtime", () => {
    const context = createContext();
    runVoiceGestureAction("mute-toggle", context);
    expect(context.voice?.toggleMute).toHaveBeenCalledTimes(1);
    runVoiceGestureAction("end-call", context);
    expect(context.voice?.stopVoice).toHaveBeenCalledTimes(1);
    expect(context.dispatch).not.toHaveBeenCalled();
  });

  it("starts a call", () => {
    const context = createContext();
    runVoiceGestureAction("start-call", context);
    expect(context.startCall).toHaveBeenCalledTimes(1);
  });

  it("does nothing when there is no voice runtime", () => {
    const context = createContext({ voice: null });
    expect(() => runVoiceGestureAction("mute-toggle", context)).not.toThrow();
    expect(context.dispatch).not.toHaveBeenCalled();
  });

  it("falls back to the app action registry for ids it does not own", () => {
    const context = createContext();
    runVoiceGestureAction("paseo-session-reader:session-reader.read-last", context);
    expect(context.dispatch).toHaveBeenCalledWith("paseo-session-reader:session-reader.read-last");
  });

  it("runs a registered plugin action instead of dispatching it", () => {
    const run = vi.fn();
    registerVoiceGestureAction({ id: "test-plugin-action", label: "Test", run });
    expect(listVoiceGestureActions().map((action) => action.id)).toContain("test-plugin-action");

    const context = createContext();
    runVoiceGestureAction("test-plugin-action", context);

    expect(run).toHaveBeenCalledWith(context);
    expect(context.dispatch).not.toHaveBeenCalled();
  });
});
