import { createSettings } from "@flowfree/config";
import type {
  AsrTranscriptionResponse,
  AsrServiceHealthPayload,
  AudioSource,
  FlowFreeUtterance,
  RewriteServiceHealthPayload,
  TranscriptEvent,
} from "@flowfree/shared-types";

export function createFixtureUtterance(
  overrides: Partial<FlowFreeUtterance> = {},
): FlowFreeUtterance {
  return {
    id: "utt-fixture-001",
    correlationId: "corr-fixture-001",
    state: "final-ready",
    transcript: {
      raw: "hello flow free",
      rewritten: "Hello FlowFree.",
      stablePrefix: "Hello FlowFree.",
      unstableSuffix: "",
      partialRevision: 3,
      isFinal: true,
      language: "en",
      averageConfidence: 0.94,
    },
    insertion: {
      mode: "simulated-typing",
      status: "pending",
      fallbackUsed: false,
      targetApplication: null,
      insertedText: null,
      errorMessage: null,
    },
    timing: {
      createdAt: "2026-04-18T05:00:00.000Z",
      updatedAt: "2026-04-18T05:00:02.000Z",
      recordingStartedAt: "2026-04-18T05:00:00.000Z",
      speechStartedAt: "2026-04-18T05:00:00.200Z",
      speechEndedAt: "2026-04-18T05:00:01.500Z",
      finalizedAt: "2026-04-18T05:00:01.900Z",
    },
    settingsSnapshot: createSettings(),
    debug: {
      source: "push-to-talk",
      serviceCorrelationId: "svc-fixture-001",
      audioDurationMs: 1500,
      vadTriggered: true,
      latency: {
        audioCaptureMs: 10,
        vadMs: 30,
        asrMs: 260,
        rewriteMs: 85,
        endToEndMs: 420,
      },
    },
    ...overrides,
  };
}

export const FIXTURE_ASR_HEALTH: AsrServiceHealthPayload = {
  service: "asr",
  status: "ready",
  checkedAt: "2026-04-18T05:00:00.000Z",
  uptimeMs: 120000,
  runtime: {
    engine: "faster-whisper",
    device: "gpu",
    modelName: "large-v3-turbo",
    modelPath: "C:/models/whisper/large-v3-turbo",
    warm: true,
    version: "fixture",
  },
  queue: {
    pendingUtterances: 0,
    activeUtterances: 0,
    maxConcurrent: 1,
  },
  partialTranscripts: true,
  vad: {
    engine: "silero",
    loaded: true,
    sampleRateHz: 16000,
  },
};

export const FIXTURE_REWRITE_HEALTH: RewriteServiceHealthPayload = {
  service: "rewrite",
  status: "ready",
  checkedAt: "2026-04-18T05:00:00.000Z",
  uptimeMs: 120000,
  runtime: {
    engine: "llama.cpp",
    device: "gpu",
    modelName: "Qwen2.5-3B-Instruct",
    modelPath: "C:/models/rewrite/qwen2.5-3b-instruct.gguf",
    warm: true,
    version: "fixture",
  },
  queue: {
    pendingUtterances: 0,
    activeUtterances: 0,
    maxConcurrent: 1,
  },
  supportedFormattingModes: [
    "plain",
    "smart-prose",
    "email",
    "chat",
    "notes-bullets",
    "code-comments",
  ],
  safeCleanupDefault: true,
};

export const FIXTURE_FINAL_TRANSCRIPT_EVENT: TranscriptEvent = {
  type: "transcript.finalized",
  utteranceId: "utt-fixture-001",
  correlationId: "corr-fixture-001",
  emittedAt: "2026-04-18T05:00:01.900Z",
  state: "final-ready",
  text: "hello flow free",
  stablePrefix: "hello flow free",
  unstableSuffix: "",
  revision: 3,
};

export const FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ = 16000;
export const FIXTURE_ASR_AUDIO_DURATION_MS = 960;
export const FIXTURE_ASR_AUDIO_MIME_TYPE = "audio/wav";
export const FIXTURE_ASR_AUDIO_FILE_NAME = "fixture-push-to-talk.wav";

const FIXTURE_ASR_AUDIO_PCM_SAMPLE_COUNT = Math.floor(
  (FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ * FIXTURE_ASR_AUDIO_DURATION_MS) / 1000,
);
const FIXTURE_ASR_AUDIO_CHANNEL_COUNT = 1;
const FIXTURE_ASR_AUDIO_BITS_PER_SAMPLE = 16;
const FIXTURE_ASR_AUDIO_BLOCK_ALIGN =
  (FIXTURE_ASR_AUDIO_CHANNEL_COUNT * FIXTURE_ASR_AUDIO_BITS_PER_SAMPLE) / 8;
const FIXTURE_ASR_AUDIO_BYTE_RATE =
  FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ * FIXTURE_ASR_AUDIO_BLOCK_ALIGN;

export interface FixtureAsrTranscriptionRequest {
  utteranceId: string;
  source: AudioSource;
  fileName: string;
  mimeType: string;
  sampleRateHz: number;
  durationMs: number;
}

export interface FixtureAsrTranscriptionOptions {
  utteranceId?: string;
  correlationId?: string;
  source?: AudioSource;
}

