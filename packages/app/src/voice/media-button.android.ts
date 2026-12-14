import { requireNativeModule } from "expo-modules-core";
import type { MediaButtonKey } from "./media-button";

interface PaseoMediaButtonModule {
  addListener(
    event: "onMediaButton",
    handler: (event: { key: MediaButtonKey }) => void,
  ): { remove(): void };
  addListener(event: "onAssistLaunch", handler: () => void): { remove(): void };
  consumeLaunchAction(): string | null;
}

const module = requireNativeModule<PaseoMediaButtonModule>("PaseoMediaButton");

export function subscribeMediaButton(handler: (key: MediaButtonKey) => void): () => void {
  const subscription = module.addListener("onMediaButton", (event) => {
    console.log("[MediaButton] key", event.key);
    handler(event.key);
  });
  return () => subscription.remove();
}

const ASSIST = "android.intent.action.ASSIST";

/** True once per launch that Android started as the digital assistant (earbud assistant gesture). */
export function consumeAssistLaunch(): boolean {
  return module.consumeLaunchAction() === ASSIST;
}

/** Fires when the assistant gesture re-opens an app that is already running. */
export function subscribeAssistLaunch(handler: () => void): () => void {
  const subscription = module.addListener("onAssistLaunch", handler);
  return () => subscription.remove();
}
