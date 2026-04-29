import assert from "node:assert/strict";

import { buildServiceUrl, FLOWFREE_ENDPOINTS, transcribeAudio } from "../packages/shared-client/src/index.ts";
import {
  FIXTURE_ASR_AUDIO_FILE_NAME,
  FIXTURE_ASR_AUDIO_MIME_TYPE,
  createFixtureAsrAudioBlob,
  createFixtureAsrAudioBytes,
  createFixtureAsrRequest,
  createFixtureAsrTranscriptionResponse,
} from "../packages/test-fixtures/src/index.ts";
import type { AsrTranscriptionResponse } from "../packages/shared-types/src/index.ts";

type ValidationMode = "mock" | "live";

interface ValidationOptions {
  mode: ValidationMode;
}

function parseOptions(argv: string[]): ValidationOptions {
  let mode: ValidationMode = "mock";

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];

    if (argument === "--mode" && argv[index + 1]) {
      const candidate = argv[index + 1];
      if (candidate === "mock" || candidate === "live") {
        mode = candidate;
        index += 1;
        continue;
      }
    }

    if (argument.startsWith("--mode=")) {
      const candidate = argument.slice("--mode=".length);
      if (candidate === "mock" || candidate === "live") {
        mode = candidate;
      }
    }
  }

  return { mode };
}

function assertSharedResponseInvariants(
  response: AsrTranscriptionResponse,
  expected: ReturnType<typeof createFixtureAsrRequest>,
): void {
  const expectedAudioBytes = createFixtureAsrAudioBytes().length;

  assert.equal(response.utteranceId, expected.utteranceId);
  assert.equal(response.source, expected.source);
  assert.notEqual(response.correlationId.length, 0);
  assert.ok(response.backend === "stub" || response.backend === "faster-whisper");
  assert.equal(response.partial.stablePrefix + response.partial.unstableSuffix, response.partial.text);
  assert.equal(response.final.isFinal, true);
  assert.equal(response.final.stablePrefix + response.final.unstableSuffix, response.final.raw);
  assert.equal(response.utterance.id, response.utteranceId);
  assert.equal(response.utterance.correlationId, response.correlationId);
  assert.equal(response.utterance.state, "final-ready");
  assert.equal(response.utterance.transcript.raw, response.final.raw);
  assert.equal(response.utterance.transcript.isFinal, response.final.isFinal);
  assert.equal(response.utterance.debug.source, response.source);
  assert.equal(response.transport.audioBytes, expectedAudioBytes);

  if (response.transport.mimeType !== null) {
    assert.equal(response.transport.mimeType, expected.mimeType);
  }

  if (response.transport.sampleRateHz !== null) {
    assert.equal(response.transport.sampleRateHz, expected.sampleRateHz);
  }

  if (response.transport.durationMs !== null) {
    assert.equal(response.transport.durationMs, expected.durationMs);
  }
}

async function runMockValidation(): Promise<void> {
  const request = createFixtureAsrRequest();
  const expectedResponse = createFixtureAsrTranscriptionResponse({
    utteranceId: request.utteranceId,
    source: request.source,
  });

  const mockFetch: typeof fetch = async (input, init) => {
    assert.equal(String(input), buildServiceUrl(FLOWFREE_ENDPOINTS.asr, "/transcribe"));
    assert.equal(init?.method, "POST");
    assert.ok(init?.body instanceof FormData);

    const formData = init.body;
    assert.equal(formData.get("utteranceId"), request.utteranceId);
    assert.equal(formData.get("source"), request.source);

    const audio = formData.get("audio");
    assert.ok(audio instanceof File);
    assert.equal(audio.name, FIXTURE_ASR_AUDIO_FILE_NAME);
    assert.equal(audio.type, FIXTURE_ASR_AUDIO_MIME_TYPE);
    assert.deepEqual(new Uint8Array(await audio.arrayBuffer()), createFixtureAsrAudioBytes());

    return new Response(JSON.stringify(expectedResponse), {
      status: 200,
      headers: {
        "content-type": "application/json",
      },
    });
  };

  const response = await transcribeAudio({
    utteranceId: request.utteranceId,
    source: request.source,
    fileName: request.fileName,
    mimeType: request.mimeType,
    audio: createFixtureAsrAudioBlob(),
    fetch: mockFetch,
  });

  assertSharedResponseInvariants(response, request);
  assert.deepEqual(response, expectedResponse);
  console.log("ASR transcribe contract validation passed in mock mode.");
}

async function runLiveValidation(): Promise<void> {
  const request = createFixtureAsrRequest();
  const firstResponse = await transcribeAudio({
    utteranceId: request.utteranceId,
    source: request.source,
    fileName: request.fileName,
    mimeType: request.mimeType,
    audio: createFixtureAsrAudioBlob(),
  });

  const secondResponse = await transcribeAudio({
    utteranceId: request.utteranceId,
    source: request.source,
    fileName: request.fileName,
    mimeType: request.mimeType,
    audio: createFixtureAsrAudioBlob(),
  });

  assertSharedResponseInvariants(firstResponse, request);
  assertSharedResponseInvariants(secondResponse, request);
  assert.equal(firstResponse.backend, secondResponse.backend);
  assert.equal(firstResponse.final.raw, secondResponse.final.raw);
  assert.equal(firstResponse.partial.text, secondResponse.partial.text);
  assert.match(firstResponse.final.raw, /^Fixture /);

  console.log(
    `ASR transcribe contract validation passed against ${buildServiceUrl(FLOWFREE_ENDPOINTS.asr, "/transcribe")}.`,
  );
}

async function main(): Promise<void> {
  const options = parseOptions(process.argv.slice(2));

  if (options.mode === "live") {
    await runLiveValidation();
    return;
  }

  await runMockValidation();
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
