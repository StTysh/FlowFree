import type { FlowFreeSettings } from "@flowfree/shared-types";

type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends Array<infer TItem>
    ? Array<DeepPartial<TItem>>
    : T[K] extends object
      ? DeepPartial<T[K]>
      : T[K];
};

export const FLOWFREE_LOCAL_HOST = "127.0.0.1" as const;

export const FLOWFREE_PORTS = {
  asrHttp: 58080,
  rewriteHttp: 58081,
  desktopEventsWs: 58082,
} as const;

export const DEFAULT_SETTINGS: Readonly<FlowFreeSettings> = {
  microphoneDeviceId: null,
  pushToTalkHotkey: {
    modifiers: ["ctrl", "shift"],
    key: "Space",
  },
  continuousMode: false,
  startOnBoot: false,
  asrModelPreset: "balanced",
  rewriteEnabled: true,
  rewriteStrength: "safe-cleanup",
  formattingMode: "smart-prose",
  fillerWordRemoval: false,
  insertionMode: "simulated-typing",
  loggingLevel: "info",
  backendPreference: "gpu-preferred",
  warmModelsOnStartup: true,
  experimentalLiveRewrite: false,
  historyRetention: {
    maxUtterances: 250,
    maxDays: 30,
    persistRawTranscripts: true,
    persistRewrittenTranscripts: true,
  },
  privacy: {
    storeTranscriptHistory: true,
    storeDebugLogs: true,
    redactDebugLogs: false,
  },
  vad: {
    speechThreshold: 0.6,
    silenceThreshold: 0.35,
    minSpeechMs: 120,
    minSilenceMs: 450,
    preSpeechPadMs: 150,
    maxUtteranceMs: 30000,
  },
};

export function createSettings(overrides: DeepPartial<FlowFreeSettings> = {}): FlowFreeSettings {
  return {
    ...DEFAULT_SETTINGS,
    ...overrides,
    pushToTalkHotkey: {
      ...DEFAULT_SETTINGS.pushToTalkHotkey,
      ...overrides.pushToTalkHotkey,
    },
    historyRetention: {
      ...DEFAULT_SETTINGS.historyRetention,
      ...overrides.historyRetention,
    },
    privacy: {
      ...DEFAULT_SETTINGS.privacy,
      ...overrides.privacy,
    },
    vad: {
      ...DEFAULT_SETTINGS.vad,
      ...overrides.vad,
    },
  };
}
