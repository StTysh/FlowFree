import type { AudioSource, CorrelationId, FlowFreeId } from "./common.js";
import type { FlowFreeUtterance, TranscriptSnapshot } from "./utterance.js";

export const ASR_BACKENDS = ["stub", "faster-whisper"] as const;
export type AsrBackend = (typeof ASR_BACKENDS)[number];

export interface TranscriptionPreview {
  text: string;
  stablePrefix: string;
  unstableSuffix: string;
  revision: number;
}

export interface TranscriptionTransportMetadata {
  mimeType: string | null;
  audioBytes: number;
  sampleRateHz: number | null;
  durationMs: number | null;
}

export interface AsrTranscriptionResponse {
  utteranceId: FlowFreeId;
  correlationId: CorrelationId;
  source: AudioSource;
  backend: AsrBackend;
  partial: TranscriptionPreview;
  final: TranscriptSnapshot;
  utterance: FlowFreeUtterance;
  transport: TranscriptionTransportMetadata;
}
