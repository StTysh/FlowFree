import { spawnSync } from "node:child_process";
import { access, readFile, readdir } from "node:fs/promises";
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

async function requirePath(relativePath, description) {
  if (!(await pathExists(relativePath))) {
    failures.push(`${description}: missing \`${relativePath}\``);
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

async function collectDocs(dirPath) {
  const entries = await readdir(dirPath, { withFileTypes: true });
  const files = [];

  for (const entry of entries) {
    const fullPath = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await collectDocs(fullPath)));
      continue;
    }

    if (!entry.isFile() || path.extname(entry.name).toLowerCase() !== ".md") {
      continue;
    }

    files.push(fullPath);
  }

  return files;
}

async function validateDocsCoverage() {
  const docsDir = path.join(rootDir, "docs");
  const allDocs = await collectDocs(docsDir);
  const authoredDocs = allDocs.filter((filePath) => path.basename(filePath) !== "README.md");

  if (authoredDocs.length === 0) {
    failures.push(
      "Milestone 5 documentation is incomplete: authored setup, build, troubleshooting, and packaging guides are missing.",
    );
    return;
  }

  const indexedDocs = await Promise.all(
    authoredDocs.map(async (filePath) => ({
      filePath,
      relativePath: path.relative(rootDir, filePath).replaceAll("\\", "/"),
      searchText: `${path.basename(filePath)}\n${await readFile(filePath, "utf8")}`.toLowerCase(),
    })),
  );

  const coverageChecks = [
    {
      label: "architecture overview",
      patterns: [/architecture/, /system design/, /overview/],
    },
    {
      label: "local setup guide",
      patterns: [/local setup/, /setup guide/, /quickstart/, /getting started/],
    },
    {
      label: "Windows build guide",
      patterns: [/windows build/, /tauri build/, /build guide/, /installer/, /msi/],
    },
    {
      label: "model setup guide",
      patterns: [/model setup/, /models/, /whisper/, /llama\.cpp/, /qwen/],
    },
    {
      label: "troubleshooting guide",
      patterns: [/troubleshoot/, /common issues/, /faq/],
    },
    {
      label: "performance tuning or latency tradeoffs guide",
      patterns: [/performance tuning/, /latency trade/, /latency/, /performance/],
    },
    {
      label: "developer contribution guide",
      patterns: [/contribut/, /development workflow/, /developer guide/],
    },
    {
      label: "packaging path documentation",
      patterns: [/packag/, /installer/, /tauri build/, /msi/, /bundle/],
    },
  ];

  for (const check of coverageChecks) {
    const matched = indexedDocs.some((doc) => check.patterns.some((pattern) => pattern.test(doc.searchText)));
    if (!matched) {
      failures.push(`Documentation coverage missing: ${check.label}.`);
    }
  }
}

async function validateRepoArtifacts() {
  await requirePath("apps/desktop/src/App.tsx", "Desktop application shell");
  await requirePath(
    "apps/desktop/src/components/diagnostics/DiagnosticsView.tsx",
    "Diagnostics page component",
  );
  await requirePath("apps/desktop/src/store/useAppStore.ts", "Desktop state store");
  await requirePath("apps/desktop/src-tauri/src/lib.rs", "Tauri native integration library");
  await requirePath("apps/desktop/src-tauri/Cargo.toml", "Tauri Cargo manifest");
  await requirePath("apps/desktop/src-tauri/tauri.conf.json", "Tauri configuration");
  await requirePath("services/asr/tests/test_routes.py", "ASR service tests");
  await requirePath("services/rewrite/tests/test_api.py", "Rewrite service API tests");
  await requirePath("services/rewrite/tests/test_engine.py", "Rewrite service engine tests");
  await requirePath("scripts/validate-milestone1.ps1", "Milestone 1 validator");
  await requirePath("scripts/validate-milestone2-asr-smoke.ps1", "Milestone 2 validator");
  await requirePath("scripts/validate-milestone3.ps1", "Milestone 3 validator");
  await requirePath("scripts/validate-milestone4.ps1", "Milestone 4 validator");

  if (failures.length > 0) {
    return;
  }

  const [appTsx, diagnosticsView, storeTs, tauriLib, desktopPackageJson] = await Promise.all([
    readRelative("apps/desktop/src/App.tsx"),
    readRelative("apps/desktop/src/components/diagnostics/DiagnosticsView.tsx"),
    readRelative("apps/desktop/src/store/useAppStore.ts"),
    readRelative("apps/desktop/src-tauri/src/lib.rs"),
    readRelative("apps/desktop/package.json"),
  ]);

  requireText(
    appTsx,
    /DiagnosticsView/,
    "Diagnostics route wiring missing in `apps/desktop/src/App.tsx`.",
  );
  requireText(
    diagnosticsView,
    /(latency|service health|diagnostics)/i,
    "Diagnostics view does not expose obvious diagnostics or latency surface text.",
  );
  requireText(
    storeTs,
    /diagnostics:/,
    "Desktop store does not appear to retain diagnostics state.",
  );
  requireText(
    storeTs,
    /mergeDiagnostics/,
    "Desktop store does not appear to merge diagnostics metrics.",
  );
  requireText(
    tauriLib,
    /get_diagnostics_snapshot|diagnostics:/,
    "Tauri native layer does not appear to expose diagnostics snapshot data.",
  );

  const desktopPackage = JSON.parse(desktopPackageJson);
  if (!desktopPackage.scripts?.["tauri:build"]) {
    failures.push("Desktop packaging path missing: `apps/desktop/package.json` does not define `tauri:build`.");
  }
  if (!desktopPackage.scripts?.["tauri:dev"]) {
    failures.push("Desktop runtime path missing: `apps/desktop/package.json` does not define `tauri:dev`.");
  }

  const locatorCommand = process.platform === "win32" ? "where.exe" : "which";
  const cargoCheck = spawnSync(locatorCommand, ["cargo"], {
    cwd: rootDir,
    encoding: "utf8",
  });

  if (cargoCheck.status === 0) {
    notes.push("Rust toolchain detected; running `cargo check` for the Tauri crate.");
    const cargoRun = spawnSync(
      "cargo",
      ["check", "--manifest-path", path.join("apps", "desktop", "src-tauri", "Cargo.toml")],
      {
        cwd: rootDir,
        stdio: "inherit",
      },
    );

    if (cargoRun.status !== 0) {
      failures.push("`cargo check` failed for `apps/desktop/src-tauri/Cargo.toml`.");
    }
  } else {
    warnings.push("Rust toolchain not available on PATH; skipping `cargo check` for the Tauri crate.");
  }
}

async function main() {
  await validateRepoArtifacts();
  await validateDocsCoverage();

  if (notes.length > 0) {
    for (const note of notes) {
      console.log(`[note] ${note}`);
    }
  }

  if (warnings.length > 0) {
    for (const warning of warnings) {
      console.warn(`[warn] ${warning}`);
    }
  }

  if (failures.length > 0) {
    console.error("Milestone 5 validation failed:");
    for (const failure of failures) {
      console.error(`- ${failure}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("Milestone 5 validation passed.");
  console.log(
    "Validated chained milestone prerequisites, hardening-related repo artifacts, diagnostics surfaces, packaging hooks, and authored docs coverage.",
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
