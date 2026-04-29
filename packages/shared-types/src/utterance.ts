import type { AudioSource, CorrelationId, FlowFreeId, IsoTimestamp } from "./common.js";
import type { FlowFreeSettings, InsertionMode } from "./settings.js";
import type { ServiceErrorSummary } from "./services.js";

export const ORCHESTRATOR_STATES = [
  "idle",
  "recording",
  "speech-detected",
  "transcribing",
  "partial-ready",
  "final-ready",
  "rewriting",
  "insertion-ready",
  "inserted",
  "error",
] as const;
export type OrchestratorState = (typeof ORCHESTRATOR_STATES)[number];
export type UtteranceState = Exclude<OrchestratorState, "idle">;

export const INSERTION_STATUSES = [
  "pending",
  "requested",
  "inserted",
  "clipboard-fallback",
  "manual-copy-required",
  "failed",
  "skipped",
] as const;
export type InsertionStatus = (typeof INSERTION_STATUSES)[number];

export interface TranscriptSnapshot {
  raw: string;
  rewritten: string | null;
  stablePrefix: string;
  unstableSuffix: string;
  partialRevision: number;
  isFinal: boolean;
  language: string | null;
  averageConfidence: number | null;
}

export interface UtteranceTiming {
  createdAt: IsoTimestamp;
  updatedAt: IsoTimestamp;
  recordingStartedAt?: IsoTimestamp;
  speechStartedAt?: IsoTimestamp;
  speechEndedAt?: IsoTimestamp;
  finalizedAt?: IsoTimestamp;
  rewriteCompletedAt?: IsoTimestamp;
  insertionCompletedAt?: IsoTimestamp;
}

export interface LatencyBreakdown {
  audioCaptureMs?: number;
  vadMs?: number;
  asrMs?: number;
  rewriteMs?: number;
  insertionMs?: number;
  endToEndMs?: number;
}

export interface InsertionOutcome {
  mode: InsertionMode;
  status: InsertionStatus;
  fallbackUsed: boolean;
  targetApplication: string | null;
  insertedText: string | null;
  errorMessage: string | null;
}

export interface UtteranceDebugMetadata {
  source: AudioSource;
  serviceCorrelationId: CorrelationId;
  audioDurationMs?: number;
  vadTriggered: boolean;
  latency: LatencyBreakdown;
  lastError?: ServiceErrorSummary;
}

export interface FlowFreeUtterance {
  id: FlowFreeId;
  correlationId: CorrelationId;
  state: UtteranceState;
  transcript: TranscriptSnapshot;
  insertion: InsertionOutcome;
  timing: UtteranceTiming;
  settingsSnapshot: FlowFreeSettings;
  debug: UtteranceDebugMetadata;
}

