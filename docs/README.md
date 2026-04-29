# FlowFree Docs

These guides explain how to build, run, and extend the current repository.

## Current status

- Validated path today: browser/dev shell plus local HTTP services, stub-default ASR, and heuristic rewrite.
- Not proven by the current milestone validators: native Tauri readiness, real ASR by default, llama.cpp-backed rewrite, or real external-app text insertion.
- Use the milestone validators as repo-scope checks, not as a shipping-readiness claim.

## Start here

- [Architecture Overview](./architecture.md)
- [Local Setup Guide](./local-setup.md)
- [Windows Build Guide](./windows-build.md)
- [Model Setup Guide](./model-setup.md)
- [Troubleshooting](./troubleshooting.md)
- [Performance Tuning](./performance-tuning.md)
- [Packaging Path](./packaging.md)

## Current repo shape

- `apps/desktop`: Tauri shell plus React UI
- `services/asr`: local FastAPI ASR service
- `services/rewrite`: local FastAPI rewrite service
- `packages/shared-types`: shared contracts for settings, IPC, utterances, ASR, and rewrite
- `packages/shared-client`: local client helpers for service communication
- `packages/config`: shared defaults and local port constants
- `packages/test-fixtures`: fixture helpers for integration and smoke flows
- `scripts`: milestone validation and smoke scripts

## Validation commands

Available today from the repo root:

```powershell
npm run build
npm run test
npm run validate:workspace
npm run validate:milestone1
npm run validate:milestone2
npm run validate:milestone3
npm run validate:milestone4
npm run validate:milestone5
npm run validate:milestone7
npm run validate:full
```

Validation intent:

- `validate:milestone1`: scaffold and service-contract sanity for the current repo defaults. It does not prove native readiness or real-model readiness.
- `validate:milestone7`: readiness and docs-honesty audit. It reports whether the repo still depends on browser fallback, stub-default ASR, heuristic rewrite, and non-gated features.
- `validate:full`: the latest repo validation path, currently ending at `validate:milestone7`.

If repo behavior and these docs diverge, update the docs or implementation quickly.
