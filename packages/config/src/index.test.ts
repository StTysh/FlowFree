import test from "node:test";
import assert from "node:assert/strict";

import { createSettings, DEFAULT_SETTINGS, FLOWFREE_PORTS } from "./index.js";

test("default settings stay aligned to the conservative v1 behavior", () => {
  assert.equal(DEFAULT_SETTINGS.rewriteStrength, "safe-cleanup");
  assert.equal(DEFAULT_SETTINGS.insertionMode, "simulated-typing");
  assert.equal(DEFAULT_SETTINGS.continuousMode, false);
});

test("createSettings merges nested overrides without dropping defaults", () => {
  const settings = createSettings({
    historyRetention: { maxDays: 7 },
    vad: { maxUtteranceMs: 10000 },
  });

  assert.equal(settings.historyRetention.maxUtterances, DEFAULT_SETTINGS.historyRetention.maxUtterances);
  assert.equal(settings.historyRetention.maxDays, 7);
  assert.equal(settings.vad.maxUtteranceMs, 10000);
  assert.equal(settings.vad.minSpeechMs, DEFAULT_SETTINGS.vad.minSpeechMs);
  assert.deepEqual(FLOWFREE_PORTS, {
    asrHttp: 58080,
    rewriteHttp: 58081,
    desktopEventsWs: 58082,
  });
});

