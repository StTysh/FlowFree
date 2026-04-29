# Architecture Overview

This repository targets a Windows-first, local-first dictation app, but the currently validated runtime is still a browser/dev-shell-first slice with native scaffolding alongside it.

The three main runtime surfaces are:

1. `apps/desktop`
   React UI plus a Tauri desktop shell scaffold. The browser fallback path is the validated development surface today.
2. `services/asr`
   Local FastAPI service for ASR health, warmup, and transcription. The default backend is still the deterministic stub.
3. `services/rewrite`
   Local FastAPI service for conservative transcript cleanup. The current implementation is deterministic heuristics, not a real local LLM backend.

## Design goals

- Keep microphone audio local by default.
- Optimize for low perceived latency and predictable failure handling.
- Separate desktop UX from inference services so each part can restart or degrade independently.
- Define shared contracts once in TypeScript, then keep service payloads aligned to them.

## High-level data flow

1. The desktop app captures microphone audio or uses a browser fallback during development.
   Today, the browser fallback is the path that is actually validated in the repo workflow.
2. The desktop shell segments or forwards audio for local ASR processing.
3. The ASR service returns partial/final transcript data plus utterance metadata.
4. The desktop app optionally calls the rewrite service for conservative cleanup.
5. The desktop shell attempts insertion, but the currently validated surface is still clipboard/manual-copy-oriented rather than real native typing into arbitrary apps.
6. History, diagnostics, and latency metrics remain visible in the desktop UI.

## Repo responsibilities

## `apps/desktop`

- React UI for transcript, history, settings, and diagnostics
- Tauri shell scaffold for future native desktop integration
- local orchestration between ASR, rewrite, and insertion
- smoke script for desktop UI checks
- browser fallback capture path is the current validated execution surface

## `services/asr`

- local HTTP endpoints on `127.0.0.1:58080`
- `/health` for runtime visibility
- `/warmup` for model initialization
- `/transcribe` for multipart audio transcription
- lightweight stub backend plus optional `faster-whisper` path
- no current validator treats the default path as proof of real-model readiness

## `services/rewrite`

- local HTTP endpoints on `127.0.0.1:58081`
- `/health` for runtime visibility
- `/rewrite` for deterministic conservative cleanup
- current milestone implementation is heuristic and local-only
- target architecture from the spec is a model-backed local rewrite engine
- current readiness should be described as heuristic cleanup, not llama.cpp-ready

## Shared packages

## `packages/shared-types`

- utterance lifecycle states
- transcript and rewrite payloads
- settings shape
- service health contracts
- insertion modes and statuses
- IPC command/event definitions

## `packages/config`

- local host and service ports
- default settings such as hotkey, rewrite mode, and VAD thresholds

## `packages/shared-client`

- typed helpers for probing ASR and rewrite health endpoints

## `packages/test-fixtures`

- fixture utterances and service payloads
- early helpers for contract and smoke validation

## Runtime state model

The shared contract defines the orchestrator states:

- `idle`
- `recording`
- `speech-detected`
- `transcribing`
- `partial-ready`
- `final-ready`
- `rewriting`
- `insertion-ready`
- `inserted`
- `error`

These states should remain the single lifecycle vocabulary used across desktop UI, service payloads, history, and diagnostics.

## Ports and locality

- ASR HTTP: `127.0.0.1:58080`
- Rewrite HTTP: `127.0.0.1:58081`
- Reserved desktop events websocket: `127.0.0.1:58082`

All services should bind to loopback by default. Do not widen bind addresses unless there is a deliberate, reviewed reason.

## Failure model

- If ASR is unavailable, the desktop app should surface degraded health immediately.
- If rewrite fails, raw transcript handling must still be possible.
- If insertion fails, clipboard fallback or manual copy must remain available.
- Each utterance should carry correlation-friendly debug metadata for diagnosis.

## Readiness caveats

- Browser fallback is still part of the main development flow, so native capture, global hotkeys, and native insertion are not yet proven.
- Stub-default ASR keeps the repo easy to bootstrap, but a green validation run does not prove real transcription quality.
- Rewrite health/model surfaces currently sit on top of heuristic cleanup logic, not a validated llama.cpp runtime.

## Architectural guardrails

- Keep the shared contracts explicit and versioned through code review.
- Prefer deterministic local fallbacks over unavailable external dependencies.
- Do not collapse service boundaries just to simplify development setup.
- Do not let the rewrite stage materially change meaning by default.
