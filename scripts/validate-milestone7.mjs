import { spawnSync } from "node:child_process";
import { access, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const failures = [];
const warnings = [];
const notes = [];

async function pathExists(relativePath) {
  try {
    await access(path.join(rootDir, relativePath));
    return true;
  } catch {
    return false;
  }
}

async function readRelative(relativePath) {
  return readFile(path.join(rootDir, relativePath), "utf8");
}

function requireText(haystack, pattern, description) {
  if (!pattern.test(haystack)) {
    failures.push(description);
  }
}

function warnIf(condition, message) {
  if (condition) {
    warnings.push(message);
  }
}

async function validateHonestyDocs() {
  const [
    docsIndex,
    modelSetup,
    windowsBuild,
    packaging,
    troubleshooting,
    performance,
  ] = await Promise.all([
    readRelative("docs/README.md"),
    readRelative("docs/model-setup.md"),
    readRelative("docs/windows-build.md"),
    readRelative("docs/packaging.md"),
    readRelative("docs/troubleshooting.md"),
    readRelative("docs/performance-tuning.md"),
  ]);

  requireText(
    docsIndex,
    /Validated path today:/,
    "`docs/README.md` must state the currently validated path explicitly.",
  );
  requireText(
    docsIndex,
    /Not proven by the current milestone validators:/,
    "`docs/README.md` must state what the milestone validators do not prove.",
  );
  requireText(
    docsIndex,
    /validate:milestone7/,
    "`docs/README.md` must document the Milestone 7 readiness audit.",
  );
  requireText(
    modelSetup,
    /stub backend/i,
    "`docs/model-setup.md` must say the default ASR path is still stub-capable.",
  );
  requireText(
    modelSetup,
    /heuristic cleanup/i,
    "`docs/model-setup.md` must describe the current rewrite implementation as heuristic cleanup.",
  );
  requireText(
    windowsBuild,
    /should not be read as proof/i,
    "`docs/windows-build.md` must distinguish buildability from product readiness.",
  );
  requireText(
    packaging,
    /not evidence that the packaged result is already a production-ready dictation app/i,
    "`docs/packaging.md` must distinguish packaging from readiness.",
  );
  requireText(
    troubleshooting,
    /does not prove real OS-level paste or simulated typing/i,
    "`docs/troubleshooting.md` must describe insertion limitations honestly.",
  );
  requireText(
    performance,
    /feature flag/i,
    "`docs/performance-tuning.md` must continue to call out feature-flagged behavior.",
  );
}

async function validateRuntimeSignals() {
  const [
    asrSettings,
    rewriteSettings,
    configDefaults,
    desktopContracts,
    settingsView,
    rewriteApiTest,
  ] = await Promise.all([
    readRelative("services/asr/src/flowfree_asr/config/settings.py"),
    readRelative("services/rewrite/src/flowfree_rewrite/config/settings.py"),
    readRelative("packages/config/src/index.ts"),
    readRelative("apps/desktop/src/lib/contracts.ts"),
    readRelative("apps/desktop/src/components/settings/SettingsView.tsx"),
    readRelative("services/rewrite/tests/test_api.py"),
  ]);

  warnIf(
    /model_backend:\s*str\s*=\s*Field\(default="stub"\)/.test(asrSettings),
    "Default ASR backend is still `stub`; real ASR is not out-of-box ready.",
  );
  warnIf(
    /model_backend:\s*str\s*=\s*Field\(default="local-heuristic"\)/.test(rewriteSettings),
    "Rewrite backend is still `local-heuristic`; llama.cpp readiness is not proven.",
  );
  warnIf(
    /experimentalLiveRewrite:\s*false/.test(configDefaults),
    "Experimental live rewrite remains off by default, which is correct for an unproven feature.",
  );
  warnIf(
    /browser-fallback/.test(desktopContracts),
    "The validated desktop runtime still includes a browser fallback path.",
  );
  warnIf(
    /Experimental live rewrite/.test(settingsView),
    "Experimental live rewrite is still surfaced in settings; keep its docs and gating language explicit.",
  );
  warnIf(
    /backend"\]\s*==\s*"local-heuristic"/.test(rewriteApiTest),
    "Tests still describe the rewrite backend as `local-heuristic`, confirming that real rewrite-model readiness has not landed.",
  );
}

function validateNativeToolchain() {
  const locatorCommand = process.platform === "win32" ? "where.exe" : "which";
  const cargoLocate = spawnSync(locatorCommand, ["cargo"], {
    cwd: rootDir,
    encoding: "utf8",
  });

  if (cargoLocate.status !== 0) {
    warnings.push("`cargo` is not on PATH here; native readiness cannot be validated from this environment.");
    return;
  }

  notes.push("Rust toolchain detected; running `cargo check` for the Tauri crate as part of the readiness audit.");
  const cargoCheck = spawnSync(
    "cargo",
    ["check", "--manifest-path", path.join("apps", "desktop", "src-tauri", "Cargo.toml")],
    {
      cwd: rootDir,
      encoding: "utf8",
    },
  );

  if (cargoCheck.status !== 0) {
    warnings.push("`cargo check` failed for the Tauri crate; native shell readiness remains unproven.");
  }
}

async function main() {
  const requiredPaths = [
    "scripts/validate-milestone1.ps1",
    "scripts/validate-milestone5.ps1",
  ];

  for (const relativePath of requiredPaths) {
    if (!(await pathExists(relativePath))) {
      failures.push(`Missing required readiness artifact: \`${relativePath}\`.`);
    }
  }

  if (failures.length === 0) {
    await validateHonestyDocs();
    await validateRuntimeSignals();
    validateNativeToolchain();
  }

  for (const note of notes) {
    console.log(`[note] ${note}`);
  }

  for (const warning of warnings) {
    console.warn(`[warn] ${warning}`);
  }

  if (failures.length > 0) {
    console.error("Milestone 7 readiness audit failed:");
    for (const failure of failures) {
      console.error(`- ${failure}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("Milestone 7 readiness audit passed.");
  console.log(
    "Docs and validation wording are aligned with the current repo truth. Review warnings above before claiming native readiness, real-model ASR readiness, or finished feature gating.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
