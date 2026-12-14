import { useCallback, useMemo, useState } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";
import { StyleSheet } from "react-native-unistyles";
import type { SpeechSettingsPatch } from "@getpaseo/protocol/speech/rpc-schemas";
import {
  SettingsCard,
  SettingsDetailRow,
  SettingsRow,
  SettingsSection,
  SettingsSelect,
} from "@/components/settings";
import { Alert } from "@/components/ui/alert";
import { LoadingSpinner } from "@/components/ui/loading-spinner";
import { Switch } from "@/components/ui/switch";
import { useToast } from "@/contexts/toast-api-context";
import { useDaemonConfig } from "@/hooks/use-daemon-config";
import { useHostFeature } from "@/runtime/host-features";
import { useHostRuntimeIsConnected } from "@/runtime/host-runtime";
import { SpeechProviderSheet } from "./speech-provider-sheet";
import { useLocalSpeechModels } from "./use-local-speech-models";
import {
  getSpeechSite,
  summarizeSpeechSite,
  type SpeechSiteId,
  type SpeechSiteSummary,
} from "./voice-settings";
import { useAppSettings } from "@/hooks/use-settings";
import { useSessionStore } from "@/stores/session-store";
import { listVoiceGestureActions } from "@/voice/gesture-actions";
import { useActionRegistry } from "@/actions";
import { resolveVoiceUnavailableMessage } from "@/utils/server-info-capabilities";

type SavePatch = (patch: SpeechSettingsPatch) => Promise<unknown>;
const EMPTY_ENV_OVERRIDES: Record<string, string> = {};

