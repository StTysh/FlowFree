# Packaging Path

This document covers the practical packaging direction for FlowFree on Windows.

## Packaging goal

Produce a Windows installer or bundle that launches the Tauri desktop app and makes the local service requirements explicit. Packaging should not hide missing local runtime dependencies.

## Current packaging surface

The desktop app already exposes:

```powershell
cd apps/desktop
npm run tauri:build
```

Tauri build artifacts are expected under:

- `apps/desktop/src-tauri/target/release/`
- `apps/desktop/src-tauri/target/release/bundle/`

That is a documented build path, not evidence that the packaged result is already a production-ready dictation app.

## Packaging expectations for v1

- desktop shell is the primary user-facing executable
- ASR and rewrite remain local-only runtime dependencies
- model downloads and paths must remain explicit to the user
- failures to start local services must appear clearly in the desktop UI

## Recommended packaging phases

1. Package the desktop shell reliably.
2. Validate local service startup on a clean Windows machine.
3. Decide whether services ship embedded, sidecar, or user-managed.
4. Add model-path detection and startup validation before tightening installer flow.

## Short-term path

For the current repo state, treat packaging as:

- build the Tauri app
- document Python service installation clearly
- validate service health before demoing the packaged shell
- state explicitly whether the demo is still using stub-default ASR, heuristic rewrite, browser fallback assumptions, or manual insertion fallback

This is the least risky path while ASR and rewrite are still evolving.

## Longer-term path

As the repo hardens, packaging should converge on:

- desktop installer
- bundled or well-managed local service runtime
- explicit first-run checks for model presence
- diagnostics page that explains degraded mode and recovery steps

## Release checklist

- `npm run build`
- `npm run test`
- milestone validation commands that match the current implementation
- `npm run validate:milestone7`
- successful `npm run tauri:build`
- local service health checks pass on the target machine
- installer notes include model setup and troubleshooting links

If any of the following are still true, say so plainly in release notes or demo notes:

- native readiness is still unproven on the target machine
- real ASR requires manual `faster-whisper` configuration
- rewrite is still heuristic cleanup rather than model-backed
- insertion still depends on clipboard/manual fallback in common cases
