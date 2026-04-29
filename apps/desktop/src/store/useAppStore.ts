import type {
  AsrTranscriptionResponse,
  InsertionStatus,
  RewriteResponsePayload,
} from "@flowfree/shared-types";
import { create } from "zustand";
import {
  appendNativeLogEntry,
  copyTextToClipboard,
  getCaptureRuntime,
  persistSettings,
  readClipboardText,
} from "../lib/desktop";
import { formatUnknownError } from "../lib/errorFormatting";
import {
  type ActivityLogEntry,
  asHistoryEntry,
  type AppRoute,
  type AppSettings,
  type BootstrapPayload,
  type CapturePermission,
  type CaptureRuntime,
  type DiagnosticsMetric,
  type EngineState,
  type HistoryEntry,
  type LastTransportSummary,
  type NativeRuntimeInfo,
  type RewriteLifecycle,
  type ServiceBadge,
  type TranscriptOrigin,
  defaultSettings,
  mockBootstrapPayload,
  PLACEHOLDER_MICROPHONE_ID,
} from "../lib/contracts";
import { loadPersistedActivityLog, persistActivityLog } from "../lib/activityLogStorage";
import { persistHistory } from "../lib/historyStorage";

type SaveStatus = "idle" | "saving" | "saved" | "error";
const MAX_ACTIVITY_LOG_ENTRIES = 40;

interface SessionSnapshot {
  engineState: EngineState;
  partialTranscript: string;
  finalTranscript: string;
  rawTranscript: string;
  rewrittenTranscript: string;
  rewriteStatus: RewriteLifecycle;
  rewriteDetail: string | null;
  insertionStatus: InsertionStatus;
  insertionDetail: string | null;
  lastSubmissionOrigin: TranscriptOrigin;
  lastTransport: LastTransportSummary | null;
  lastError: string | null;
}

interface UndoEntry {
  utteranceId: string;
  snapshot: SessionSnapshot;
  previousClipboardText: string | null;
}

interface ActivityLogInput {
  level: ActivityLogEntry["level"];
  area: ActivityLogEntry["area"];
  message: string;
  detail?: string | null;
  utteranceId?: string;
  correlationId?: string;
}

function mergeBadge(
  badges: ServiceBadge[],
  id: ServiceBadge["id"],
  next: Partial<ServiceBadge>,
) {
  return badges.map((badge) => (badge.id === id ? { ...badge, ...next } : badge));
}

function mergeDiagnostics(existing: DiagnosticsMetric[], updates: DiagnosticsMetric[]) {
  const next = new Map(existing.map((metric) => [metric.id, metric]));

  for (const metric of updates) {
    next.set(metric.id, metric);
  }

  return Array.from(next.values());
}

function updateHistoryEntry(
  history: HistoryEntry[],
  utteranceId: string,
  patch: Partial<HistoryEntry>,
) {
  return history.map((entry) => (entry.id === utteranceId ? { ...entry, ...patch } : entry));
}

function createSessionSnapshot(state: AppStore): SessionSnapshot {
  return {
    engineState: state.engineState,
    partialTranscript: state.partialTranscript,
    finalTranscript: state.finalTranscript,
    rawTranscript: state.rawTranscript,
    rewrittenTranscript: state.rewrittenTranscript,
    rewriteStatus: state.rewriteStatus,
    rewriteDetail: state.rewriteDetail,
    insertionStatus: state.insertionStatus,
    insertionDetail: state.insertionDetail,
    lastSubmissionOrigin: state.lastSubmissionOrigin,
    lastTransport: state.lastTransport,
    lastError: state.lastError,
  };
}

function normalizeSettingsForCurrentRuntime(settings: AppSettings): {
  settings: AppSettings;
  notes: string[];
} {
  let next = settings;
  const notes: string[] = [];

  if (next.continuousMode) {
    next = {
      ...next,
      continuousMode: false,
    };
    notes.push("Continuous mode was disabled because no real continuous dictation path is implemented.");
  }

  if (next.insertionMode === "simulated-typing") {
    next = {
      ...next,
      insertionMode: "clipboard-paste",
    };
    notes.push("Simulated typing was downgraded to clipboard copy because native insertion is not available.");
  }

  if (next.microphoneDeviceId === PLACEHOLDER_MICROPHONE_ID) {
    next = {
      ...next,
      microphoneDeviceId: null,
    };
  }

  return {
    settings: next,
    notes,
  };
}