function buildFixturePcm16Samples(): Int16Array {
  const samples = new Int16Array(FIXTURE_ASR_AUDIO_PCM_SAMPLE_COUNT);

  for (let index = 0; index < samples.length; index += 1) {
    const progress = index / samples.length;
    const envelope = Math.min(progress * 8, (1 - progress) * 8, 1);
    const segment = Math.floor((index / samples.length) * 3);
    const frequency =
      segment === 0 ? 440 : segment === 1 ? 554.37 : 659.25;
    const amplitude =
      Math.sin((2 * Math.PI * frequency * index) / FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ) * 0.35;

    samples[index] = Math.round(amplitude * envelope * 32767);
  }

  return samples;
}

function encodePcm16Wave(samples: Int16Array, sampleRateHz: number): Uint8Array {
  const pcmByteLength = samples.length * 2;
  const buffer = new ArrayBuffer(44 + pcmByteLength);
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const encoder = new TextEncoder();

  bytes.set(encoder.encode("RIFF"), 0);
  view.setUint32(4, 36 + pcmByteLength, true);
  bytes.set(encoder.encode("WAVE"), 8);
  bytes.set(encoder.encode("fmt "), 12);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, FIXTURE_ASR_AUDIO_CHANNEL_COUNT, true);
  view.setUint32(24, sampleRateHz, true);
  view.setUint32(28, FIXTURE_ASR_AUDIO_BYTE_RATE, true);
  view.setUint16(32, FIXTURE_ASR_AUDIO_BLOCK_ALIGN, true);
  view.setUint16(34, FIXTURE_ASR_AUDIO_BITS_PER_SAMPLE, true);
  bytes.set(encoder.encode("data"), 36);
  view.setUint32(40, pcmByteLength, true);

  for (let index = 0; index < samples.length; index += 1) {
    view.setInt16(44 + index * 2, samples[index] ?? 0, true);
  }

  return bytes;
}

const FIXTURE_ASR_AUDIO_BYTES = encodePcm16Wave(
  buildFixturePcm16Samples(),
  FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ,
);

export function createFixtureAsrAudioBytes(): Uint8Array {
  return new Uint8Array(FIXTURE_ASR_AUDIO_BYTES);
}

export function createFixtureAsrAudioBlob(): Blob {
  return new Blob([createFixtureAsrAudioBytes()], {
    type: FIXTURE_ASR_AUDIO_MIME_TYPE,
  });
}

export function createFixtureAsrRequest(
  overrides: Partial<FixtureAsrTranscriptionRequest> = {},
): FixtureAsrTranscriptionRequest {
  return {
    utteranceId: "utt-fixture-asr-001",
    source: "push-to-talk",
    fileName: FIXTURE_ASR_AUDIO_FILE_NAME,
    mimeType: FIXTURE_ASR_AUDIO_MIME_TYPE,
    sampleRateHz: FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ,
    durationMs: FIXTURE_ASR_AUDIO_DURATION_MS,
    ...overrides,
  };
}

export function createFixtureAsrTranscriptionResponse(
  options: FixtureAsrTranscriptionOptions = {},
): AsrTranscriptionResponse {
  const requestOverrides: Partial<FixtureAsrTranscriptionRequest> = {};

  if (options.utteranceId) {
    requestOverrides.utteranceId = options.utteranceId;
  }

  if (options.source) {
    requestOverrides.source = options.source;
  }

  const request = createFixtureAsrRequest(requestOverrides);
  const correlationId = options.correlationId ?? "corr-fixture-asr-001";
  const finalizedTranscript = "flow free fixture ready";
  const utterance = createFixtureUtterance({
    id: request.utteranceId,
    correlationId,
    state: "final-ready",
    transcript: {
      raw: finalizedTranscript,
      rewritten: null,
      stablePrefix: finalizedTranscript,
      unstableSuffix: "",
      partialRevision: 3,
      isFinal: true,
      language: "en",
      averageConfidence: 0.98,
    },
    timing: {
      createdAt: "2026-04-18T06:15:00.000Z",
      updatedAt: "2026-04-18T06:15:01.320Z",
      recordingStartedAt: "2026-04-18T06:15:00.000Z",
      speechStartedAt: "2026-04-18T06:15:00.120Z",
      speechEndedAt: "2026-04-18T06:15:00.980Z",
      finalizedAt: "2026-04-18T06:15:01.320Z",
    },
    debug: {
      source: request.source,
      serviceCorrelationId: correlationId,
      audioDurationMs: request.durationMs,
      vadTriggered: true,
      latency: {
        audioCaptureMs: 8,
        vadMs: 18,
        asrMs: 172,
        endToEndMs: 243,
      },
    },
  });

  return {
    utteranceId: request.utteranceId,
    correlationId,
    source: request.source,
    backend: "stub",
    partial: {
      text: "flow free fixture",
      stablePrefix: "flow free",
      unstableSuffix: " fixture",
      revision: 2,
    },
    final: utterance.transcript,
    utterance,
    transport: {
      mimeType: request.mimeType,
      audioBytes: FIXTURE_ASR_AUDIO_BYTES.length,
      sampleRateHz: request.sampleRateHz,
      durationMs: request.durationMs,
    },
  };
}

export const FIXTURE_ASR_TRANSCRIPTION_RESPONSE = createFixtureAsrTranscriptionResponse();
