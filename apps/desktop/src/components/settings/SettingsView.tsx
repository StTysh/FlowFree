import { type ChangeEvent, type ReactNode } from "react";
import {
  ASR_MODEL_PRESETS,
  FORMATTING_MODES,
  REWRITE_STRENGTHS,
  type FlowFreeSettings,
  type HotkeyChord,
} from "@flowfree/shared-types";
import { Panel } from "../Panel";
import { useAppStore } from "../../store/useAppStore";
import { PLACEHOLDER_MICROPHONE_ID } from "../../lib/contracts";

function toBooleanValue(event: ChangeEvent<HTMLInputElement>) {
  return event.currentTarget.checked;
}

function toStringValue(event: ChangeEvent<HTMLInputElement | HTMLSelectElement>) {
  return event.currentTarget.value;
}

function toNumberValue(event: ChangeEvent<HTMLInputElement>) {
  return Number(event.currentTarget.value);
}

function capitalize(word: string) {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function formatHotkeyChord(hotkey: HotkeyChord) {
  return [...hotkey.modifiers.map(capitalize), hotkey.key].join("+");
}

function parseHotkeyChord(value: string): HotkeyChord {
  const parts = value
    .split("+")
    .map((part) => part.trim())
    .filter(Boolean);

  if (parts.length === 0) {
    return {
      modifiers: ["ctrl", "shift"],
      key: "Space",
    };
  }

  const modifiers = parts
    .slice(0, -1)
    .map((part) => part.toLowerCase())
    .filter((part): part is HotkeyChord["modifiers"][number] =>
      ["ctrl", "alt", "shift", "meta"].includes(part),
    );

  return {
    modifiers,
    key: parts.at(-1) ?? "Space",
  };
}

function FieldRow({
  label,
  hint,
  children,
}: {
  label: string;
  hint: string;
  children: ReactNode;
}) {
  return (
    <label className="field-row">
      <div>
        <span className="field-row__label">{label}</span>
        <small>{hint}</small>
      </div>
      <div className="field-row__control">{children}</div>
    </label>
  );
}

export function SettingsView() {
  const settings = useAppStore((state) => state.settings);
  const microphones = useAppStore((state) => state.availableMicrophones);
  const captureRuntime = useAppStore((state) => state.captureRuntime);
  const nativeRuntimeInfo = useAppStore((state) => state.nativeRuntimeInfo);
  const saveStatus = useAppStore((state) => state.saveStatus);
  const replaceSettings = useAppStore((state) => state.replaceSettings);
  const saveSettings = useAppStore((state) => state.saveSettings);
  const microphoneSelectionSupported =
    nativeRuntimeInfo?.supportsMicrophoneEnumeration === true &&
    microphones.length > 0 &&
    !microphones.some((device) => device.id === PLACEHOLDER_MICROPHONE_ID);

  const update = <K extends keyof FlowFreeSettings>(key: K, value: FlowFreeSettings[K]) =>
    replaceSettings({
      ...settings,
      [key]: value,
    });

  return (
    <div className="content-grid">
      <Panel
        eyebrow="Capture"
        title="Input and session behavior"
        description="This page stores desktop preferences, but several capture controls are still gated until the native runtime is fully validated."
      >
        <div className="field-grid">
          <FieldRow
            label="Microphone"
            hint={
              microphoneSelectionSupported
                ? "Enumerated from the native layer."
                : captureRuntime === "tauri-shell"
                  ? "The native runtime can report devices, but the current shell still needs live validation before device selection is trustworthy."
                  : "Device selection is unavailable in the current runtime. The browser fallback should use the system default input."
            }
          >
            <select
              value={settings.microphoneDeviceId ?? microphones[0]?.id ?? PLACEHOLDER_MICROPHONE_ID}
              onChange={(event) => update("microphoneDeviceId", toStringValue(event))}
              disabled={!microphoneSelectionSupported}
            >
              {microphones.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.label}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow
            label="Push-to-talk hotkey"
            hint="Works only while the FlowFree window is focused. Global hotkey wiring is not implemented yet."
          >
            <input
              value={formatHotkeyChord(settings.pushToTalkHotkey)}
              onChange={(event) => update("pushToTalkHotkey", parseHotkeyChord(toStringValue(event)))}
            />
          </FieldRow>
          <FieldRow
            label="Continuous mode"
            hint="Disabled until a real continuous dictation path exists. Current capture supports push-to-talk only."
          >
            <input
              type="checkbox"
              checked={settings.continuousMode}
              onChange={(event) => update("continuousMode", toBooleanValue(event))}
              disabled
            />
          </FieldRow>
          <FieldRow
            label="Start on boot"
            hint="Native startup registration is not implemented yet."
          >
            <input
              type="checkbox"
              checked={settings.startOnBoot}
              onChange={(event) => update("startOnBoot", toBooleanValue(event))}
              disabled
            />
          </FieldRow>
        </div>
      </Panel>

      <Panel
        eyebrow="Models"
        title="ASR and rewrite preferences"
        description="These settings are intended for the local ASR and rewrite services when those runtimes and model paths are configured."
      >
        <div className="field-grid">
          <FieldRow label="ASR preset" hint="Maps to the configured local ASR backend. It does not download or validate models by itself.">
            <select
              value={settings.asrModelPreset}
              onChange={(event) =>
                update("asrModelPreset", toStringValue(event) as FlowFreeSettings["asrModelPreset"])
              }
            >
              {ASR_MODEL_PRESETS.map((preset) => (
                <option key={preset} value={preset}>
                  {preset}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Rewrite enabled" hint="Safe cleanup should remain the default path.">
            <input
              type="checkbox"
              checked={settings.rewriteEnabled}
              onChange={(event) => update("rewriteEnabled", toBooleanValue(event))}
            />
          </FieldRow>
          <FieldRow label="Rewrite strength" hint="Keep stronger mode off by default for v1 safety.">
            <select
              value={settings.rewriteStrength}
              onChange={(event) =>
                update(
                  "rewriteStrength",
                  toStringValue(event) as FlowFreeSettings["rewriteStrength"],
                )
              }
            >
              {REWRITE_STRENGTHS.map((strength) => (
                <option key={strength} value={strength}>
                  {strength}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Formatting mode" hint="Changes cleanup behavior without changing the meaning of speech.">
            <select
              value={settings.formattingMode}
              onChange={(event) =>
                update("formattingMode", toStringValue(event) as FlowFreeSettings["formattingMode"])
              }
            >
              {FORMATTING_MODES.map((mode) => (
                <option key={mode} value={mode}>
                  {mode}
                </option>
              ))}
            </select>
          </FieldRow>
          <FieldRow label="Remove filler words" hint="Conservative default is off.">
            <input
              type="checkbox"
              checked={settings.fillerWordRemoval}
              onChange={(event) => update("fillerWordRemoval", toBooleanValue(event))}
            />
          </FieldRow>
          <FieldRow label="Backend preference" hint="Expose the Windows-first GPU path without hiding CPU fallback.">
            <select
              value={settings.backendPreference}
              onChange={(event) =>
                update(
                  "backendPreference",
                  toStringValue(event) as FlowFreeSettings["backendPreference"],
                )
              }
            >
              <option value="gpu-preferred">GPU preferred</option>
              <option value="cpu-only">CPU only</option>
            </select>
          </FieldRow>
          <FieldRow label="Warm models on startup" hint="Keeps latency low after the first launch.">
            <input
              type="checkbox"
              checked={settings.warmModelsOnStartup}
              onChange={(event) => update("warmModelsOnStartup", toBooleanValue(event))}
            />
          </FieldRow>
        </div>

        {nativeRuntimeInfo?.runtime === "tauri-shell" ? (
          <div className="settings-actions">
            <span className="settings-actions__status" data-tone="saved">
              {nativeRuntimeInfo.settingsPath
                ? `Native settings file: ${nativeRuntimeInfo.settingsPath}`
                : "Native settings file path not reported"}
            </span>
          </div>
        ) : null}
      </Panel>

      <Panel
        eyebrow="Insertion"
        title="Output handling, diagnostics, and retention"
        description="Only clipboard copy and manual copy are trustworthy today. Native insertion remains separate work."
      >
        <div className="field-grid">
          <FieldRow label="Insertion mode" hint="Clipboard copy keeps the final text ready for a manual paste into the target app.">
            <select
              value={settings.insertionMode}
              onChange={(event) =>
                update("insertionMode", toStringValue(event) as FlowFreeSettings["insertionMode"])
              }
            >
              <option value="clipboard-paste">Clipboard copy (manual paste)</option>
              <option value="manual-copy-only">Manual copy inside FlowFree</option>
            </select>
          </FieldRow>
          <FieldRow label="Diagnostics level" hint="Controls local log verbosity only.">
            <select
              value={settings.loggingLevel}
              onChange={(event) =>
                update("loggingLevel", toStringValue(event) as FlowFreeSettings["loggingLevel"])
              }
            >
              <option value="error">Error</option>
              <option value="info">Info</option>
              <option value="debug">Debug</option>
              <option value="trace">Trace</option>
            </select>
          </FieldRow>
          <FieldRow label="History retention (days)" hint="Supports local-only retention policy.">
            <input
              type="number"
              min={1}
              max={365}
              value={settings.historyRetention.maxDays}
              onChange={(event) =>
                replaceSettings({
                  ...settings,
                  historyRetention: {
                    ...settings.historyRetention,
                    maxDays: toNumberValue(event),
                  },
                })
              }
            />
          </FieldRow>
          <FieldRow label="Retain local logs" hint="No hidden telemetry; local diagnostics only.">
            <input
              type="checkbox"
              checked={settings.privacy.storeDebugLogs}
              onChange={(event) =>
                replaceSettings({
                  ...settings,
                  privacy: {
                    ...settings.privacy,
                    storeDebugLogs: toBooleanValue(event),
                  },
                })
              }
            />
          </FieldRow>
          <FieldRow
            label="Experimental live rewrite"
            hint="Not wired into a real runtime path yet. It stays off unless a future implementation lands."
          >
            <input
              type="checkbox"
              checked={settings.experimentalLiveRewrite}
              onChange={(event) => update("experimentalLiveRewrite", toBooleanValue(event))}
              disabled
            />
          </FieldRow>
        </div>

        <div className="settings-actions">
          <button type="button" className="primary-button" onClick={() => void saveSettings()}>
            Save local settings
          </button>
          <span className="settings-actions__status" data-tone={saveStatus}>
            {saveStatus}
          </span>
        </div>
      </Panel>
    </div>
  );
}
