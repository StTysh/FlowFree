import test from "node:test";
import assert from "node:assert/strict";

import {
  getAsrPreflight,
  getAsrModelStatus,
  restartRewriteService,
  summarizeAsrPreflight,
  transcribeAudio,
  warmupAsr,
  warmupRewrite,
} from "./index.js";

function createJsonResponse(body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status: 200,
    headers: {
      "content-type": "application/json",
    },
  });
}

test("warmupAsr posts the selected preset to the local warmup endpoint", async () => {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const response = await warmupAsr({
    modelPreset: "balanced",
    fetch: async (url, init) => {
      calls.push({ url: String(url), init });
      return createJsonResponse({
        status: "accepted",
        service: "asr",
        warmed: true,
        selectedPreset: "balanced",
        modelName: "stub-balanced",
        modelPath: null,
        preflight: {
          requestedMode: "contract-validation",
          effectiveMode: "contract-validation",
          state: "contract-validation-only",
          contractValidationOnly: true,
          fallbackActive: false,
          canTranscribe: true,
          realModelReady: false,
          summary: "contract only",
          blockers: [],
          warnings: ["stub"],
        },
        note: "ok",
      });
    },
  });

  assert.equal(response.selectedPreset, "balanced");
  assert.equal(calls[0]?.url, "http://127.0.0.1:58080/warmup");
  assert.equal(calls[0]?.init?.method, "POST");
  assert.match(String(calls[0]?.init?.body), /balanced/);
});

test("getAsrModelStatus reads the local model status endpoint", async () => {
  const response = await getAsrModelStatus({
    fetch: async (url) => {
      assert.equal(String(url), "http://127.0.0.1:58080/model/status");
      return createJsonResponse({
        service: "asr",
        requestedBackend: "faster-whisper",
        activeBackend: "stub",
        defaultPreset: "balanced",
        activePreset: null,
        warmupOnStartup: false,
        availablePresets: ["fast", "balanced", "best-quality"],
        supportsPartialTranscripts: true,
        runtime: {
          engine: "whisper-compatible",
          device: "cpu",
          modelName: "stub-balanced",
          modelPath: null,
          warm: false,
        },
        queue: {
          pendingUtterances: 0,
          activeUtterances: 0,
          maxConcurrent: 1,
        },
        model: {
          configuredIdentifier: null,
          resolvedName: "stub-balanced",
          resolvedPath: null,
          presence: "missing",
          loaded: false,
          warm: false,
          note: "Configure FLOWFREE_ASR_FASTER_WHISPER_MODEL_PATH or FLOWFREE_ASR_FASTER_WHISPER_MODEL before using real ASR.",
        },
        preflight: {
          requestedMode: "real-asr",
          effectiveMode: "contract-validation",
          state: "blocked",
          contractValidationOnly: false,
          fallbackActive: true,
          canTranscribe: false,
          realModelReady: false,
          summary:
            "Real ASR is not ready. The service is running in stub fallback instead of a faster-whisper model.",
          blockers: ["Requested faster-whisper backend is unavailable; using contract-validation stub fallback."],
          warnings: [],
        },
        lifecycle: {
          startedAt: "2026-01-01T00:00:00Z",
          lastWarmupAt: null,
          lastWarmupHint: null,
          lastRestartAt: null,
          restartCount: 0,
        },
      });
    },
  });

  assert.equal(response.service, "asr");
  assert.equal(response.model.presence, "missing");
  assert.equal(response.preflight.state, "blocked");
});

test("rewrite model helpers hit their local endpoints with JSON payloads", async () => {
  const calls: Array<{ url: string; init: RequestInit | undefined }> = [];
  const fetch = async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init });
    if (String(url).endsWith("/warmup")) {
      return createJsonResponse({
        status: "accepted",
        service: "rewrite",
        warmed: true,
        selectedRewriteStrength: "safe-cleanup",
        selectedFormattingMode: "chat",
        modelName: "local-heuristic-safe-cleanup",
        modelPath: null,
        note: "ok",
      });
    }

    return createJsonResponse({
      status: "ok",
      service: "rewrite",
      restarted: true,
      warmed: true,
      restartCount: 1,
      selectedRewriteStrength: "stronger-rewrite",
      selectedFormattingMode: "email",
      note: "ok",
    });
  };

  const warmupResponse = await warmupRewrite({
    rewriteStrength: "safe-cleanup",
    formattingMode: "chat",
    fetch,
  });
  const restartResponse = await restartRewriteService({
    warm: true,
    rewriteStrength: "stronger-rewrite",
    formattingMode: "email",
    fetch,
  });

  assert.equal(warmupResponse.selectedFormattingMode, "chat");
  assert.equal(restartResponse.restartCount, 1);
  assert.equal(calls[0]?.url, "http://127.0.0.1:58081/warmup");
  assert.equal(calls[1]?.url, "http://127.0.0.1:58081/restart");
});

