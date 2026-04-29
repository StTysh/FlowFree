import type {
  AsrTranscriptionResponse,
  AudioSource,
  CorrelationId,
  FlowFreeSettings,
  FlowFreeUtterance,
} from "@flowfree/shared-types";

export interface DemoScenario {
  id: string;
  label: string;
  partials: string[];
  rawText: string;
  rewrittenText: string;
  durationMs: number;
  audioBytes: number;
}

export const DEMO_SCENARIOS: DemoScenario[] = [
  {
    id: "status-update",
    label: "Status update",
    partials: [
      "draft the milestone two status update",
      "draft the milestone two status update with push to talk capture",
      "draft the milestone two status update with push to talk capture live partials and final transcript",
    ],
    rawText: "draft the milestone two status update with push to talk capture live partials and final transcript",
    rewrittenText:
      "Draft the Milestone 2 status update with push-to-talk capture, live partials, and final transcript.",
    durationMs: 2400,
    audioBytes: 48200,
  },
  {
    id: "email-followup",
    label: "Email follow-up",
    partials: [
      "send a quick follow up to the qa team",
      "send a quick follow up to the qa team with the latest smoke build",
      "send a quick follow up to the qa team with the latest smoke build and ask for regression notes by noon",
    ],
    rawText:
      "send a quick follow up to the qa team with the latest smoke build and ask for regression notes by noon",
    rewrittenText:
      "Send a quick follow-up to the QA team with the latest smoke build, and ask for regression notes by noon.",
    durationMs: 3100,
    audioBytes: 55680,
  },
  {
    id: "notes-mode",
    label: "Notes bullets",
    partials: [
      "next bullet local microphone fallback",
      "next bullet local microphone fallback proxy asr calls in browser mode",
      "next bullet local microphone fallback proxy asr calls in browser mode and explicit diagnostics when the service is down",
    ],
    rawText:
      "next bullet local microphone fallback proxy asr calls in browser mode and explicit diagnostics when the service is down",
    rewrittenText:
      "Next bullet: local microphone fallback, proxy ASR calls in browser mode, and explicit diagnostics when the service is down.",
    durationMs: 2800,
    audioBytes: 52340,
  },
];

function toIsoDate(input: number) {
  return new Date(input).toISOString();
}

function createUtterance(
  utteranceId: string,
  correlationId: CorrelationId,
  source: AudioSource,
  settings: FlowFreeSettings,
  scenario: DemoScenario,
  startedAt: number,
  finishedAt: number,
): FlowFreeUtterance {
  return {
    id: utteranceId,
    correlationId,
    state: "final-ready",
    transcript: {
      raw: scenario.rawText,
      rewritten: scenario.rewrittenText,
      stablePrefix: scenario.rewrittenText,
      unstableSuffix: "",
      partialRevision: scenario.partials.length,
      isFinal: true,
      language: "en",
      averageConfidence: 0.98,
    },
    insertion: {
      mode: settings.insertionMode,
      status: "pending",
      fallbackUsed: false,
      targetApplication: null,
      insertedText: null,
      errorMessage: null,
    },
    timing: {
      createdAt: toIsoDate(startedAt),
      updatedAt: toIsoDate(finishedAt),
      recordingStartedAt: toIsoDate(startedAt),
      speechStartedAt: toIsoDate(startedAt + 180),
      speechEndedAt: toIsoDate(finishedAt - 120),
      finalizedAt: toIsoDate(finishedAt),
    },
    settingsSnapshot: settings,
    debug: {
      source,
      serviceCorrelationId: correlationId,
      audioDurationMs: scenario.durationMs,
      vadTriggered: true,
      latency: {
        audioCaptureMs: 14,
        vadMs: 22,
        asrMs: 410,
        endToEndMs: finishedAt - startedAt,
      },
    },
  };
}

export function createDemoTranscriptionResponse(input: {
  utteranceId: string;
  correlationId: CorrelationId;
  source: AudioSource;
  settings: FlowFreeSettings;
  scenario: DemoScenario;
  startedAt: number;
}): AsrTranscriptionResponse {
  const finishedAt = input.startedAt + input.scenario.durationMs + 410;

  return {
    utteranceId: input.utteranceId,
    correlationId: input.correlationId,
    source: input.source,
    backend: "stub",
    partial: {
      text: input.scenario.partials.at(-1) ?? input.scenario.rawText,
      stablePrefix: input.scenario.partials.at(-1) ?? input.scenario.rawText,
      unstableSuffix: "",
      revision: input.scenario.partials.length,
    },
    final: {
      raw: input.scenario.rawText,
      rewritten: input.scenario.rewrittenText,
      stablePrefix: input.scenario.rewrittenText,
      unstableSuffix: "",
      partialRevision: input.scenario.partials.length,
      isFinal: true,
      language: "en",
      averageConfidence: 0.98,
    },
    utterance: createUtterance(
      input.utteranceId,
      input.correlationId,
      input.source,
      input.settings,
      input.scenario,
      input.startedAt,
      finishedAt,
    ),
    transport: {
      mimeType: "audio/webm",
      audioBytes: input.scenario.audioBytes,
      sampleRateHz: 48000,
      durationMs: input.scenario.durationMs,
    },
  };
}
