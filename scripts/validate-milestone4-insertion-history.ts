import assert from "node:assert/strict";

import { createSettings } from "../packages/config/src/index.ts";
import type {
  AsrTranscriptionResponse,
  InsertionStatus,
  RewriteResponsePayload,
} from "../packages/shared-types/src/index.ts";
import { DEMO_SCENARIOS, createDemoTranscriptionResponse } from "../apps/desktop/src/lib/demoTranscription.ts";
import { copyTextToClipboard } from "../apps/desktop/src/lib/desktop.ts";
import { mockBootstrapPayload } from "../apps/desktop/src/lib/contracts.ts";
import { useAppStore } from "../apps/desktop/src/store/useAppStore.ts";

function resetStore() {
  const settings = createSettings({
    insertionMode: "manual-copy-only",
    historyRetention: {
      maxUtterances: 2,
    },
    rewriteEnabled: true,
    rewriteStrength: "safe-cleanup",
  });

  useAppStore.getState().hydrate({
    ...mockBootstrapPayload,
    settings,
    history: [],
    partialTranscript: "Milestone 4 validation bootstrap",
    finalTranscript: "",
    rawTranscript: "",
    rewrittenTranscript: "",
  });

  useAppStore.setState({
    currentRoute: "transcript",
    captureRuntime: "browser-fallback",
    capturePermission: "unknown",
    audioLevel: 0,
    activeUtteranceId: null,
    lastSubmissionOrigin: "bootstrap",
    lastTransport: null,
    lastError: null,
    saveStatus: "idle",
  });

  return settings;
}

function createResponse(input: {
  utteranceId: string;
  correlationId: string;
  insertionStatus: InsertionStatus;
  source: "push-to-talk" | "continuous";
  scenarioIndex: number;
}): AsrTranscriptionResponse {
  const settings = useAppStore.getState().settings;
  const response = createDemoTranscriptionResponse({
    utteranceId: input.utteranceId,
    correlationId: input.correlationId,
    source: input.source,
    settings,
    scenario: DEMO_SCENARIOS[input.scenarioIndex] ?? DEMO_SCENARIOS[0],
    startedAt: Date.parse(`2026-04-18T0${input.scenarioIndex + 7}:00:00.000Z`),
  });

  response.utterance.insertion.mode = settings.insertionMode;
  response.utterance.insertion.status = input.insertionStatus;
  response.utterance.insertion.fallbackUsed = input.insertionStatus === "clipboard-fallback";
  response.utterance.insertion.errorMessage =
    input.insertionStatus === "manual-copy-required"
      ? "Native insertion unavailable; user must copy manually."
      : null;

  return response;
}

async function validateClipboardHelper(): Promise<void> {
  const originalNavigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, "navigator");
  const restoreNavigator = () => {
    if (originalNavigatorDescriptor) {
      Object.defineProperty(globalThis, "navigator", originalNavigatorDescriptor);
      return;
    }

    Reflect.deleteProperty(globalThis, "navigator");
  };

  try {
    let copiedText = "";
    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {
        clipboard: {
          writeText: async (text: string) => {
            copiedText = text;
          },
        },
      },
    });

    await copyTextToClipboard("Milestone 4 clipboard copy");
    assert.equal(copiedText, "Milestone 4 clipboard copy");

    Object.defineProperty(globalThis, "navigator", {
      configurable: true,
      value: {},
    });

    await assert.rejects(
      () => copyTextToClipboard("should fail"),
      /Clipboard access is unavailable in this runtime\./,
    );
  } finally {
    restoreNavigator();
  }
}