test("summarizeAsrPreflight distinguishes contract validation from end-user readiness", () => {
  const summary = summarizeAsrPreflight({
    health: {
      service: "asr",
      status: "degraded",
      checkedAt: "2026-01-01T00:00:00Z",
      uptimeMs: 100,
      runtime: {
        engine: "whisper-compatible",
        device: "cpu",
        modelName: "stub-balanced",
        modelPath: null,
        warm: false,
      },
      queue: {
        pendingUtterances: 0,
        activeUtterances: 0,
        maxConcurrent: 1,
      },
      partialTranscripts: true,
      vad: {
        engine: "silero",
        loaded: false,
        sampleRateHz: 16000,
      },
    },
    modelStatus: {
      service: "asr",
      requestedBackend: "stub",
      activeBackend: "stub",
      defaultPreset: "balanced",
      activePreset: "balanced",
      warmupOnStartup: false,
      availablePresets: ["fast", "balanced", "best-quality"],
      supportsPartialTranscripts: true,
      runtime: {
        engine: "whisper-compatible",
        device: "cpu",
        modelName: "stub-balanced",
        modelPath: null,
        warm: false,
      },
      queue: {
        pendingUtterances: 0,
        activeUtterances: 0,
        maxConcurrent: 1,
      },
      model: {
        configuredIdentifier: null,
        resolvedName: "stub-balanced",
        resolvedPath: null,
        presence: "not-required",
        loaded: false,
        warm: false,
        note: "stub",
      },
      preflight: {
        requestedMode: "contract-validation",
        effectiveMode: "contract-validation",
        state: "contract-validation-only",
        contractValidationOnly: true,
        fallbackActive: false,
        canTranscribe: true,
        realModelReady: false,
        summary: "Contract mode only",
        blockers: [],
        warnings: ["stub"],
      },
      lifecycle: {
        startedAt: "2026-01-01T00:00:00Z",
        lastWarmupAt: null,
        lastWarmupHint: null,
        lastRestartAt: null,
        restartCount: 0,
      },
    },
  });

  assert.equal(summary.contractValidationOnly, true);
  assert.equal(summary.readyForEndUserDictation, false);
  assert.equal(summary.canTranscribe, true);
});

test("getAsrPreflight fetches health and model status before deriving readiness", async () => {
  const calls: string[] = [];
  const snapshot = await getAsrPreflight({
    fetch: async (url) => {
      calls.push(String(url));
      if (String(url).endsWith("/health")) {
        return createJsonResponse({
          service: "asr",
          status: "ready",
          checkedAt: "2026-01-01T00:00:00Z",
          uptimeMs: 100,
          runtime: {
            engine: "faster-whisper",
            device: "gpu",
            modelName: "large-v3-turbo",
            modelPath: "C:/models/large-v3-turbo",
            warm: true,
          },
          queue: {
            pendingUtterances: 0,
            activeUtterances: 0,
            maxConcurrent: 1,
          },
          partialTranscripts: true,
          vad: {
            engine: "silero",
            loaded: false,
            sampleRateHz: 16000,
          },
        });
      }

      return createJsonResponse({
        service: "asr",
        requestedBackend: "faster-whisper",
        activeBackend: "faster-whisper",
        defaultPreset: "balanced",
        activePreset: "balanced",
        warmupOnStartup: true,
        availablePresets: ["fast", "balanced", "best-quality"],
        supportsPartialTranscripts: true,
        runtime: {
          engine: "faster-whisper",
          device: "gpu",
          modelName: "large-v3-turbo",
          modelPath: "C:/models/large-v3-turbo",
          warm: true,
        },
        queue: {
          pendingUtterances: 0,
          activeUtterances: 0,
          maxConcurrent: 1,
        },
        model: {
          configuredIdentifier: "C:/models/large-v3-turbo",
          resolvedName: "large-v3-turbo",
          resolvedPath: "C:/models/large-v3-turbo",
          presence: "present",
          loaded: true,
          warm: true,
          note: "Configured local faster-whisper model path is available.",
        },
        preflight: {
          requestedMode: "real-asr",
          effectiveMode: "real-asr",
          state: "ready",
          contractValidationOnly: false,
          fallbackActive: false,
          canTranscribe: true,
          realModelReady: true,
          summary: "faster-whisper is loaded and ready for local ASR.",
          blockers: [],
          warnings: [],
        },
        lifecycle: {
          startedAt: "2026-01-01T00:00:00Z",
          lastWarmupAt: "2026-01-01T00:00:01Z",
          lastWarmupHint: "balanced",
          lastRestartAt: null,
          restartCount: 0,
        },
      });
    },
  });

  assert.deepEqual(calls.sort(), [
    "http://127.0.0.1:58080/health",
    "http://127.0.0.1:58080/model/status",
  ]);
  assert.equal(snapshot.readyForEndUserDictation, true);
});

test("transcribeAudio surfaces JSON error detail from the ASR service", async () => {
  await assert.rejects(
    () =>
      transcribeAudio({
        utteranceId: "utt-1",
        source: "push-to-talk",
        audio: new Blob(["audio"], { type: "audio/wav" }),
        fetch: async () =>
          new Response(JSON.stringify({ detail: "Real ASR is not ready." }), {
            status: 503,
            statusText: "Service Unavailable",
            headers: { "content-type": "application/json" },
          }),
    }),
    /Real ASR is not ready\./,
  );
});

test("transcribeAudio surfaces request IDs from ASR error responses", async () => {
  await assert.rejects(
    () =>
      transcribeAudio({
        utteranceId: "utt-2",
        source: "push-to-talk",
        audio: new Blob(["audio"], { type: "audio/wav" }),
        fetch: async () =>
          new Response(JSON.stringify({ detail: "Model load failed.", requestId: "req-123" }), {
            status: 500,
            statusText: "Internal Server Error",
            headers: {
              "content-type": "application/json",
              "x-flowfree-request-id": "req-123",
            },
          }),
      }),
    /requestId: req-123/,
  );
});

test("service helpers keep URL context on transport failures", async () => {
  await assert.rejects(
    () =>
      getAsrModelStatus({
        fetch: async () => {
          throw new TypeError("fetch failed");
        },
      }),
    /GET http:\/\/127\.0\.0\.1:58080\/model\/status failed: fetch failed/,
  );
});
