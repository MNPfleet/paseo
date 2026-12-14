import { useEffect, useRef } from "react";
import { useRouter } from "expo-router";
import { useVoiceOptional } from "@/contexts/voice-context";
import { useSessionStore } from "@/stores/session-store";
import { buildHostAgentDetailRoute } from "@/utils/host-routes";
import { consumeAssistLaunch, subscribeAssistLaunch } from "./media-button";

/**
 * The agent the captain most likely wants: the top-level one with the latest activity.
 * Child agents (crewmates, subagents), archived agents and closed ones are skipped - a call
 * belongs to a live conversation.
 */
function mostRecentAgent(): { serverId: string; agentId: string } | null {
  const sessions = useSessionStore.getState().sessions;
  let best: { serverId: string; agentId: string; at: number } | null = null;
  for (const [serverId, session] of Object.entries(sessions)) {
    for (const agent of session.agents.values()) {
      if (agent.parentAgentId || agent.archivedAt || agent.status === "closed") continue;
      const at = agent.lastActivityAt.getTime();
      if (!best || at > best.at) best = { serverId, agentId: agent.id, at };
    }
  }
  return best ? { serverId: best.serverId, agentId: best.agentId } : null;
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
  // The voice snapshot changes on every call update; the launch only needs the runtime once.
  const voiceRef = useRef(voice);
  voiceRef.current = voice;

  useEffect(() => {
    let cancelled = false;
    let retrying = false;
    let interval: ReturnType<typeof setInterval> | undefined;
    let deadline = 0;

    const attempt = async (): Promise<boolean> => {
      if (cancelled) return true;
      const runtime = voiceRef.current;
      if (!runtime) return false;
      // A call is already running: the same gesture mutes it, like a headset button.
      if (runtime.activeAgentId) {
        runtime.toggleMute();
        return true;
      }
      const target = mostRecentAgent();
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
      deadline = Date.now() + GIVE_UP_MS;
      const tick = async () => {
        const done = await attempt();
        if (!done && !cancelled && Date.now() < deadline) return;
        if (interval) clearInterval(interval);
        interval = undefined;
        retrying = false;
      };
      tick();
      if (retrying) interval = setInterval(tick, RETRY_MS);
    };

    if (consumeAssistLaunch()) {
      console.log("[AssistLaunch] assistant launch consumed");
      begin();
    }
    const subscription = subscribeAssistLaunch(begin);

    return () => {
      cancelled = true;
      subscription();
      if (interval) clearInterval(interval);
    };
  }, [router]);

  return null;
}
