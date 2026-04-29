# FlowFree Rewrite Service

Local-only FastAPI scaffold for conservative transcript cleanup.

## Purpose

- reserve the rewrite HTTP contract for desktop orchestration
- apply deterministic conservative cleanup locally in `safe-cleanup` mode
- keep configuration and app startup explicit before a later model-backed integration

## Local bootstrap

```powershell
cd services/rewrite
python -m venv .venv
. .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt -e .
python -m uvicorn flowfree_rewrite.main:app --factory --host 127.0.0.1 --port 58081
```

The default bind host is `127.0.0.1` so the service remains local-only unless changed intentionally.

## Rewrite behavior

- `off`: return the raw transcript unchanged
- `safe-cleanup`: trim whitespace, normalize punctuation spacing, capitalize sentence starts conservatively, and optionally remove obvious filler words
- `stronger-rewrite`: apply the safe cleanup pipeline plus a few extra deterministic heuristics such as standalone `i` normalization and terminal punctuation when it is clearly missing

## Local tests

```powershell
cd services/rewrite
python -m venv .venv
. .venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt -e .[dev]
pytest tests
```

The heuristics are intentionally deterministic and meaning-preserving so callers can rely on stable output during Milestone 3.
