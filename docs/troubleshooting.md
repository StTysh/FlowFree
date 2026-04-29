# Troubleshooting

This guide focuses on common local development and local runtime failures.

## Desktop app starts but services show offline

Check the local health endpoints:

```powershell
Invoke-WebRequest http://127.0.0.1:58080/health
Invoke-WebRequest http://127.0.0.1:58081/health
```

If either fails:

- confirm the service process is running
- confirm the service is bound to `127.0.0.1`
- confirm the expected port is not occupied by another process
- restart the service virtual environment and server process
- inspect the desktop Diagnostics activity log for the exact probe failure message

Useful log locations:

- Browser fallback: open Diagnostics and use `Copy log JSON`
- Tauri shell: inspect `%APPDATA%\\com.FlowFree.FlowFree\\logs\\desktop.log`
- Tauri settings file: `%APPDATA%\\com.FlowFree.FlowFree\\settings.json`

## `cargo` or `tauri` command problems

- run `rustc --version` and `cargo --version`
- ensure Rust was installed through `rustup`
- run `npm install` from the repo root so `@tauri-apps/cli` is available in the workspace
- reopen PowerShell after new tool installs

If `cargo` is missing, the browser/dev shell can still be used, but native readiness remains unvalidated.

## Python import or dependency failures

Symptoms usually mean the virtual environment is missing, inactive, or stale.

Fix:

```powershell
cd services/asr
python -m venv .venv
. .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt -e .[dev]
```

Repeat the same pattern for `services/rewrite`.

If imports succeed but the services still misbehave, enable file logging before retrying:

```powershell
$env:FLOWFREE_ASR_LOG_FILE_PATH = "C:\\temp\\flowfree-asr.log"
$env:FLOWFREE_REWRITE_LOG_FILE_PATH = "C:\\temp\\flowfree-rewrite.log"
```

## ASR warmup or transcription fails

- start with the stub backend to isolate transport and contract issues
- confirm uploaded audio is not empty
- confirm the service can parse the file type being sent
- if using `faster-whisper`, verify the local model is present and the environment variable is correct

Useful fallback:

```powershell
$env:FLOWFREE_ASR_MODEL_BACKEND = "stub"
```

Useful logging knobs:

```powershell
$env:FLOWFREE_ASR_LOG_LEVEL = "DEBUG"
$env:FLOWFREE_ASR_LOG_FILE_PATH = "C:\\temp\\flowfree-asr.log"
```

The ASR service now emits structured startup, request, warmup, restart, and transcription-failure events. HTTP failures also include a request ID header/body field when available.

## Rewrite output is too aggressive

The default should remain conservative.

Check that:

- rewrite strength is `safe-cleanup`
- filler removal is only enabled deliberately
- formatting mode matches the intended output

If output still looks risky, prefer passing through the raw transcript until the rewrite logic is corrected.

Useful logging knobs:

```powershell
$env:FLOWFREE_REWRITE_LOG_LEVEL = "DEBUG"
$env:FLOWFREE_REWRITE_LOG_FILE_PATH = "C:\\temp\\flowfree-rewrite.log"
```

The rewrite service now emits structured startup, request, warmup, restart, and failure events.

## Insertion problems

If simulated typing is unreliable in a given target app:

- fall back to clipboard/manual paste
- fall back further to manual copy only
- confirm the active target application allows synthetic input or clipboard paste

Current repo caveat:

- the browser/dev shell does not prove real OS-level paste or simulated typing into arbitrary Windows applications
- the current validated behavior is closer to copy-to-clipboard plus manual paste fallback than to finished native insertion

Do not hide insertion failures. Surface them in history and diagnostics.

Additional native notes:

- The Tauri shell now logs native settings-save and native insertion-command failures to `desktop.log`.
- The current native insertion path is still clipboard-based, so clipboard access failures are expected to appear both in the app diagnostics log and in the native desktop log.

## Validation command fails

Run the milestones in order:

```powershell
npm run validate:workspace
npm run validate:milestone1
npm run validate:milestone2
npm run validate:milestone3
npm run validate:milestone4
npm run validate:milestone5
npm run validate:milestone7
```

Interpretation:

- `validate:milestone1` checks scaffold and contract sanity for the repo as it exists today.
- `validate:milestone7` is the honest-readiness audit; use it before claiming native readiness, real ASR readiness, or gated-feature discipline.

If a later milestone fails, fix the lower-level service or contract issue first instead of patching around the symptom.

## Audio issues

- verify the selected microphone exists in Windows sound settings
- test the default device before debugging custom routing
- keep the capture path at the expected sample rate for ASR whenever possible
- use a headset microphone when room echo is causing unstable transcripts
