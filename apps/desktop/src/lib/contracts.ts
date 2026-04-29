import { createSettings } from "@flowfree/config";
import type {
  AsrTranscriptionResponse,
  FlowFreeSettings,
  InsertionStatus,
  OrchestratorState,
  ServiceHealthStatus,
} from "@flowfree/shared-types";

export type AppRoute = "transcript" | "history" | "settings" | "diagnostics";
export type EngineState = OrchestratorState;
export type ServiceHealth = ServiceHealthStatus | "offline";
export type AppSettings = FlowFreeSettings;
export type CaptureRuntime = "tauri-shell" | "browser-fallback";
export type CapturePermission = "unknown" | "granted" | "denied" | "unsupported";
export type TranscriptOrigin = "bootstrap" | "service" | "demo";
export type RewriteLifecycle =
  | "disabled"
  | "pending"
  | "running"
  | "applied"
  | "passthrough"
  | "failed-fallback";

export interface ServiceBadge {
  id: "audio" | "asr" | "rewrite" | "insertion";
  label: string;
  health: ServiceHealth;
  detail: string;
}

export interface DiagnosticsMetric {
  id: string;
  label: string;
  value: string;
  target: string;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  level: "info" | "warn" | "error";
  area: "system" | "capture" | "asr" | "rewrite" | "insertion";
  message: string;
  detail?: string | null;
  utteranceId?: string;
  correlationId?: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  source: "push-to-talk" | "continuous";
  rawTranscript: string;
  rewrittenTranscript: string;
  insertionStatus: InsertionStatus;
  insertionDetail: string;
  rewriteStatus: RewriteLifecycle;
  rewriteDetail: string;
}

export interface LastTransportSummary {
  utteranceId: string;
  durationMs: number | null;
  audioBytes: number;
  mimeType: string | null;
  sampleRateHz: number | null;
}

export interface ServiceRoute {
  service: string;
  baseUrl: string;
  healthPath: string;
  modelStatusPath: string;
  warmupPath: string;
  restartPath: string;
}

export interface NativeRuntimeInfo {
  runtime: string;
  captureRuntime: string;
  settingsPath: string | null;
  logPath?: string | null;
  settingsLoadedFromDisk: boolean;
  settingsError: string | null;
  availableMicrophoneCount: number;
  supportsMicrophoneEnumeration: boolean;
  supportsClipboardInsertion: boolean;
  supportsSimulatedTyping: boolean;
  supportsGlobalHotkeys: boolean;
  serviceRoutes: ServiceRoute[];
  notes: string[];
}

export interface NativeInsertionResult {
  mode: AppSettings["insertionMode"];
  status: InsertionStatus;
  fallbackUsed: boolean;
  targetApplication: string | null;
  insertedText: string | null;
  errorMessage: string | null;
  routedThrough: string;
  requiresUserAction: boolean;
}

export interface BootstrapPayload {
  engineState: EngineState;
  serviceBadges: ServiceBadge[];
  availableMicrophones: Array<{ id: string; label: string }>;
  settings: AppSettings;
  history: HistoryEntry[];
  diagnostics: DiagnosticsMetric[];
  partialTranscript: string;
  finalTranscript: string;
  rawTranscript: string;
  rewrittenTranscript: string;
  nativeRuntime: NativeRuntimeInfo;
}

export const PLACEHOLDER_MICROPHONE_ID = "__device-list-unavailable__";

export const defaultSettings: AppSettings = createSettings({
  microphoneDeviceId: null,
  insertionMode: "clipboard-paste",
});

