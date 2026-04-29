import type { LoggingLevel } from "./common.js";

export const ASR_MODEL_PRESETS = ["fast", "balanced", "best-quality"] as const;
export type AsrModelPreset = (typeof ASR_MODEL_PRESETS)[number];

export const REWRITE_STRENGTHS = ["off", "safe-cleanup", "stronger-rewrite"] as const;
export type RewriteStrength = (typeof REWRITE_STRENGTHS)[number];

export const FORMATTING_MODES = [
  "plain",
  "smart-prose",
  "email",
  "chat",
  "notes-bullets",
  "code-comments",
] as const;
export type FormattingMode = (typeof FORMATTING_MODES)[number];

export const INSERTION_MODES = [
  "simulated-typing",
  "clipboard-paste",
  "manual-copy-only",
] as const;
export type InsertionMode = (typeof INSERTION_MODES)[number];

export const BACKEND_PREFERENCES = ["gpu-preferred", "cpu-only"] as const;
export type BackendPreference = (typeof BACKEND_PREFERENCES)[number];

export interface HotkeyChord {
  modifiers: Array<"ctrl" | "alt" | "shift" | "meta">;
  key: string;
}

export interface VadSettings {
  speechThreshold: number;
  silenceThreshold: number;
  minSpeechMs: number;
  minSilenceMs: number;
  preSpeechPadMs: number;
  maxUtteranceMs: number;
}

export interface HistoryRetentionSettings {
  maxUtterances: number;
  maxDays: number;
  persistRawTranscripts: boolean;
  persistRewrittenTranscripts: boolean;
}

export interface PrivacySettings {
  storeTranscriptHistory: boolean;
  storeDebugLogs: boolean;
  redactDebugLogs: boolean;
}

export interface FlowFreeSettings {
  microphoneDeviceId: string | null;
  pushToTalkHotkey: HotkeyChord;
  continuousMode: boolean;
  startOnBoot: boolean;
  asrModelPreset: AsrModelPreset;
  rewriteEnabled: boolean;
  rewriteStrength: RewriteStrength;
  formattingMode: FormattingMode;
  fillerWordRemoval: boolean;
  insertionMode: InsertionMode;
  loggingLevel: LoggingLevel;
  backendPreference: BackendPreference;
  warmModelsOnStartup: boolean;
  experimentalLiveRewrite: boolean;
  historyRetention: HistoryRetentionSettings;
  privacy: PrivacySettings;
  vad: VadSettings;
}

