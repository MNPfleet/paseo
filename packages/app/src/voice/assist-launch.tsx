import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import { useVoiceOptional } from "@/contexts/voice-context";
import { useAppSettings } from "@/hooks/use-settings";
import { useSessionStore } from "@/stores/session-store";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { consumeAssistLaunch, subscribeAssistLaunch } from "./media-button";

/**
 * The agent to call: the one the captain picked in settings, or the top-level agent with the
 * latest activity. Child agents (crewmates, subagents), archived agents and closed ones are
 * skipped - a call belongs to a live conversation.
 */
function resolveTargetAgent(preferredAgentId: string | null): {
  serverId: string;
  agentId: string;
} | null {
  const sessions = useSessionStore.getState().sessions;
  let best: { serverId: string; agentId: string; at: number } | null = null;
  let preferred: { serverId: string; agentId: string } | null = null;
  for (const [serverId, session] of Object.entries(sessions)) {
    for (const agent of session.agents.values()) {
      if (agent.parentAgentId || agent.archivedAt || agent.status === "closed") continue;
      if (preferredAgentId && agent.id === preferredAgentId) {
        preferred = { serverId, agentId: agent.id };
      }
      const at = agent.lastActivityAt.getTime();
      if (!best || at > best.at) best = { serverId, agentId: agent.id, at };
    }
  }
  return preferred ?? best;
}

const RETRY_MS = 1000;
const GIVE_UP_MS = 30_000;

/**
 * Starts a voice call when Android launched or re-opened the app as the digital assistant
 * (the earbud's assistant gesture). Right after a cold start neither the session list nor the
 * voice runtime is ready, so it retries briefly instead of giving up on the first failure.
 */
export function AssistLaunchHandler() {
  const voice = useVoiceOptional();
  const router = useRouter();
  const { settings } = useAppSettings();
  // The voice snapshot changes on every call update; the launch only needs the runtime once.
  const voiceRef = useRef(voice);
  voiceRef.current = voice;
  // Read once per launch, so changing the target does not restart a running effect.
  const targetRef = useRef(settings.voiceTargetAgentId);
  targetRef.current = settings.voiceTargetAgentId;

  useEffect(() => {
    let cancelled = false;
    let retrying = false;
    let retryTimer: ReturnType<typeof setTimeout> | undefined;

    const attempt = async (preferredAgentId: string | null): Promise<boolean> => {
      if (cancelled) return true;
      const runtime = voiceRef.current;
      if (!runtime) return false;
      // A call is already running: the same gesture mutes it, like a headset button.
      if (runtime.activeAgentId) {
        runtime.toggleMute();
        return true;
      }
      const target = resolveTargetAgent(preferredAgentId);
      if (!target) return false;
      if (!runtime.isVoiceModeForAgent(target.serverId, target.agentId)) {
        try {
          await runtime.startVoice(target.serverId, target.agentId);
        } catch (error) {
          console.warn("[AssistLaunch] Voice not ready yet", error);
          return false;
        }
        if (cancelled) return true;
      }
      console.log("[AssistLaunch] voice for", target.serverId, target.agentId);
      router.navigate(buildHostAgentDetailRoute(target.serverId, target.agentId));
      return true;
    };

    const begin = () => {
      if (cancelled || retrying) return;
      retrying = true;
      // Snapshot at launch: changing the setting mid-retry must not redirect a call that is
      // already starting.
      const preferredAgentId = targetRef.current;
      const deadline = Date.now() + GIVE_UP_MS;
      // One attempt at a time: a start can outlast the retry interval, and overlapping
      // attempts would double-enable voice or mute the call they just created.
      const tick = async () => {
        retryTimer = undefined;
        const done = await attempt(preferredAgentId);
        if (done || cancelled || Date.now() >= deadline) {
          retrying = false;
          return;
        }
        retryTimer = setTimeout(() => void tick(), RETRY_MS);
      };
      void tick();
    };

    if (consumeAssistLaunch()) {
      console.log("[AssistLaunch] assistant launch consumed");
      begin();
    }
    const subscription = subscribeAssistLaunch(begin);

    return () => {
      cancelled = true;
      subscription();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [router]);

  return null;
}
