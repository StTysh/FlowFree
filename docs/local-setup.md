# Local Setup Guide

This guide is for local development on Windows. The spec remains the source of truth for behavior and requirements.

## Prerequisites

- Node.js 24+
- npm 11+
- Python 3.11+
- Git
- Rust toolchain for Tauri desktop work only
- Visual Studio Build Tools with C++ workload for native Windows builds only

If you are only validating the currently proven repo path, Node plus Python is enough. Rust is still needed for native Tauri work, but the milestone validators do not prove full native readiness.

## Clone and bootstrap

```powershell
git clone <your-repo-url> FlowFree
cd FlowFree
npm install
npm run build
npm run test
```

## Install Python service dependencies

ASR service:

```powershell
cd services/asr
python -m venv .venv
. .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt -e .[dev]
cd ..\..
```

Rewrite service:

```powershell
cd services/rewrite
python -m venv .venv
. .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt -e .[dev]
cd ..\..
```

## Start the local services

ASR:

```powershell
cd services/asr
. .venv\Scripts\Activate.ps1
python -m uvicorn flowfree_asr.main:app --factory --host 127.0.0.1 --port 58080
```

Rewrite:

```powershell
cd services/rewrite
. .venv\Scripts\Activate.ps1
python -m uvicorn flowfree_rewrite.main:app --factory --host 127.0.0.1 --port 58081
```

## Start the desktop UI

Web UI only. This is the current validated path:

```powershell
cd apps/desktop
npm run dev
```

Tauri desktop shell. Treat this as native integration work, not as a proven end-to-end baseline:

```powershell
cd apps/desktop
npm run tauri:dev
```

## Useful root commands

```powershell
npm run build
npm run typecheck
npm run test
npm run validate:workspace
npm run validate:milestone1
npm run validate:milestone2
npm run validate:milestone3
npm run validate:milestone4
npm run validate:milestone5
npm run validate:milestone7
```

## Logging and diagnostics

Desktop/browser fallback:

- Activity logs are stored in browser localStorage when `privacy.storeDebugLogs` is enabled.
- Open the Diagnostics view and use `Copy log JSON` to export the current in-app log buffer.

Native desktop shell:

- The Tauri shell now exposes a native log file path in Diagnostics when the runtime can resolve it.
- Expected path pattern on Windows: `%APPDATA%\\com.FlowFree.FlowFree\\logs\\desktop.log`
- Settings are stored separately at `%APPDATA%\\com.FlowFree.FlowFree\\settings.json`

ASR service file logging:

```powershell
$env:FLOWFREE_ASR_LOG_LEVEL = "INFO"
$env:FLOWFREE_ASR_LOG_FILE_PATH = "C:\\temp\\flowfree-asr.log"
```

Rewrite service file logging:

```powershell
$env:FLOWFREE_REWRITE_LOG_LEVEL = "INFO"
$env:FLOWFREE_REWRITE_LOG_FILE_PATH = "C:\\temp\\flowfree-rewrite.log"
```

If no service log file path is configured, both services still log structured request/error events to stdout.

## Recommended terminal layout

- Terminal 1: `services/asr`
- Terminal 2: `services/rewrite`
- Terminal 3: `apps/desktop`
- Terminal 4: repo root validation commands

## First-run sanity check

1. Confirm `GET http://127.0.0.1:58080/health` responds.
2. Confirm `GET http://127.0.0.1:58081/health` responds.
3. Start the desktop UI in browser/dev mode first.
4. Verify the diagnostics/settings views render.
5. Run `npm run validate:milestone1`.
6. Run `npm run validate:milestone7` to see what is still not native-ready or real-model-ready.
