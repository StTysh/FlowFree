import test from "node:test";
import assert from "node:assert/strict";

import {
  FIXTURE_ASR_AUDIO_DURATION_MS,
  FIXTURE_ASR_AUDIO_FILE_NAME,
  FIXTURE_ASR_AUDIO_MIME_TYPE,
  FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ,
  createFixtureAsrAudioBytes,
  createFixtureAsrRequest,
  createFixtureAsrTranscriptionResponse,
} from "./index.js";

test("fixture audio bytes are deterministic WAV data", () => {
  const first = createFixtureAsrAudioBytes();
  const second = createFixtureAsrAudioBytes();
  const decoder = new TextDecoder("ascii");

  assert.deepEqual(first, second);
  assert.equal(decoder.decode(first.slice(0, 4)), "RIFF");
  assert.equal(decoder.decode(first.slice(8, 12)), "WAVE");
  assert.equal(first.length, 30764);
});

test("fixture request metadata stays aligned to the generated audio", () => {
  const request = createFixtureAsrRequest();

  assert.equal(request.fileName, FIXTURE_ASR_AUDIO_FILE_NAME);
  assert.equal(request.mimeType, FIXTURE_ASR_AUDIO_MIME_TYPE);
  assert.equal(request.sampleRateHz, FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ);
  assert.equal(request.durationMs, FIXTURE_ASR_AUDIO_DURATION_MS);
});

test("fixture transcription response exposes partial and final transcript surfaces", () => {
  const response = createFixtureAsrTranscriptionResponse();

  assert.equal(response.backend, "stub");
  assert.equal(response.partial.stablePrefix + response.partial.unstableSuffix, response.partial.text);
  assert.equal(response.final.raw, "flow free fixture ready");
  assert.equal(response.final.isFinal, true);
  assert.equal(response.utterance.id, response.utteranceId);
  assert.equal(response.utterance.correlationId, response.correlationId);
  assert.equal(response.utterance.transcript.raw, response.final.raw);
  assert.equal(response.transport.audioBytes, createFixtureAsrAudioBytes().length);
  assert.equal(response.transport.sampleRateHz, FIXTURE_ASR_AUDIO_SAMPLE_RATE_HZ);
});

test("fixture response ids and source can be overridden for smoke tests", () => {
  const response = createFixtureAsrTranscriptionResponse({
    utteranceId: "utt-live-123",
    correlationId: "corr-live-123",
    source: "continuous",
  });

  assert.equal(response.utteranceId, "utt-live-123");
  assert.equal(response.correlationId, "corr-live-123");
  assert.equal(response.source, "continuous");
  assert.equal(response.utterance.debug.source, "continuous");
});
