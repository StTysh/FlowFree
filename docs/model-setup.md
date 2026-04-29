# Model Setup Guide

FlowFree is designed for local-first inference. Model management should remain explicit and user-controlled.

## Current implementation status

- ASR already exposes a local service scaffold with a stub backend and an optional `faster-whisper` path.
- Rewrite currently uses deterministic local heuristics for safe cleanup.
- The spec target for rewrite is a local `llama.cpp`-based service or equivalent embedded local integration.
- A passing repo validation does not mean `faster-whisper` or `llama.cpp` are active. Check `/model/status` and the configured backend explicitly.

## ASR model strategy

The spec calls for three practical presets:

- `fast`
- `balanced`
- `best-quality`

The current ASR service is prepared for a `faster-whisper` backend. Start with local model files that fit the target machine and match the preset naming used in the repo contracts.

## ASR local setup

Install the optional ASR backend:

```powershell
cd services/asr
. .venv\Scripts\Activate.ps1
python -m pip install -e .[faster-whisper]
```

Set the backend and model:

```powershell
$env:FLOWFREE_ASR_MODEL_BACKEND = "faster-whisper"
$env:FLOWFREE_ASR_FASTER_WHISPER_MODEL = "large-v3-turbo"
```

Start the service:

```powershell
python -m uvicorn flowfree_asr.main:app --factory --host 127.0.0.1 --port 58080
```

If `faster-whisper` is unavailable or local setup is incomplete, the service should degrade to the deterministic stub backend instead of blocking all development.

If `/model/status` still reports `requestedBackend=stub` or `activeBackend=stub`, you are not on the real ASR path yet.

## Rewrite model strategy

The spec recommends a small local instruct model such as:

- `Qwen2.5-3B-Instruct`
- `Qwen2.5-1.5B-Instruct`

Use quantized GGUF variants that are small enough to keep local latency low while preserving stable, conservative cleanup quality.

## Rewrite guidance

Until the repo actually moves from heuristics to `llama.cpp`, describe the rewrite path as heuristic cleanup only.

When the repo does move from heuristics to `llama.cpp`, keep these guardrails:

- preserve meaning
- do not add facts
- keep names, numbers, and commands intact
- default to `safe-cleanup`
- only run rewrite on finalized transcript by default

## Model storage recommendations

- Keep large model files outside the git repo.
- Use stable local paths per machine.
- Document the chosen path in local environment variables or local config, not in committed source.
- Warm models on startup only when the machine can absorb the idle memory cost.

## Validation checklist

- ASR `/health` reports the expected backend and model name.
- ASR `/warmup` succeeds before first real dictation session.
- Rewrite remains local-only and conservative.
- Rewrite `/model/status` reports `backend=local-heuristic` today unless a real model-backed implementation has landed.
- Desktop settings reflect the model preset and backend state clearly.

## What the repo validators do not prove

- `validate:milestone1` proves the current scaffold and service contracts, not real-model readiness.
- `validate:milestone7` is the place to check whether docs and runtime defaults are still being described honestly.