export const mockBootstrapPayload: BootstrapPayload = {
  engineState: "idle",
  serviceBadges: [
    {
      id: "audio",
      label: "Audio",
      health: "ready",
      detail: "Browser dev fallback only. Native capture is not wired here.",
    },
    {
      id: "asr",
      label: "ASR",
      health: "warming",
      detail: "Local ASR service will be probed on startup.",
    },
    {
      id: "rewrite",
      label: "Rewrite",
      health: "warming",
      detail: "Rewrite service probe is available, but desktop integration is still incomplete.",
    },
    {
      id: "insertion",
      label: "Insertion",
      health: "degraded",
      detail: "Clipboard copy and manual copy are the only verified insertion paths.",
    },
  ],
  availableMicrophones: [
    {
      id: PLACEHOLDER_MICROPHONE_ID,
      label: "Device list unavailable in browser dev fallback",
    },
  ],
  settings: defaultSettings,
  history: [
    {
      id: "utt-001",
      timestamp: "2026-04-18T08:32:00Z",
      source: "push-to-talk",
      rawTranscript: "draft the status update for the prototype build",
      rewrittenTranscript: "Draft the status update for the prototype build.",
      insertionStatus: "clipboard-fallback",
      insertionDetail: "Copied to the clipboard; paste manually into the target app.",
      rewriteStatus: "applied",
      rewriteDetail: "Cleanup applied successfully.",
    },
    {
      id: "utt-002",
      timestamp: "2026-04-18T08:21:00Z",
      source: "push-to-talk",
      rawTranscript: "next bullet local model readiness diagnostics and startup checks",
      rewrittenTranscript: "Next bullet: local model readiness, diagnostics, and startup checks.",
      insertionStatus: "manual-copy-required",
      insertionDetail: "Manual copy was required because no automatic insertion path was available.",
      rewriteStatus: "passthrough",
      rewriteDetail: "Rewrite kept the utterance unchanged.",
    },
  ],
  diagnostics: [
    { id: "audio", label: "Audio capture", value: "Browser dev fallback", target: "Verify native later" },
    { id: "vad", label: "Speech gate", value: "Browser RMS hint only", target: "Replace with real VAD" },
    { id: "asr", label: "ASR path", value: "Waiting for first utterance", target: "Real model required" },
    { id: "rewrite", label: "Rewrite", value: "Idle", target: "Service-backed when configured" },
    { id: "insertion", label: "Insertion", value: "Clipboard or manual copy", target: "Native insertion pending" },
    { id: "total", label: "End-to-end", value: "Awaiting first utterance", target: "Measure after live test" },
  ],
  partialTranscript: "Hold push-to-talk to use the browser dev fallback, or run the dev demo fixture.",
  finalTranscript: "Final transcript output appears here after the ASR response returns.",
  rawTranscript: "final transcript output appears here after the asr response returns",
  rewrittenTranscript: "Final transcript output appears here after the ASR response returns.",
  nativeRuntime: {
    runtime: "browser-fallback",
    captureRuntime: "browser-fallback",
    settingsPath: null,
    logPath: null,
    settingsLoadedFromDisk: false,
    settingsError: null,
    availableMicrophoneCount: 0,
    supportsMicrophoneEnumeration: false,
    supportsClipboardInsertion: true,
    supportsSimulatedTyping: false,
    supportsGlobalHotkeys: false,
    serviceRoutes: [],
    notes: [
      "This browser build is a development fallback, not the primary product path.",
      "Settings persist to browser localStorage only in this runtime.",
      "Clipboard copy and manual copy are available; native insertion is not.",
    ],
  },
};

export function asHistoryEntry(
  response: AsrTranscriptionResponse,
  overrides: Partial<
    Pick<
      HistoryEntry,
      "rewrittenTranscript" | "insertionStatus" | "insertionDetail" | "rewriteStatus" | "rewriteDetail"
    >
  > = {},
): HistoryEntry {
  return {
    id: response.utteranceId,
    timestamp: response.utterance.timing.finalizedAt ?? response.utterance.timing.updatedAt,
    source: response.source,
    rawTranscript: response.final.raw,
    rewrittenTranscript:
      overrides.rewrittenTranscript ?? response.final.rewritten ?? response.final.raw,
    insertionStatus: overrides.insertionStatus ?? response.utterance.insertion.status,
    insertionDetail:
      overrides.insertionDetail ??
      response.utterance.insertion.errorMessage ??
      "Insertion has not been handled for this utterance yet.",
    rewriteStatus: overrides.rewriteStatus ?? "disabled",
    rewriteDetail: overrides.rewriteDetail ?? "Rewrite not requested for this utterance.",
  };
}