// The sheet mounts fresh for every open (docs/forms.md); `openCount` keys each mount.
interface OpenSheet {
  siteId: SpeechSiteId;
  visible: boolean;
  openCount: number;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface CallTargetRowProps {
  agent: { agentId: string; title: string | null };
  isSelected: boolean;
  onSelect: (agentId: string) => void;
  t: TFunction;
}

function CallTargetRow({ agent, isSelected, onSelect, t }: CallTargetRowProps) {
  const handlePress = useCallback(() => onSelect(agent.agentId), [onSelect, agent.agentId]);
  return (
    <SettingsDetailRow
      label={agent.title ?? agent.agentId}
      summary={isSelected ? t("settings.voice.callTarget.selected") : undefined}
      onPress={handlePress}
      testID={`voice-call-target-${agent.agentId}`}
    />
  );
}

export function HostVoicePage({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const isConnected = useHostRuntimeIsConnected(serverId);
  const supported = useHostFeature(serverId, "speechSettings");
  const { config, patchConfig } = useDaemonConfig(serverId);
  const localModels = useLocalSpeechModels(serverId);
  const { refresh: refreshModels } = localModels;
  const [sheet, setSheet] = useState<OpenSheet | null>(null);

  // Selecting a model changes which models are in use, so the catalog is re-read after a save.
  const save = useCallback<SavePatch>(
    async (patch) => {
      await patchConfig({ features: patch });
      refreshModels();
    },
    [patchConfig, refreshModels],
  );
  const saveSwitch = useCallback(
    (patch: SpeechSettingsPatch) => {
      save(patch).catch((error: unknown) => {
        toast.error(`${t("settings.voice.saveError")}: ${errorMessage(error)}`);
      });
    },
    [save, t, toast],
  );
  const setDictationEnabled = useCallback(
    (enabled: boolean) => saveSwitch({ dictation: { enabled } }),
    [saveSwitch],
  );
  const setVoiceModeEnabled = useCallback(
    (enabled: boolean) => saveSwitch({ voiceMode: { enabled } }),
    [saveSwitch],
  );
  const openSheet = useCallback((siteId: SpeechSiteId) => {
    setSheet((current) => ({
      siteId,
      visible: true,
      openCount: (current?.openCount ?? 0) + 1,
    }));
  }, []);
  const closeSheet = useCallback(() => {
    setSheet((current) => (current ? { ...current, visible: false } : null));
  }, []);
  const dismissSheet = useCallback(() => setSheet(null), []);

  if (!isConnected) {
    return <Alert size="md" variant="warning" title={t("settings.voice.offline")} />;
  }
  if (!supported) {
    return <Alert size="md" variant="warning" title={t("settings.voice.updateHost")} />;
  }
  const features = config?.features;
  if (!features) {
    return (
      <View style={styles.loading}>
        <LoadingSpinner size="large" color={styles.spinnerColor.color} />
      </View>
    );
  }
  const envOverrides = config?.envOverrides ?? EMPTY_ENV_OVERRIDES;
  const siteRow = (siteId: SpeechSiteId, label: string) => (
    <SpeechSiteRow
      siteId={siteId}
      label={label}
      summary={summarizeSpeechSite({
        siteId,
        site: getSpeechSite(features, siteId),
        envOverrides,
        localModels: localModels.models,
      })}
      onOpen={openSheet}
    />
  );
  const sheetSite = sheet ? getSpeechSite(features, sheet.siteId) : null;

  return (
    <View testID="voice-settings">
      <SettingsSection title={t("settings.voice.dictation.title")} testID="voice-dictation">
        <SettingsCard>
          <FeatureSwitchRow
            label={t("settings.voice.dictation.enabled")}
            hint={t("settings.voice.dictation.enabledHint")}
            envVar={envOverrides["features.dictation.enabled"]}
            value={features.dictation.enabled}
            onChange={setDictationEnabled}
          />
          {siteRow("dictation.stt", t("settings.voice.sites.dictationStt"))}
        </SettingsCard>
      </SettingsSection>
      <SettingsSection
        title={t("settings.voice.voiceMode.title")}
        info={t("settings.voice.voiceMode.info")}
        testID="voice-voice-mode"
      >
        <SettingsCard>
          <FeatureSwitchRow
            label={t("settings.voice.voiceMode.enabled")}
            hint={t("settings.voice.voiceMode.enabledHint")}
            envVar={envOverrides["features.voiceMode.enabled"]}
            value={features.voiceMode.enabled}
            onChange={setVoiceModeEnabled}
          />
          {siteRow("voiceMode.stt", t("settings.voice.sites.voiceModeStt"))}
          {siteRow("voiceMode.tts", t("settings.voice.sites.voiceModeTts"))}
        </SettingsCard>
      </SettingsSection>
      <CallTargetSection serverId={serverId} />
      <GestureSection />
      {sheet && sheetSite && sheetSite.provider !== "unknown" ? (
        <SpeechProviderSheet
          key={sheet.openCount}
          title={siteLabel(t, sheet.siteId)}
          siteId={sheet.siteId}
          site={sheetSite}
          envOverrides={envOverrides}
          localModels={localModels}
          visible={sheet.visible}
          onClose={closeSheet}
          onDismiss={dismissSheet}
          save={save}
        />
      ) : null}
    </View>
  );
}

function CallTargetSection({ serverId }: { serverId: string }) {
  const { t } = useTranslation();
  const toast = useToast();
  const { settings, updateSettings } = useAppSettings();
  const sessions = useSessionStore((state) => state.sessions);

  // The live, top-level agents of this host, most recent first - only when the host can do
  // voice at all, otherwise picking one would just retry for 30 seconds and give up.
  const agents = useMemo(() => {
    const session = sessions[serverId];
    if (!session) return [];
    if (resolveVoiceUnavailableMessage({ serverInfo: session.serverInfo, mode: "voice" })) {
      return [];
    }
    const list: { agentId: string; title: string | null; lastActivityAt: Date }[] = [];
    for (const agent of session.agents.values()) {
      if (agent.parentAgentId || agent.archivedAt || agent.status === "closed") continue;
      list.push({ agentId: agent.id, title: agent.title, lastActivityAt: agent.lastActivityAt });
    }
    list.sort((a, b) => b.lastActivityAt.getTime() - a.lastActivityAt.getTime());
    return list.slice(0, 8);
  }, [serverId, sessions]);

  const currentTargetAgent = useMemo(() => {
    const targetId = settings.voiceTargetAgentId;
    if (!targetId) return null;
    const agent = sessions[serverId]?.agents.get(targetId);
    return agent ? { id: agent.id, title: agent.title } : null;
  }, [serverId, sessions, settings.voiceTargetAgentId]);

  const select = useCallback(
    (agentId: string | null) => {
      void updateSettings({ voiceTargetAgentId: agentId }).catch((error: unknown) => {
        toast.error(`${t("settings.voice.saveError")}: ${errorMessage(error)}`);
      });
    },
    [t, toast, updateSettings],
  );
  const selectMostRecent = useCallback(() => select(null), [select]);

  return (
    <SettingsSection title={t("settings.voice.callTarget.title")} testID="voice-call-target">
      <SettingsCard>
        <SettingsDetailRow
          label={t("settings.voice.callTarget.mostRecent")}
          summary={
            currentTargetAgent
              ? t("settings.voice.callTarget.selected", {
                  name: currentTargetAgent.title ?? currentTargetAgent.id,
                })
              : t("settings.voice.callTarget.mostRecentSummary")
          }
          onPress={selectMostRecent}
          testID="voice-call-target-most-recent"
        />
        {agents.map((agent) => (
          <CallTargetRow
            key={agent.agentId}
            agent={agent}
            isSelected={settings.voiceTargetAgentId === agent.agentId}
            onSelect={select}
            t={t}
          />
        ))}
      </SettingsCard>
    </SettingsSection>
  );
}

function GestureSection() {
  const { t } = useTranslation();
  const toast = useToast();
  const { settings, updateSettings } = useAppSettings();
  const actionRegistry = useActionRegistry();
  const gestureOptions = useMemo(() => {
    const gestureActions = listVoiceGestureActions();
    // Plugin actions (the session reader's read-last, for example) are registered in the
    // app's action registry with an owner, and can be bound to a gesture by id.
    const pluginActions = actionRegistry
      .listActions()
      .filter((action) => action.owners.some((owner) => owner !== null));
    return [
      { value: "", label: t("settings.voice.gestures.none") },
      ...gestureActions.map((action) => ({
        value: action.id,
        label: t(`settings.voice.gestures.actions.${action.id}`, { defaultValue: action.label }),
      })),
      ...pluginActions.map((action) => ({ value: action.id, label: action.title })),
    ];
  }, [actionRegistry, t]);

  const handleGestureChange = useCallback(
    (key: string) => (actionId: string) => {
      const next = { ...settings.earbudGestures };
      if (actionId) next[key] = actionId;
      else delete next[key];
      void updateSettings({ earbudGestures: next }).catch((error: unknown) => {
        toast.error(`${t("settings.voice.saveError")}: ${errorMessage(error)}`);
      });
    },
    [settings.earbudGestures, t, toast, updateSettings],
  );

  return (
    <SettingsSection title={t("settings.voice.gestures.title")} testID="voice-gestures">
      <SettingsCard>
        <SettingsSelect<string>
          label={t("settings.voice.gestures.callSingle")}
          value={settings.earbudGestures?.["call:1"] ?? ""}
          options={gestureOptions}
          onValueChange={handleGestureChange("call:1")}
          testID="voice-gesture-call-1"
        />
        <SettingsSelect<string>
          label={t("settings.voice.gestures.callDouble")}
          value={settings.earbudGestures?.["call:2"] ?? ""}
          options={gestureOptions}
          onValueChange={handleGestureChange("call:2")}
          testID="voice-gesture-call-2"
        />
        <SettingsSelect<string>
          label={t("settings.voice.gestures.idleSingle")}
          value={settings.earbudGestures?.["idle:1"] ?? ""}
          options={gestureOptions}
          onValueChange={handleGestureChange("idle:1")}
          testID="voice-gesture-idle-1"
        />
        <SettingsSelect<string>
          label={t("settings.voice.gestures.idleDouble")}
          value={settings.earbudGestures?.["idle:2"] ?? ""}
          options={gestureOptions}
          onValueChange={handleGestureChange("idle:2")}
          testID="voice-gesture-idle-2"
        />
      </SettingsCard>
    </SettingsSection>
  );
}

function siteLabel(t: TFunction, siteId: SpeechSiteId): string {
  switch (siteId) {
    case "dictation.stt":
      return t("settings.voice.sites.dictationStt");
    case "voiceMode.stt":
      return t("settings.voice.sites.voiceModeStt");
    case "voiceMode.tts":
      return t("settings.voice.sites.voiceModeTts");
  }
}

function FeatureSwitchRow({
  label,
  hint,
  envVar,
  value,
  onChange,
}: {
  label: string;
  hint: string;
  envVar: string | undefined;
  value: boolean;
  onChange: (value: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <SettingsRow label={label} hint={envVar ? t("settings.voice.setBy", { name: envVar }) : hint}>
      <Switch
        value={value}
        onValueChange={onChange}
        disabled={Boolean(envVar)}
        accessibilityLabel={label}
      />
    </SettingsRow>
  );
}

function SpeechSiteRow({
  siteId,
  label,
  summary,
  onOpen,
}: {
  siteId: SpeechSiteId;
  label: string;
  summary: SpeechSiteSummary;
  onOpen: (siteId: SpeechSiteId) => void;
}) {
  const { t } = useTranslation();
  const open = useCallback(() => onOpen(siteId), [onOpen, siteId]);
  return (
    <SettingsDetailRow
      label={label}
      summary={summaryLabel(t, summary)}
      onPress={open}
      disabled={summary.kind === "unknown"}
      testID={`voice-site-${siteId}`}
    />
  );
}

function summaryLabel(t: TFunction, summary: SpeechSiteSummary): string {
  switch (summary.kind) {
    case "local":
      return summary.model
        ? `${t("settings.voice.providers.local")} · ${summary.model}`
        : t("settings.voice.providers.local");
    case "openai":
      return `${t("settings.voice.providers.openai")} · ${
        summary.missingKey ? t("settings.voice.openai.missingKey") : summary.model
      }`;
    case "unknown":
      return t("settings.voice.unknownProvider", { provider: summary.provider });
  }
}

const styles = StyleSheet.create((theme) => ({
  loading: {
    paddingVertical: theme.spacing[8],
    alignItems: "center",
  },
  spinnerColor: {
    color: theme.colors.foregroundMuted,
  },
}));
