/**
 * Earbud / headset media-button events, forwarded from the Android MediaSession.
 *
 * `playpause` is the headset hook or play/pause key; `play` and `pause` are the dedicated keys.
 */
export type MediaButtonKey = "playpause" | "play" | "pause" | "mute";

/** Subscribe to media-button presses. No-op off Android. Returns an unsubscribe function. */
export function subscribeMediaButton(_handler: (key: MediaButtonKey) => void): () => void {
  return () => {};
}

/** Whether this launch came from the Android assistant gesture. Always false off Android. */
export function consumeAssistLaunch(): boolean {
  return false;
}

/** Fires when the assistant gesture re-opens an app that is already running. No-op off Android. */
export function subscribeAssistLaunch(_handler: () => void): () => void {
  return () => {};
}
