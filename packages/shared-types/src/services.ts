import type { FormattingMode } from "./settings.js";
import type { IsoTimestamp } from "./common.js";

export const SERVICE_NAMES = ["asr", "rewrite"] as const;
export type ServiceName = (typeof SERVICE_NAMES)[number];

export const SERVICE_HEALTH_STATUSES = [
  "starting",
  "warming",
  "ready",
  "degraded",
  "error",
] as const;
export type ServiceHealthStatus = (typeof SERVICE_HEALTH_STATUSES)[number];

export interface ServiceErrorSummary {
  code: string;
  message: string;
  recoverable: boolean;
  occurredAt: IsoTimestamp;
  detail?: string;
}

export interface ServiceQueueStats {
  pendingUtterances: number;
  activeUtterances: number;
  maxConcurrent: number;
}

export interface LocalServiceEndpoint {
  protocol: "http" | "ws";
  host: "127.0.0.1" | "localhost";
  port: number;
  path: string;
}

export interface ServiceRuntimeInfo {
  engine: string;
  device: "gpu" | "cpu";
  modelName?: string | null;
  modelPath?: string | null;
  warm: boolean;
  version?: string;
}

export interface AsrServiceHealthPayload {
  service: "asr";
  status: ServiceHealthStatus;
  checkedAt: IsoTimestamp;
  uptimeMs: number;
  runtime: ServiceRuntimeInfo & {
    engine: "faster-whisper" | "whisper-compatible";
  };
  queue: ServiceQueueStats;
  partialTranscripts: boolean;
  vad: {
    engine: "silero";
    loaded: boolean;
    sampleRateHz: number;
  };
  lastError?: ServiceErrorSummary;
}

export interface RewriteServiceHealthPayload {
  service: "rewrite";
  status: ServiceHealthStatus;
  checkedAt: IsoTimestamp;
  uptimeMs: number;
  runtime: ServiceRuntimeInfo & {
    engine: "llama.cpp";
  };
  queue: ServiceQueueStats;
  supportedFormattingModes: FormattingMode[];
  safeCleanupDefault: boolean;
  lastError?: ServiceErrorSummary;
}

export interface SystemHealthSnapshot {
  checkedAt: IsoTimestamp;
  asr: AsrServiceHealthPayload;
  rewrite: RewriteServiceHealthPayload;
}