function applyHistoryPersistencePolicy(
  history: HistoryEntry[],
  settings: AppSettings,
): HistoryEntry[] {
  if (!settings.privacy.storeTranscriptHistory) {
    return [];
  }

  const cutoffTimestamp = Date.now() - settings.historyRetention.maxDays * 24 * 60 * 60 * 1000;

  return history
    .filter((entry) => {
      const parsed = Date.parse(entry.timestamp);
      return Number.isNaN(parsed) || parsed >= cutoffTimestamp;
    })
    .slice(0, settings.historyRetention.maxUtterances)
    .map((entry) => ({
      ...entry,
      rawTranscript: settings.historyRetention.persistRawTranscripts ? entry.rawTranscript : "",
      rewrittenTranscript: settings.historyRetention.persistRewrittenTranscripts
        ? entry.rewrittenTranscript
        : "",
    }));
}

function persistHistorySnapshot(history: HistoryEntry[], settings: AppSettings) {
  persistHistory(applyHistoryPersistencePolicy(history, settings));
}

function createActivityLogEntry(input: ActivityLogInput): ActivityLogEntry {
  const suffix =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.round(Math.random() * 1000)}`;

  return {
    id: `log-${suffix}`,
    timestamp: new Date().toISOString(),
    level: input.level,
    area: input.area,
    message: input.message,
    detail: input.detail ?? null,
    utteranceId: input.utteranceId,
    correlationId: input.correlationId,
  };
}

function prependActivityLog(
  activityLog: ActivityLogEntry[],
  entry: ActivityLogEntry,
): ActivityLogEntry[] {
  return [entry, ...activityLog].slice(0, MAX_ACTIVITY_LOG_ENTRIES);
}

interface AppStore {
  currentRoute: AppRoute;
  engineState: EngineState;
  serviceBadges: ServiceBadge[];
  availableMicrophones: Array<{ id: string; label: string }>;
  settings: AppSettings;
  nativeRuntimeInfo: NativeRuntimeInfo | null;
  history: HistoryEntry[];
  diagnostics: DiagnosticsMetric[];
  activityLog: ActivityLogEntry[];
  partialTranscript: string;
  finalTranscript: string;
  rawTranscript: string;
  rewrittenTranscript: string;
  rewriteStatus: RewriteLifecycle;
  rewriteDetail: string | null;
  insertionStatus: InsertionStatus;
  insertionDetail: string | null;
  captureRuntime: CaptureRuntime;
  capturePermission: CapturePermission;
  audioLevel: number;
  activeUtteranceId: string | null;
  lastSubmissionOrigin: TranscriptOrigin;
  lastTransport: LastTransportSummary | null;
  lastError: string | null;
  canUndoLastInsertion: boolean;
  saveStatus: SaveStatus;
  hydrate: (payload: BootstrapPayload) => void;
  recordActivity: (input: ActivityLogInput) => void;
  setRoute: (route: AppRoute) => void;
  replaceSettings: (settings: AppSettings) => void;
  saveSettings: () => Promise<void>;
  beginCapture: (input: {
    utteranceId: string;
    runtime: CaptureRuntime;
    source: HistoryEntry["source"];
  }) => void;
  markSpeechDetected: () => void;
  updateLivePreview: (preview: string) => void;
  updateAudioLevel: (level: number) => void;
  setCapturePermission: (permission: CapturePermission) => void;
  beginTranscribing: () => void;
  applyTranscription: (
    response: AsrTranscriptionResponse,
    origin: Exclude<TranscriptOrigin, "bootstrap">,
  ) => void;
  beginRewrite: (input: { utteranceId: string }) => void;
  applyRewriteResult: (input: {
    utteranceId: string;
    response: RewriteResponsePayload;
  }) => void;
  applyRewriteFailure: (input: { utteranceId: string; message: string }) => void;
  applyInsertionResult: (input: {
    utteranceId: string;
    status: InsertionStatus;
    detail: string;
    text: string;
    previousClipboardText: string | null;
    elapsedMs?: number;
  }) => void;
  undoLastDictation: () => Promise<void>;
  resetCaptureSession: () => void;
  setPipelineError: (message: string, detail?: string | null) => void;
  clearPipelineError: () => void;
  replaceServiceBadges: (serviceBadges: ServiceBadge[]) => void;
  clearActivityLog: () => void;
}

let undoStack: UndoEntry[] = [];
let pendingUndoSnapshot: SessionSnapshot | null = null;
const rewriteStartedAt = new Map<string, number>();
const persistedActivityLog = loadPersistedActivityLog();
let lastForwardedNativeLogId: string | null = null;

export const useAppStore = create<AppStore>((set, get) => ({
  currentRoute: "transcript",
  engineState: mockBootstrapPayload.engineState,
  serviceBadges: mockBootstrapPayload.serviceBadges,
  availableMicrophones: mockBootstrapPayload.availableMicrophones,
  settings: normalizeSettingsForCurrentRuntime(mockBootstrapPayload.settings ?? defaultSettings).settings,
  nativeRuntimeInfo: mockBootstrapPayload.nativeRuntime,
  history: mockBootstrapPayload.history,
  diagnostics: mockBootstrapPayload.diagnostics,
  activityLog: persistedActivityLog,
  partialTranscript: mockBootstrapPayload.partialTranscript,
  finalTranscript: mockBootstrapPayload.finalTranscript,
  rawTranscript: mockBootstrapPayload.rawTranscript,
  rewrittenTranscript: mockBootstrapPayload.rewrittenTranscript,
  rewriteStatus: "disabled",
  rewriteDetail: "Rewrite has not run for the current session.",
  insertionStatus: "pending",
  insertionDetail: "Insertion has not run for the current session.",
  captureRuntime: getCaptureRuntime(),
  capturePermission: "unknown",
  audioLevel: 0,
  activeUtteranceId: null,
  lastSubmissionOrigin: "bootstrap",
  lastTransport: null,
  lastError: null,
  canUndoLastInsertion: false,
  saveStatus: "idle",
  hydrate: (payload) => {
    const runtime = getCaptureRuntime();
    const normalized = normalizeSettingsForCurrentRuntime(payload.settings);
    persistHistorySnapshot(payload.history, normalized.settings);
    const runtimeMessages = [
      ...payload.nativeRuntime.notes.map((message) => ({
        level: "info" as const,
        area: "system" as const,
        message,
      })),
      ...(payload.nativeRuntime.settingsError
        ? [
            {
              level: "warn" as const,
              area: "system" as const,
              message: `Runtime settings warning: ${payload.nativeRuntime.settingsError}`,
            },
          ]
        : []),
      ...normalized.notes.map((message) => ({
        level: "warn" as const,
        area: "system" as const,
        message,
      })),
    ];
    pendingUndoSnapshot = null;
    set({
      engineState: payload.engineState,
      serviceBadges: payload.serviceBadges,
      availableMicrophones: payload.availableMicrophones,
      settings: normalized.settings,
      nativeRuntimeInfo: payload.nativeRuntime,
      history: payload.history,
      diagnostics: payload.diagnostics,
      activityLog: runtimeMessages.reduce(
        (entries, entry) =>
          prependActivityLog(
            entries,
            createActivityLogEntry({
              level: entry.level,
              area: entry.area,
              message: entry.message,
            }),
          ),
        persistedActivityLog.reduce(
          (entries, entry) => prependActivityLog(entries, entry),
          prependActivityLog([], createActivityLogEntry({
            level: "info",
            area: "system",
            message:
              runtime === "tauri-shell"
                ? "Tauri runtime detected and local history restored."
                : "Browser dev fallback bootstrapped and local history restored.",
          })),
        ),
      ),
      partialTranscript: payload.partialTranscript,
      finalTranscript: payload.finalTranscript,
      rawTranscript: payload.rawTranscript,
      rewrittenTranscript: payload.rewrittenTranscript,
      rewriteStatus: "disabled",
      rewriteDetail: "Rewrite will run after ASR finalization when enabled.",
      insertionStatus: "pending",
      insertionDetail: "Insertion will run after final text is ready.",
      captureRuntime: runtime,
      lastError: null,
      canUndoLastInsertion: undoStack.length > 0,
    });
  },
  recordActivity: (input) =>
    set((state) => ({
      activityLog: prependActivityLog(state.activityLog, createActivityLogEntry(input)),
    })),
  setRoute: (route) => set({ currentRoute: route }),
  replaceSettings: (settings) =>
    set((state) => {
      const normalized = normalizeSettingsForCurrentRuntime(settings);
      return {
        settings: normalized.settings,
        saveStatus: "idle",
        activityLog: normalized.notes.reduce(
          (entries, message) =>
            prependActivityLog(
              entries,
              createActivityLogEntry({
                level: "warn",
                area: "system",
                message,
              }),
            ),
          state.activityLog,
        ),
      };
    }),
  saveSettings: async () => {
    set({ saveStatus: "saving" });
    try {
      await persistSettings(get().settings);
      persistHistorySnapshot(get().history, get().settings);
      set((state) => ({
        saveStatus: "saved",
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "info",
            area: "system",
            message:
              state.nativeRuntimeInfo?.runtime === "tauri-shell"
                ? "Settings saved to the native desktop config."
                : "Settings saved to browser local storage.",
          }),
        ),
      }));
    } catch (error) {
      const formatted = formatUnknownError(error);
      set((state) => ({
        saveStatus: "error",
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "error",
            area: "system",
            message: "Saving shell settings failed.",
            detail:
              formatted.detail ??
              `${formatted.message}. Check browser storage or native settings-path access for the current runtime.`,
          }),
        ),
      }));
    }
  },
  beginCapture: ({ utteranceId, runtime, source }) =>
    set((state) => {
      pendingUndoSnapshot = createSessionSnapshot(state);

      return {
        engineState: "recording",
        captureRuntime: runtime,
        activeUtteranceId: utteranceId,
        lastError: null,
        audioLevel: 0,
        rewriteStatus: "disabled",
        rewriteDetail: "Rewrite has not run for this utterance yet.",
        insertionStatus: "pending",
        insertionDetail: "Insertion has not run for this utterance yet.",
        partialTranscript: "Listening locally. Keep holding push-to-talk and start speaking.",
        finalTranscript: "Release push-to-talk to send the captured audio to the local ASR service.",
        rawTranscript: "",
        rewrittenTranscript: "",
        serviceBadges: mergeBadge(state.serviceBadges, "audio", {
          health: "ready",
          detail:
            runtime === "tauri-shell"
              ? "Tauri runtime detected. Native capture still needs live validation."
              : "Browser dev fallback is actively recording",
        }),
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "info",
            area: "capture",
            message: `Started ${source} capture in ${runtime}.`,
            utteranceId,
          }),
        ),
      };
    }),
  markSpeechDetected: () =>
    set({
      engineState: "speech-detected",
      partialTranscript: "Speech detected locally. Keep talking, then release to transcribe.",
    }),
  updateLivePreview: (preview) =>
    set({
      engineState: "partial-ready",
      partialTranscript: preview,
    }),
  updateAudioLevel: (level) =>
    set({
      audioLevel: level,
    }),
  setCapturePermission: (permission) =>
    set((state) => ({
      capturePermission: permission,
      serviceBadges: mergeBadge(state.serviceBadges, "audio", {
        health: permission === "denied" ? "error" : permission === "unsupported" ? "degraded" : "ready",
        detail:
          permission === "granted"
            ? "Microphone permission granted for browser fallback capture"
            : permission === "denied"
              ? "Microphone permission denied in the browser runtime"
              : permission === "unsupported"
                ? "This runtime cannot access the browser microphone APIs"
                : "Microphone permission has not been requested yet",
      }),
      activityLog:
        permission === state.capturePermission
          ? state.activityLog
          : prependActivityLog(
              state.activityLog,
              createActivityLogEntry({
                level:
                  permission === "denied"
                    ? "error"
                    : permission === "unsupported"
                      ? "warn"
                      : "info",
                area: "capture",
                message:
                  permission === "granted"
                    ? "Microphone permission granted."
                    : permission === "denied"
                      ? "Microphone permission denied."
                      : permission === "unsupported"
                        ? "Microphone APIs are unavailable in this runtime."
                        : "Microphone permission reset to unknown.",
              }),
            ),
    })),
  beginTranscribing: () =>
    set((state) => ({
      engineState: "transcribing",
      audioLevel: 0,
      partialTranscript:
        state.partialTranscript.trim().length > 0
          ? state.partialTranscript
          : "Uploading the utterance to the local ASR service...",
      serviceBadges: mergeBadge(state.serviceBadges, "asr", {
        health: "warming",
        detail: "Submitting the utterance to the local ASR service",
      }),
      activityLog: prependActivityLog(
        state.activityLog,
        createActivityLogEntry({
          level: "info",
          area: "asr",
          message: "Submitting the captured utterance to the local ASR service.",
          utteranceId: state.activeUtteranceId ?? undefined,
        }),
      ),
    })),
  applyTranscription: (response, origin) =>
    set((state) => {
      const shouldRewrite = state.settings.rewriteEnabled && state.settings.rewriteStrength !== "off";
      const rewriteDetail = shouldRewrite
        ? "Cleanup queued after ASR finalization."
        : "Rewrite disabled for this utterance.";
      const rewriteStatus: RewriteLifecycle = shouldRewrite ? "pending" : "disabled";
      const rawTranscript = response.final.raw;
      const insertionStatus = response.utterance.insertion.status;
      const insertionDetail =
        response.utterance.insertion.errorMessage ??
        (insertionStatus === "requested"
          ? "Insertion was requested from the ASR response."
          : insertionStatus === "clipboard-fallback"
            ? "Insertion fell back to the clipboard before desktop post-processing."
            : insertionStatus === "manual-copy-required"
              ? "Insertion requires manual copy."
              : "Insertion has not been handled for this utterance yet.");
      const historyEntry = asHistoryEntry(response, {
        rewrittenTranscript: rawTranscript,
        insertionStatus,
        insertionDetail,
        rewriteStatus,
        rewriteDetail,
      });
      const nextHistory = [historyEntry, ...state.history].slice(
        0,
        state.settings.historyRetention.maxUtterances,
      );
      persistHistorySnapshot(nextHistory, state.settings);

      const latencyValue =
        response.utterance.debug.latency.asrMs != null
          ? `${response.utterance.debug.latency.asrMs} ms`
          : origin === "service"
            ? "Complete"
            : "Demo fixture";
      const audioLatencyValue =
        response.utterance.debug.latency.audioCaptureMs != null
          ? `${response.utterance.debug.latency.audioCaptureMs} ms`
          : response.transport.durationMs != null
            ? `${response.transport.durationMs} ms clip`
            : "Clip captured";
      const vadLatencyValue =
        response.utterance.debug.latency.vadMs != null
          ? `${response.utterance.debug.latency.vadMs} ms`
          : response.utterance.debug.vadTriggered
            ? "Speech detected"
            : "No speech detected";
      const totalLatencyValue =
        response.utterance.debug.latency.endToEndMs != null
          ? `${response.utterance.debug.latency.endToEndMs} ms`
          : "Awaiting rewrite";

      return {
        engineState: "final-ready",
        partialTranscript: response.partial.text || rawTranscript,
        finalTranscript: rawTranscript,
        rawTranscript,
        rewrittenTranscript: shouldRewrite ? "" : rawTranscript,
        rewriteStatus,
        rewriteDetail,
        insertionStatus,
        insertionDetail,
        history: nextHistory,
        diagnostics: mergeDiagnostics(state.diagnostics, [
          {
            id: "audio",
            label: "Audio capture",
            value: audioLatencyValue,
            target: "Mic ready",
          },
          {
            id: "vad",
            label: "Speech gate",
            value: vadLatencyValue,
            target: "Speech hint",
          },
          {
            id: "asr",
            label: "ASR path",
            value: origin === "service" ? latencyValue : "Demo fixture",
            target: "Service first",
          },
          {
            id: "rewrite",
            label: "Rewrite",
            value: shouldRewrite ? "Queued" : "Disabled",
            target: "Safe cleanup",
          },
          {
            id: "insertion",
            label: "Insertion",
            value:
              insertionStatus === "requested"
                ? "Requested"
                : insertionStatus === "clipboard-fallback"
                  ? "Clipboard ready"
                  : insertionStatus === "manual-copy-required"
                    ? "Manual copy"
                    : "Pending",
            target: "Clipboard or manual",
          },
          {
            id: "transport",
            label: "Transport",
            value: `${Math.max(1, Math.round(response.transport.audioBytes / 1024))} KB ${response.transport.mimeType ?? ""}`.trim(),
            target: "Local only",
          },
          {
            id: "total",
            label: "End-to-end",
            value: totalLatencyValue,
            target: "Low latency",
          },
        ]),
        serviceBadges: mergeBadge(
          mergeBadge(
            mergeBadge(
              mergeBadge(state.serviceBadges, "asr", {
                health: "ready",
                detail:
                  origin === "service"
                    ? "Latest utterance completed through the local ASR service"
                    : "Latest utterance completed through the desktop demo fixture",
              }),
              "rewrite",
              {
                health: shouldRewrite ? "warming" : "ready",
                detail: shouldRewrite
                  ? "Submitting the finalized transcript to the local rewrite service"
                  : "Rewrite disabled in settings; raw transcript remains the final output",
              },
            ),
            "insertion",
            {
              health:
                insertionStatus === "manual-copy-required"
                  ? "degraded"
                  : insertionStatus === "requested"
                    ? "warming"
                    : "ready",
              detail: insertionDetail,
            },
          ),
          "audio",
          {
            health: "ready",
            detail:
              state.captureRuntime === "tauri-shell"
                ? "Tauri runtime detected. Native capture still needs live validation."
                : "Browser dev fallback is ready for the next utterance",
          },
        ),
        activeUtteranceId: null,
        lastSubmissionOrigin: origin,
        lastTransport: {
          utteranceId: response.utteranceId,
          durationMs: response.transport.durationMs,
          audioBytes: response.transport.audioBytes,
          mimeType: response.transport.mimeType,
          sampleRateHz: response.transport.sampleRateHz,
        },
        lastError: null,
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "info",
            area: "asr",
            message: `Final transcript received from ${origin}.`,
            utteranceId: response.utteranceId,
            correlationId: response.correlationId,
          }),
        ),
      };
    }),
  beginRewrite: ({ utteranceId }) =>
    set((state) => {
      rewriteStartedAt.set(utteranceId, Date.now());
      const nextHistory = updateHistoryEntry(state.history, utteranceId, {
        rewriteStatus: "running",
        rewriteDetail: "Running local cleanup on the finalized transcript.",
      });
      persistHistorySnapshot(nextHistory, state.settings);

      return {
        engineState: "rewriting",
        rewriteStatus: "running",
        rewriteDetail: "Running local cleanup on the finalized transcript.",
        history: nextHistory,
        serviceBadges: mergeBadge(state.serviceBadges, "rewrite", {
          health: "warming",
          detail: "Running local cleanup on the finalized transcript",
        }),
        diagnostics: mergeDiagnostics(state.diagnostics, [
          {
            id: "rewrite",
            label: "Rewrite",
            value: "Running",
            target: "Safe cleanup",
          },
        ]),
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "info",
            area: "rewrite",
            message: "Running local cleanup on the finalized transcript.",
            utteranceId,
          }),
        ),
      };
    }),
  applyRewriteResult: ({ utteranceId, response }) =>
    set((state) => {
      const rewriteElapsedMs = rewriteStartedAt.has(utteranceId)
        ? Math.max(0, Date.now() - (rewriteStartedAt.get(utteranceId) ?? Date.now()))
        : null;
      rewriteStartedAt.delete(utteranceId);
      const rewriteStatus: RewriteLifecycle = response.passthrough
        ? "passthrough"
        : response.changed
          ? "applied"
          : "passthrough";
      const rewrittenText = response.rewrittenText || state.rawTranscript;
      const nextHistory = updateHistoryEntry(state.history, utteranceId, {
        rewrittenTranscript: rewrittenText,
        rewriteStatus,
        rewriteDetail: response.note,
      });
      persistHistorySnapshot(nextHistory, state.settings);

      return {
        engineState: "final-ready",
        finalTranscript: rewrittenText,
        rewrittenTranscript: rewrittenText,
        rewriteStatus,
        rewriteDetail: response.note,
        history: nextHistory,
        serviceBadges: mergeBadge(state.serviceBadges, "rewrite", {
          health: "ready",
          detail: response.note,
        }),
        diagnostics: mergeDiagnostics(state.diagnostics, [
          {
            id: "rewrite",
            label: "Rewrite",
            value:
              rewriteElapsedMs != null
                ? `${rewriteElapsedMs} ms`
                : response.passthrough
                  ? "Passthrough"
                  : response.changed
                    ? "Applied"
                    : "Ready",
            target: "Safe cleanup",
          },
        ]),
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "info",
            area: "rewrite",
            message:
              response.passthrough
                ? "Rewrite completed without changing the transcript."
                : "Rewrite completed and updated the finalized transcript.",
            utteranceId,
          }),
        ),
      };
    }),
  applyRewriteFailure: ({ utteranceId, message }) =>
    set((state) => {
      rewriteStartedAt.delete(utteranceId);
      const nextHistory = updateHistoryEntry(state.history, utteranceId, {
        rewrittenTranscript: state.rawTranscript,
        rewriteStatus: "failed-fallback",
        rewriteDetail: message,
      });
      persistHistorySnapshot(nextHistory, state.settings);

      return {
        engineState: "final-ready",
        finalTranscript: state.rawTranscript,
        rewrittenTranscript: state.rawTranscript,
        rewriteStatus: "failed-fallback",
        rewriteDetail: message,
        history: nextHistory,
        serviceBadges: mergeBadge(state.serviceBadges, "rewrite", {
          health: "degraded",
          detail: message,
        }),
        diagnostics: mergeDiagnostics(state.diagnostics, [
          {
            id: "rewrite",
            label: "Rewrite",
            value: "Raw fallback",
            target: "Safe cleanup",
          },
        ]),
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "warn",
            area: "rewrite",
            message,
            detail: message,
            utteranceId,
          }),
        ),
      };
    }),
  applyInsertionResult: ({ utteranceId, status, detail, text, previousClipboardText, elapsedMs }) =>
    set((state) => {
      const nextHistory = updateHistoryEntry(state.history, utteranceId, {
        insertionStatus: status,
        insertionDetail: detail,
        rewrittenTranscript: state.rewrittenTranscript || text,
      });
      persistHistorySnapshot(nextHistory, state.settings);

      const currentSnapshot = pendingUndoSnapshot ?? createSessionSnapshot(state);
      undoStack = [
        {
          utteranceId,
          snapshot: currentSnapshot,
          previousClipboardText,
        },
        ...undoStack,
      ].slice(0, 10);
      pendingUndoSnapshot = null;

      const insertionHealthy = status !== "manual-copy-required" && status !== "failed";

      return {
        engineState: insertionHealthy ? "inserted" : "insertion-ready",
        history: nextHistory,
        insertionStatus: status,
        insertionDetail: detail,
        canUndoLastInsertion: undoStack.length > 0,
        serviceBadges: mergeBadge(state.serviceBadges, "insertion", {
          health: insertionHealthy ? "ready" : "degraded",
          detail,
        }),
        diagnostics: mergeDiagnostics(state.diagnostics, [
          {
            id: "insertion",
            label: "Insertion",
            value:
              elapsedMs != null
                ? `${elapsedMs} ms`
                : status === "clipboard-fallback"
                  ? "Clipboard ready"
                  : status === "manual-copy-required"
                    ? "Manual copy"
                    : status,
            target: "Clipboard or manual",
          },
        ]),
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: status === "manual-copy-required" || status === "failed" ? "warn" : "info",
            area: "insertion",
            message: detail,
            utteranceId,
          }),
        ),
      };
    }),
  undoLastDictation: async () => {
    const entry = undoStack[0];

    if (!entry) {
      set({
        insertionStatus: "skipped",
        insertionDetail: "Nothing to undo yet.",
        activityLog: prependActivityLog(
          get().activityLog,
          createActivityLogEntry({
            level: "warn",
            area: "insertion",
            message: "Undo requested before any insertion was recorded.",
          }),
        ),
      });
      return;
    }

    let restoreDetail = "Restored the previous app state.";

    if (entry.previousClipboardText !== null) {
      try {
        await copyTextToClipboard(entry.previousClipboardText);
        restoreDetail = "Restored the previous app state and clipboard contents.";
      } catch {
        restoreDetail = "Restored the previous app state, but the previous clipboard contents could not be restored.";
      }
    } else {
      const clipboardSnapshot = await readClipboardText();
      restoreDetail =
        clipboardSnapshot === null
          ? "Restored the previous app state. Previous clipboard contents were unavailable."
          : "Restored the previous app state. Clipboard contents had already changed.";
    }

    undoStack = undoStack.slice(1);

    set((state) => {
      const nextHistory = state.history.filter((historyEntry) => historyEntry.id !== entry.utteranceId);
      persistHistorySnapshot(nextHistory, state.settings);

      return {
        ...entry.snapshot,
        history: nextHistory,
        insertionStatus: "skipped",
        insertionDetail: restoreDetail,
        canUndoLastInsertion: undoStack.length > 0,
        serviceBadges: mergeBadge(state.serviceBadges, "insertion", {
          health: "ready",
          detail: restoreDetail,
        }),
        diagnostics: mergeDiagnostics(state.diagnostics, [
          {
            id: "insertion",
            label: "Insertion",
            value: "Undone",
            target: "Clipboard or manual",
          },
        ]),
        activityLog: prependActivityLog(
          state.activityLog,
          createActivityLogEntry({
            level: "info",
            area: "insertion",
            message: restoreDetail,
            utteranceId: entry.utteranceId,
          }),
        ),
      };
    });
  },
  resetCaptureSession: () =>
    set((state) => {
      pendingUndoSnapshot = null;

      return {
        engineState: "idle",
        audioLevel: 0,
        activeUtteranceId: null,
        partialTranscript: "Hold push-to-talk to capture audio in browser fallback mode.",
        rewriteStatus: "disabled",
        rewriteDetail: "Rewrite will run after ASR finalization when enabled.",
        insertionStatus: "pending",
        insertionDetail: "Insertion will run after final text is ready.",
        serviceBadges: mergeBadge(state.serviceBadges, "audio", {
          health: "ready",
          detail:
            state.captureRuntime === "tauri-shell"
              ? "Tauri runtime detected. Native capture still needs live validation."
              : "Browser dev fallback is ready for the next utterance",
        }),
      };
    }),
  setPipelineError: (message, detail) =>
    set((state) => ({
      engineState: "error",
      audioLevel: 0,
      lastError: message,
      activeUtteranceId: null,
      serviceBadges: mergeBadge(state.serviceBadges, "asr", {
        health: "error",
        detail: message,
      }),
      activityLog: prependActivityLog(
        state.activityLog,
        createActivityLogEntry({
          level: "error",
          area: "system",
          message,
          detail: detail ?? message,
          utteranceId: state.activeUtteranceId ?? undefined,
        }),
      ),
    })),
  clearPipelineError: () => set({ lastError: null }),
  replaceServiceBadges: (serviceBadges) => set({ serviceBadges }),
  clearActivityLog: () => set({ activityLog: [] }),
}));

useAppStore.subscribe((state) => {
  persistActivityLog(state.activityLog, state.settings);

  const latestEntry = state.activityLog[0];
  if (
    latestEntry &&
    state.settings.privacy.storeDebugLogs &&
    lastForwardedNativeLogId !== latestEntry.id
  ) {
    lastForwardedNativeLogId = latestEntry.id;
    void appendNativeLogEntry(latestEntry).catch(() => {
      // Avoid recursive logging from the subscription path; the browser/local log remains available.
    });
  }
});
