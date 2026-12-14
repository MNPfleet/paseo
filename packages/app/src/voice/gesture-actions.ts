/**
 * Voice gesture action registry.
 *
 * Actions are addressed by id: the media-button handler reads the id bound to a gesture from
 * settings and runs it here. Ids with no registered action fall through to the app's action
 * registry, so a plugin action (for example the session reader's read-last) can be bound to a
 * gesture too.
 */

export interface VoiceGestureActionContext {
  /** Voice runtime controls, when this host has voice available. */
  voice: { toggleMute: () => void; stopVoice: () => void } | null;
  /** Starts a call, or toggles the active one, exactly like the voice keyboard shortcut. */
  startCall: () => void;
  /** Runs an action from the app's action registry by id. */
  dispatch: (actionId: string) => void;
}

export interface VoiceGestureAction {
  /** Stable identifier used in settings and by plugins. */
  id: string;
  /** Human-readable label, used when no translation exists for the id. */
  label: string;
  run: (context: VoiceGestureActionContext) => void;
}

const actions = new Map<string, VoiceGestureAction>();

/** Register a voice gesture action. Overwrites any existing action with the same id. */
export function registerVoiceGestureAction(action: VoiceGestureAction): void {
  actions.set(action.id, action);
}

/** Get all registered voice gesture actions. */
export function listVoiceGestureActions(): VoiceGestureAction[] {
  return Array.from(actions.values());
}

/** Run a gesture action by id, falling back to the app's action registry. */
export function runVoiceGestureAction(id: string, context: VoiceGestureActionContext): void {
  const action = actions.get(id);
  if (action) {
    action.run(context);
    return;
  }
  context.dispatch(id);
}

function registerBuiltins(): void {
  registerVoiceGestureAction({
    id: "start-call",
    label: "Start call",
    run: ({ startCall }) => startCall(),
  });

  registerVoiceGestureAction({
    id: "mute-toggle",
    label: "Mute / unmute",
    run: ({ voice }) => voice?.toggleMute(),
  });

  registerVoiceGestureAction({
    id: "end-call",
    label: "End call",
    run: ({ voice }) => voice?.stopVoice(),
  });
}

registerBuiltins();