async function main(): Promise<void> {
  const settings = resetStore();
  const store = useAppStore;

  const firstResponse = createResponse({
    utteranceId: "utt-m4-001",
    correlationId: "corr-m4-001",
    insertionStatus: "requested",
    source: "push-to-talk",
    scenarioIndex: 0,
  });

  store.getState().beginCapture({
    utteranceId: firstResponse.utteranceId,
    runtime: "browser-fallback",
    source: firstResponse.source,
  });
  store.getState().markSpeechDetected();
  store.getState().updateLivePreview(firstResponse.partial.text);
  store.getState().beginTranscribing();
  store.getState().applyTranscription(firstResponse, "service");

  let state = store.getState();
  assert.equal(state.engineState, "final-ready");
  assert.equal(state.history.length, 1);
  assert.equal(state.history[0]?.id, firstResponse.utteranceId);
  assert.equal(state.history[0]?.insertionStatus, "requested");
  assert.equal(state.history[0]?.rewriteStatus, "pending");
  assert.equal(state.history[0]?.rawTranscript, firstResponse.final.raw);
  assert.equal(state.lastTransport?.utteranceId, firstResponse.utteranceId);
  assert.equal(state.serviceBadges.find((badge) => badge.id === "rewrite")?.health, "warming");

  const rewriteResult: RewriteResponsePayload = {
    status: "ok",
    service: "rewrite",
    rewriteStrength: settings.rewriteStrength,
    formattingMode: settings.formattingMode,
    originalText: firstResponse.final.raw,
    rewrittenText: firstResponse.final.rewritten ?? firstResponse.final.raw,
    changed: true,
    passthrough: false,
    note: "Applied safe cleanup during Milestone 4 validation.",
  };

  store.getState().beginRewrite({ utteranceId: firstResponse.utteranceId });
  store.getState().applyRewriteResult({
    utteranceId: firstResponse.utteranceId,
    response: rewriteResult,
  });

  state = store.getState();
  assert.equal(state.history[0]?.rewrittenTranscript, rewriteResult.rewrittenText);
  assert.equal(state.history[0]?.rewriteStatus, "applied");
  assert.equal(state.history[0]?.rewriteDetail, rewriteResult.note);

  const secondResponse = createResponse({
    utteranceId: "utt-m4-002",
    correlationId: "corr-m4-002",
    insertionStatus: "clipboard-fallback",
    source: "continuous",
    scenarioIndex: 1,
  });

  store.getState().applyTranscription(secondResponse, "demo");
  state = store.getState();
  assert.equal(state.history.length, 2);
  assert.equal(state.history[0]?.id, secondResponse.utteranceId);
  assert.equal(state.history[0]?.insertionStatus, "clipboard-fallback");
  assert.equal(state.history[1]?.id, firstResponse.utteranceId);

  const thirdResponse = createResponse({
    utteranceId: "utt-m4-003",
    correlationId: "corr-m4-003",
    insertionStatus: "manual-copy-required",
    source: "push-to-talk",
    scenarioIndex: 2,
  });

  store.getState().applyTranscription(thirdResponse, "service");
  state = store.getState();
  assert.equal(state.history.length, settings.historyRetention.maxUtterances);
  assert.deepEqual(
    state.history.map((entry) => entry.id),
    ["utt-m4-003", "utt-m4-002"],
  );
  assert.deepEqual(
    state.history.map((entry) => entry.insertionStatus),
    ["manual-copy-required", "clipboard-fallback"],
  );

  store.getState().applyRewriteFailure({
    utteranceId: thirdResponse.utteranceId,
    message: "Rewrite service unavailable; preserving raw transcript for manual copy.",
  });

  state = store.getState();
  assert.equal(state.finalTranscript, thirdResponse.final.raw);
  assert.equal(state.rewrittenTranscript, thirdResponse.final.raw);
  assert.equal(state.history[0]?.rewriteStatus, "failed-fallback");
  assert.equal(
    state.history[0]?.rewriteDetail,
    "Rewrite service unavailable; preserving raw transcript for manual copy.",
  );
  assert.equal(state.serviceBadges.find((badge) => badge.id === "rewrite")?.health, "degraded");

  await validateClipboardHelper();

  console.log("Milestone 4 insertion/history validation passed.");
  console.log(
    "Validated current desktop behavior: history prepending, history retention, insertion-status propagation, rewrite updates on history rows, and clipboard helper success/failure paths.",
  );
  console.log(
    "Native simulated typing, clipboard paste orchestration into external apps, and undo-last-dictation are not exposed on the current scripts-only surface and remain separate implementation work.",
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
