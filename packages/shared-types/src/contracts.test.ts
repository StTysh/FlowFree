import test from "node:test";
import assert from "node:assert/strict";

import {
  ASR_BACKENDS,
  FORMATTING_MODES,
  INSERTION_MODES,
  ORCHESTRATOR_STATES,
  TRANSCRIPT_EVENT_TYPES,
} from "./index.js";

test("orchestrator states cover the lifecycle from idle to terminal states", () => {
  assert.deepEqual(ORCHESTRATOR_STATES.slice(0, 3), ["idle", "recording", "speech-detected"]);
  assert.equal(ORCHESTRATOR_STATES.at(-1), "error");
});

test("formatting and insertion modes expose the spec variants", () => {
  assert.ok(FORMATTING_MODES.includes("smart-prose"));
  assert.ok(FORMATTING_MODES.includes("code-comments"));
  assert.deepEqual(INSERTION_MODES, [
    "simulated-typing",
    "clipboard-paste",
    "manual-copy-only",
  ]);
});

test("transcript event types include the stable update path", () => {
  assert.ok(TRANSCRIPT_EVENT_TYPES.includes("transcript.partial"));
  assert.ok(TRANSCRIPT_EVENT_TYPES.includes("transcript.finalized"));
  assert.ok(TRANSCRIPT_EVENT_TYPES.includes("transcript.rewritten"));
});

test("asr backends include the deterministic stub and faster-whisper path", () => {
  assert.deepEqual(ASR_BACKENDS, ["stub", "faster-whisper"]);
});
