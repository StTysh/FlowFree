import {
  getAsrModelStatus,
  getAsrHealth,
  getRewriteModelStatus,
  getRewriteHealth,
  restartAsrService,
  restartRewriteService,
  rewriteText,
  transcribeAudio,
  warmupAsr,
  warmupRewrite,
  type AsrModelStatusPayload,
  type RewriteModelStatusPayload,
} from "@flowfree/shared-client";
import type {
  AsrTranscriptionResponse,
  AsrServiceHealthPayload,
  RewriteRequestPayload,
  RewriteResponsePayload,
  RewriteServiceHealthPayload,
} from "@flowfree/shared-types";
import { invoke } from "@tauri-apps/api/core";
import {
  type ActivityLogEntry,
  type AppSettings,
  type BootstrapPayload,
  type CaptureRuntime,
  type NativeInsertionResult,
  type NativeRuntimeInfo,
  type ServiceBadge,
  mockBootstrapPayload,
  PLACEHOLDER_MICROPHONE_ID,
} from "./contracts";
import { formatUnknownError } from "./errorFormatting";
import { loadPersistedHistory, mergeHistory } from "./historyStorage";
import { loadPersistedSettings, persistSettingsToBrowserStorage } from "./settingsStorage";

function isTauriRuntime() {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

function isProxyRuntime() {
  return !isTauriRuntime() && import.meta.env.DEV;
}

function createProxyFetch(prefix: "/api/asr" | "/api/rewrite"): typeof globalThis.fetch {
  return async (input, init) => {
    const rawUrl =
      typeof input === "string"
        ? input
        : input instanceof URL
          ? input.toString()
          : input.url;
    const parsed = new URL(rawUrl);
    return fetch(`${prefix}${parsed.pathname}${parsed.search}`, init);
  };
}

function mapFailureBadge(badge: ServiceBadge, detail: string): ServiceBadge {
  return {
    ...badge,
    health: "offline",
    detail,
  };
}

async function listBrowserMicrophones(): Promise<Array<{ id: string; label: string }>> {
  if (!navigator.mediaDevices?.enumerateDevices) {
    return [
      {
        id: PLACEHOLDER_MICROPHONE_ID,
        label: "Device enumeration unavailable in browser fallback",
      },
    ];
  }

  const devices = await navigator.mediaDevices.enumerateDevices();
  const microphones = devices
    .filter((device) => device.kind === "audioinput")
    .map((device, index) => ({
      id: device.deviceId || `browser-audio-input-${index + 1}`,
      label: device.label || `Browser audio input ${index + 1}`,
    }));

  return microphones.length > 0
    ? microphones
    : [
        {
          id: PLACEHOLDER_MICROPHONE_ID,
          label: "No browser microphones detected yet",
        },
      ];
}

async function buildBrowserRuntimeInfo(
  availableMicrophones: Array<{ id: string; label: string }>,
): Promise<NativeRuntimeInfo> {
  const persistedSettings = loadPersistedSettings();

  return {
    runtime: "browser-fallback",
    captureRuntime: "browser-fallback",
    settingsPath: "browser localStorage",
    settingsLoadedFromDisk: persistedSettings !== null,
    settingsError: null,
    availableMicrophoneCount: availableMicrophones.some(
      (device) => device.id !== PLACEHOLDER_MICROPHONE_ID,
    )
      ? availableMicrophones.length
      : 0,
    supportsMicrophoneEnumeration: navigator.mediaDevices?.enumerateDevices != null,
    supportsClipboardInsertion: true,
    supportsSimulatedTyping: false,
    supportsGlobalHotkeys: false,
    serviceRoutes: [],
    notes: [
      "Browser mode is a development fallback, not the primary product path.",
      "Settings persistence uses browser localStorage in this runtime.",
      "Clipboard copy and manual copy are available; native typing and global hotkeys are not.",
    ],
  };
}

function mergeAudioBadge(
  serviceBadges: ServiceBadge[],
  runtime: CaptureRuntime,
  availableMicrophones: Array<{ id: string; label: string }>,
): ServiceBadge[] {
  const enumeratedCount = availableMicrophones.some((device) => device.id !== PLACEHOLDER_MICROPHONE_ID)
    ? availableMicrophones.length
    : 0;

  return serviceBadges.map((badge) => {
    if (badge.id !== "audio") {
      return badge;
    }

    if (runtime === "tauri-shell") {
      return {
        ...badge,
        health: enumeratedCount > 0 ? badge.health : "degraded",
        detail:
          enumeratedCount > 0
            ? `${enumeratedCount} microphone(s) enumerated from the native runtime.`
            : "Native runtime detected, but no microphones were enumerated.",
      };
    }

    return {
      ...badge,
      health: enumeratedCount > 0 ? "ready" : "degraded",
      detail:
        enumeratedCount > 0
          ? `${enumeratedCount} browser audio input(s) enumerated. Browser fallback only.`
          : "Browser fallback active. Device enumeration may require permission or an attached microphone.",
    };
  });
}

export interface ServiceProbeSnapshot {
  asr: {
    health: AsrServiceHealthPayload | null;
    modelStatus: AsrModelStatusPayload | null;
    error: string | null;
  };
  rewrite: {
    health: RewriteServiceHealthPayload | null;
    modelStatus: RewriteModelStatusPayload | null;
    error: string | null;
  };
}

function getServiceFetchers() {
  return {
    asr: isProxyRuntime() ? createProxyFetch("/api/asr") : undefined,
    rewrite: isProxyRuntime() ? createProxyFetch("/api/rewrite") : undefined,
  };
}

async function refreshServiceBadges(serviceBadges: ServiceBadge[]): Promise<ServiceBadge[]> {
  const fetchers = getServiceFetchers();

  const [asr, rewrite] = await Promise.allSettled([
    getAsrHealth({ fetch: fetchers.asr }),
    getRewriteHealth({ fetch: fetchers.rewrite }),
  ]);

  return serviceBadges.map((badge) => {
    if (badge.id === "asr") {
      if (asr.status === "fulfilled") {
        return {
          ...badge,
          health: asr.value.status,
          detail: `${asr.value.runtime.engine} on ${asr.value.runtime.device} / ${asr.value.runtime.warm ? "warm" : "cold"}`,
        };
      }

      return mapFailureBadge(
        badge,
        isProxyRuntime()
          ? "ASR service not reachable through the browser dev proxy"
          : "ASR service is unreachable from the desktop shell",
      );
    }

    if (badge.id === "rewrite") {
      if (rewrite.status === "fulfilled") {
        return {
          ...badge,
          health: rewrite.value.status,
          detail: `${rewrite.value.runtime.engine} stub ready / ${rewrite.value.supportedFormattingModes.length} modes`,
        };
      }

      return mapFailureBadge(
        badge,
        isProxyRuntime()
          ? "Rewrite service not reachable through the browser dev proxy"
          : "Rewrite service is unreachable from the desktop shell",
      );
    }

    return badge;
  });
}

export async function fetchBootstrapPayload(): Promise<BootstrapPayload> {
  const tauriRuntime = isTauriRuntime();
  const browserSettings = !tauriRuntime ? loadPersistedSettings() : null;
  const bootstrapWarnings: string[] = [];
  const bootstrap = !tauriRuntime
    ? {
        ...mockBootstrapPayload,
        settings: browserSettings ?? mockBootstrapPayload.settings,
      }
    : await invoke<BootstrapPayload>("get_app_bootstrap").catch((error) => {
        const formatted = formatUnknownError(error);
        bootstrapWarnings.push(
          `Native bootstrap failed and the shell fell back to mock bootstrap data. ${formatted.message}`,
        );

        return {
          ...mockBootstrapPayload,
          nativeRuntime: {
            runtime: "tauri-shell",
            captureRuntime: "native-unavailable",
            settingsPath: null,
            logPath: null,
            settingsLoadedFromDisk: false,
            settingsError: formatted.message,
            availableMicrophoneCount: 0,
            supportsMicrophoneEnumeration: false,
            supportsClipboardInsertion: false,
            supportsSimulatedTyping: false,
            supportsGlobalHotkeys: false,
            serviceRoutes: [],
            notes: [
              "Tauri runtime was detected, but native bootstrap failed.",
              "The shell is using mock bootstrap data until the native commands are fixed.",
            ],
          },
        } satisfies BootstrapPayload;
      });
  const persistedHistory = loadPersistedHistory();
  let availableMicrophones = bootstrap.availableMicrophones;
  if (!tauriRuntime) {
    try {
      availableMicrophones = await listBrowserMicrophones();
    } catch (error) {
      const formatted = formatUnknownError(error);
      bootstrapWarnings.push(
        `Browser microphone enumeration failed during bootstrap. ${formatted.message}`,
      );
    }
  }
  const nativeRuntime = tauriRuntime
    ? await invoke<NativeRuntimeInfo>("get_native_runtime_info").catch((error) => {
        const formatted = formatUnknownError(error);
        bootstrapWarnings.push(
          `Native runtime-info command failed during bootstrap. ${formatted.message}`,
        );
        return bootstrap.nativeRuntime;
      })
    : await buildBrowserRuntimeInfo(availableMicrophones);
  const runtime = tauriRuntime ? "tauri-shell" : "browser-fallback";
  const refreshedBadges = await refreshServiceBadges(bootstrap.serviceBadges).catch(
    () => bootstrap.serviceBadges,
  );

  return {
    ...bootstrap,
    settings: tauriRuntime ? bootstrap.settings : browserSettings ?? bootstrap.settings,
    availableMicrophones,
    nativeRuntime: {
      ...nativeRuntime,
      notes: [...nativeRuntime.notes, ...bootstrapWarnings],
    },
    history: mergeHistory(bootstrap.history, persistedHistory),
    serviceBadges: mergeAudioBadge(refreshedBadges, runtime, availableMicrophones),
  };
}

export async function fetchServiceProbeSnapshot(): Promise<ServiceProbeSnapshot> {
  const fetchers = getServiceFetchers();
  const [asrHealth, rewriteHealth, asrModelStatus, rewriteModelStatus] = await Promise.allSettled([
    getAsrHealth({ fetch: fetchers.asr }),
    getRewriteHealth({ fetch: fetchers.rewrite }),
    getAsrModelStatus({ fetch: fetchers.asr }),
    getRewriteModelStatus({ fetch: fetchers.rewrite }),
  ]);

  return {
    asr: {
      health: asrHealth.status === "fulfilled" ? asrHealth.value : null,
      modelStatus: asrModelStatus.status === "fulfilled" ? asrModelStatus.value : null,
      error:
        asrHealth.status === "rejected"
          ? asrHealth.reason instanceof Error
            ? asrHealth.reason.message
            : "ASR health probe failed."
          : asrModelStatus.status === "rejected"
            ? asrModelStatus.reason instanceof Error
              ? asrModelStatus.reason.message
              : "ASR model-status probe failed."
            : null,
    },
    rewrite: {
      health: rewriteHealth.status === "fulfilled" ? rewriteHealth.value : null,
      modelStatus: rewriteModelStatus.status === "fulfilled" ? rewriteModelStatus.value : null,
      error:
        rewriteHealth.status === "rejected"
          ? rewriteHealth.reason instanceof Error
            ? rewriteHealth.reason.message
            : "Rewrite health probe failed."
          : rewriteModelStatus.status === "rejected"
            ? rewriteModelStatus.reason instanceof Error
              ? rewriteModelStatus.reason.message
              : "Rewrite model-status probe failed."
          : null,
    },
  };
}

export async function warmupLocalServices(input: {
  asrModelPreset: AppSettings["asrModelPreset"];
  rewriteStrength: AppSettings["rewriteStrength"];
  formattingMode: AppSettings["formattingMode"];
}) {
  const fetchers = getServiceFetchers();

  return Promise.all([
    warmupAsr({
      modelPreset: input.asrModelPreset,
      fetch: fetchers.asr,
    }),
    warmupRewrite({
      rewriteStrength: input.rewriteStrength,
      formattingMode: input.formattingMode,
      fetch: fetchers.rewrite,
    }),
  ]);
}

export async function restartLocalServices(input: {
  asrModelPreset: AppSettings["asrModelPreset"];
  rewriteStrength: AppSettings["rewriteStrength"];
  formattingMode: AppSettings["formattingMode"];
}) {
  const fetchers = getServiceFetchers();

  return Promise.all([
    restartAsrService({
      warm: true,
      modelPreset: input.asrModelPreset,
      fetch: fetchers.asr,
    }),
    restartRewriteService({
      warm: true,
      rewriteStrength: input.rewriteStrength,
      formattingMode: input.formattingMode,
      fetch: fetchers.rewrite,
    }),
  ]);
}

export async function persistSettings(settings: AppSettings): Promise<void> {
  if (!isTauriRuntime()) {
    persistSettingsToBrowserStorage(settings);
    return;
  }

  await invoke("save_settings", { settings });
}

export function getCaptureRuntime(): CaptureRuntime {
  return isTauriRuntime() ? "tauri-shell" : "browser-fallback";
}

export async function getNativeRuntimeInfo(): Promise<NativeRuntimeInfo> {
  if (isTauriRuntime()) {
    return invoke<NativeRuntimeInfo>("get_native_runtime_info");
  }

  return buildBrowserRuntimeInfo(await listBrowserMicrophones().catch(() => []));
}

export async function appendNativeLogEntry(entry: ActivityLogEntry): Promise<void> {
  if (!isTauriRuntime()) {
    return;
  }

  await invoke("log_client_event", {
    event: {
      level: entry.level,
      area: entry.area,
      message: entry.message,
      detail: entry.detail ?? null,
      timestamp: entry.timestamp,
    },
  });
}

export async function transcribeWithAsr(input: {
  utteranceId: string;
  source: "push-to-talk" | "continuous";
  audio: Blob;
  fileName?: string;
  mimeType?: string;
}): Promise<AsrTranscriptionResponse> {
  const fetch = isProxyRuntime() ? createProxyFetch("/api/asr") : undefined;

  return transcribeAudio({
    ...input,
    fetch,
  });
}

export async function rewriteWithService(
  input: RewriteRequestPayload,
): Promise<RewriteResponsePayload> {
  const fetch = isProxyRuntime() ? createProxyFetch("/api/rewrite") : undefined;

  return rewriteText({
    ...input,
    fetch,
  });
}

export async function insertTextWithRuntime(input: {
  text: string;
  mode: AppSettings["insertionMode"];
  targetApplication?: string | null;
}): Promise<NativeInsertionResult> {
  if (isTauriRuntime()) {
    return invoke<NativeInsertionResult>("insert_text", {
      input: {
        text: input.text,
        mode: input.mode,
        targetApplication: input.targetApplication ?? null,
      },
    });
  }

  if (input.mode === "manual-copy-only") {
    return {
      mode: input.mode,
      status: "manual-copy-required",
      fallbackUsed: false,
      targetApplication: input.targetApplication ?? null,
      insertedText: input.text,
      errorMessage: null,
      routedThrough: "in-app",
      requiresUserAction: true,
    };
  }

  try {
    await copyTextToClipboard(input.text);
    return {
      mode: input.mode,
      status: "clipboard-fallback",
      fallbackUsed: true,
      targetApplication: input.targetApplication ?? null,
      insertedText: input.text,
      errorMessage:
        input.mode === "simulated-typing"
          ? "Simulated typing is unavailable in browser fallback mode."
          : null,
      routedThrough: "clipboard",
      requiresUserAction: true,
    };
  } catch (error) {
    return {
      mode: input.mode,
      status: "manual-copy-required",
      fallbackUsed: true,
      targetApplication: input.targetApplication ?? null,
      insertedText: input.text,
      errorMessage:
        error instanceof Error
          ? error.message
          : "Clipboard write failed in the current runtime.",
      routedThrough: "in-app",
      requiresUserAction: true,
    };
  }
}

export async function copyTextToClipboard(text: string): Promise<void> {
  if (!navigator.clipboard?.writeText) {
    throw new Error("Clipboard access is unavailable in this runtime.");
  }

  await navigator.clipboard.writeText(text);
}

export async function readClipboardText(): Promise<string | null> {
  if (!navigator.clipboard?.readText) {
    return null;
  }

  try {
    return await navigator.clipboard.readText();
  } catch {
    return null;
  }
}
