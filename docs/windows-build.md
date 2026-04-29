# Windows Build Guide

This guide covers the local Windows build path for FlowFree. It documents the intended native path, but it should not be read as proof that the repo is already a validated native Windows dictation app.

## Required tools

- Node.js 24+
- npm 11+
- Python 3.11+
- Rust stable via `rustup`
- Visual Studio 2022 Build Tools or full Visual Studio with:
  - Desktop development with C++
  - Windows 10/11 SDK
  - MSVC toolchain

## One-time environment setup

Install the Rust toolchain:

```powershell
winget install Rustlang.Rustup
rustup default stable
```

Confirm the basics:

```powershell
node --version
npm --version
python --version
rustc --version
cargo --version
```

## Build shared packages first

From the repo root:

```powershell
npm install
npm run build
```

This ensures the desktop app can resolve the local shared packages.

## Build the desktop frontend

```powershell
cd apps/desktop
npm run build
```

## Run the desktop app in development

```powershell
cd apps/desktop
npm run tauri:dev
```

Use this when iterating on UI, tray behavior, or native desktop integration.

For the currently validated repo flow, start with:

```powershell
cd apps/desktop
npm run dev
```

That browser/dev shell path is still the safest baseline for everyday validation.

## Create a Windows desktop build

```powershell
cd apps/desktop
npm run tauri:build
```

Expected outputs are produced by Tauri under the Rust target tree, typically inside:

- `apps/desktop/src-tauri/target/release/`
- `apps/desktop/src-tauri/target/release/bundle/`

Exact bundle formats depend on the current Tauri configuration and installed Windows tooling.

Before treating the result as meaningful:

- run `cargo check --manifest-path apps/desktop/src-tauri/Cargo.toml`
- run `npm run validate:milestone7`
- confirm you are not still relying on stub-default ASR or heuristic-only rewrite for the claim you want to make

## Service build notes

- The Python services are packaged and run independently from the desktop app today.
- They should be validated before any installer work, because desktop packaging is only useful if local ASR and rewrite services can start cleanly.

Suggested checks:

```powershell
cd services/asr
python -m pip install -r requirements.txt -e .[dev]
pytest tests

cd ..\rewrite
python -m pip install -r requirements.txt -e .[dev]
pytest tests
```

## Common Windows build failures

- `cargo` not found: install Rust and restart the shell.
- MSVC linker errors: install the Visual Studio C++ workload and Windows SDK.
- Tauri CLI missing: run `npm install` in the repo root so the workspace dependency is available.
- Python service import errors: ensure each service virtual environment is active and editable install succeeded.

## Honesty check

A successful native build only proves that the shell compiled. It does not by itself prove:

- real ASR by default
- real local rewrite-model readiness
- validated global hotkeys
- validated native capture or insertion across external Windows apps
