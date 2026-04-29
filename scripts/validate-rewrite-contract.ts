import assert from "node:assert/strict";

import { buildServiceUrl, FLOWFREE_ENDPOINTS, rewriteText } from "../packages/shared-client/src/index.ts";

async function main(): Promise<void> {
  const safeCleanup = await rewriteText({
    text: "uh hello   ,world",
    rewriteStrength: "safe-cleanup",
    formattingMode: "plain",
    removeFillers: true,
  });

  assert.deepEqual(safeCleanup, {
    status: "ok",
    service: "rewrite",
    rewriteStrength: "safe-cleanup",
    formattingMode: "plain",
    originalText: "uh hello   ,world",
    rewrittenText: "Hello, world",
    changed: true,
    passthrough: false,
    note: "Applied conservative local cleanup heuristics without paraphrasing.",
  });

  const offMode = await rewriteText({
    text: "  keep raw spacing  ",
    rewriteStrength: "off",
    formattingMode: "plain",
    removeFillers: false,
  });

  assert.equal(offMode.rewrittenText, "  keep raw spacing  ");
  assert.equal(offMode.changed, false);
  assert.equal(offMode.passthrough, true);

  const stronger = await rewriteText({
    text: "i am here!!",
    rewriteStrength: "stronger-rewrite",
    formattingMode: "plain",
    removeFillers: false,
  });

  assert.equal(stronger.rewrittenText, "I am here!");
  assert.equal(stronger.changed, true);

  console.log(
    `Rewrite contract validation passed against ${buildServiceUrl(FLOWFREE_ENDPOINTS.rewrite, "/rewrite")}.`,
  );
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
