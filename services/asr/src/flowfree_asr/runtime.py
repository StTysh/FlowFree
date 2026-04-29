"""Runtime helpers for ASR backend selection, readiness, warmup, and restart."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal

from flowfree_asr.backends import ASRBackend, build_backend
from flowfree_asr.config.settings import ASRServiceSettings
from flowfree_asr.state import ASRRuntimeState, RuntimeErrorSummary

AsrOperatingMode = Literal["contract-validation", "real-asr"]
AsrPreflightState = Literal["contract-validation-only", "blocked", "needs-warmup", "ready", "degraded"]
ModelPresence = Literal["not-required", "present", "missing", "unknown"]


@dataclass(slots=True)
class ResolvedModelStatus:
    configured_identifier: str | None
    resolved_name: str | None
    resolved_path: str | None
    presence: ModelPresence
    note: str | None


@dataclass(slots=True)
class ASRPreflightStatus:
    requested_mode: AsrOperatingMode
    effective_mode: AsrOperatingMode
    state: AsrPreflightState
    contract_validation_only: bool
    fallback_active: bool
    can_transcribe: bool
    real_model_ready: bool
    summary: str
    blockers: list[str]
    warnings: list[str]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def normalize_backend_name(value: str) -> str:
    return value.strip().lower()


def requested_operating_mode(settings: ASRServiceSettings) -> AsrOperatingMode:
    requested_backend = normalize_backend_name(settings.model_backend)
    if requested_backend in {"stub", "faster-whisper-stub"}:
        return "contract-validation"
    return "real-asr"


def effective_operating_mode(backend_name: str) -> AsrOperatingMode:
    if normalize_backend_name(backend_name) == "stub":
        return "contract-validation"
    return "real-asr"


def _path_like_model_reference(value: str) -> bool:
    return (
        value.startswith((".", "~", "/", "\\"))
        or "\\" in value
        or (len(value) > 2 and value[1:3] == ":\\")
        or value.lower().endswith((".bin", ".gguf", ".pt", ".onnx"))
    )


def _normalize_path(path_value: str) -> Path:
    return Path(path_value).expanduser().resolve(strict=False)


def resolve_model_status(settings: ASRServiceSettings, runtime: ASRRuntimeState) -> ResolvedModelStatus:
    if requested_operating_mode(settings) == "contract-validation":
        return ResolvedModelStatus(
            configured_identifier=None,
            resolved_name=runtime.model_name,
            resolved_path=None,
            presence="not-required",
            note="Explicit contract-validation mode uses the deterministic stub backend.",
        )

    configured_path = settings.faster_whisper_model_path
    configured_identifier = settings.faster_whisper_model

    if configured_path:
        resolved_path = _normalize_path(configured_path)
        return ResolvedModelStatus(
            configured_identifier=configured_path,
            resolved_name=runtime.model_name or resolved_path.name,
            resolved_path=str(resolved_path),
            presence="present" if resolved_path.exists() else "missing",
            note=(
                "Configured local faster-whisper model path is available."
                if resolved_path.exists()
                else "Configured local faster-whisper model path does not exist."
            ),
        )

    if configured_identifier:
        if _path_like_model_reference(configured_identifier):
            resolved_path = _normalize_path(configured_identifier)
            return ResolvedModelStatus(
                configured_identifier=configured_identifier,
                resolved_name=runtime.model_name or resolved_path.name,
                resolved_path=str(resolved_path),
                presence="present" if resolved_path.exists() else "missing",
                note=(
                    "Configured faster-whisper model reference resolves to a local path."
                    if resolved_path.exists()
                    else "Configured faster-whisper model reference looks like a local path but does not exist."
                ),
            )

        return ResolvedModelStatus(
            configured_identifier=configured_identifier,
            resolved_name=runtime.model_name or configured_identifier,
            resolved_path=runtime.model_path,
            presence="unknown",
            note=(
                "Configured faster-whisper model identifier is not a verifiable local path; "
                "FlowFree cannot confirm local readiness until warmup succeeds."
            ),
        )

    return ResolvedModelStatus(
        configured_identifier=None,
        resolved_name=runtime.model_name,
        resolved_path=runtime.model_path,
        presence="missing",
        note=(
            "Configure FLOWFREE_ASR_FASTER_WHISPER_MODEL_PATH or "
            "FLOWFREE_ASR_FASTER_WHISPER_MODEL before using real ASR."
        ),
    )


def assess_preflight(settings: ASRServiceSettings, runtime: ASRRuntimeState) -> ASRPreflightStatus:
    requested_mode = requested_operating_mode(settings)
    effective_mode = effective_operating_mode(runtime.backend_name)
    fallback_active = requested_mode == "real-asr" and effective_mode == "contract-validation"
    model_status = resolve_model_status(settings, runtime)
    blockers: list[str] = []
    warnings: list[str] = []

    if requested_mode == "contract-validation":
        warnings.append("Stub backend responses are only suitable for contract validation and UI wiring.")
        return ASRPreflightStatus(
            requested_mode=requested_mode,
            effective_mode=effective_mode,
            state="contract-validation-only",
            contract_validation_only=True,
            fallback_active=False,
            can_transcribe=True,
            real_model_ready=False,
            summary="ASR is running in explicit contract-validation mode; real-model readiness has not been established.",
            blockers=blockers,
            warnings=warnings,
        )

    if fallback_active:
        blockers.append(
            runtime.backend_warning
            or "Requested faster-whisper backend is unavailable, so the service fell back to the stub backend."
        )
        if runtime.backend_warning_detail:
            blockers.append(runtime.backend_warning_detail)
        elif model_status.note:
            blockers.append(model_status.note)

        return ASRPreflightStatus(
            requested_mode=requested_mode,
            effective_mode=effective_mode,
            state="blocked",
            contract_validation_only=False,
            fallback_active=True,
            can_transcribe=False,
            real_model_ready=False,
            summary="Real ASR is not ready. The service is running in stub fallback instead of a faster-whisper model.",
            blockers=blockers,
            warnings=warnings,
        )

    if model_status.presence == "unknown" and model_status.note:
        warnings.append(model_status.note)

    if runtime.last_error is not None:
        if runtime.last_error.detail:
            blockers.append(runtime.last_error.detail)
        else:
            blockers.append(runtime.last_error.message)
        return ASRPreflightStatus(
            requested_mode=requested_mode,
            effective_mode=effective_mode,
            state="degraded",
            contract_validation_only=False,
            fallback_active=False,
            can_transcribe=True,
            real_model_ready=False,
            summary="faster-whisper is configured, but the last ASR runtime operation failed.",
            blockers=blockers,
            warnings=warnings,
        )

    if runtime.warmed:
        return ASRPreflightStatus(
            requested_mode=requested_mode,
            effective_mode=effective_mode,
            state="ready",
            contract_validation_only=False,
            fallback_active=False,
            can_transcribe=True,
            real_model_ready=True,
            summary="faster-whisper is loaded and ready for local ASR.",
            blockers=blockers,
            warnings=warnings,
        )

    return ASRPreflightStatus(
        requested_mode=requested_mode,
        effective_mode=effective_mode,
        state="needs-warmup",
        contract_validation_only=False,
        fallback_active=False,
        can_transcribe=True,
        real_model_ready=False,
        summary="faster-whisper is configured but not warmed yet.",
        blockers=blockers,
        warnings=warnings,
    )


def _warmup_blocked_message(preflight: ASRPreflightStatus) -> str:
    details = "; ".join(preflight.blockers) if preflight.blockers else preflight.summary
    return f"{preflight.summary} {details}".strip()


def initialize_runtime(
    settings: ASRServiceSettings,
    *,
    warm: bool | None = None,
    model_preset: str | None = None,
    previous_runtime: ASRRuntimeState | None = None,
) -> tuple[ASRBackend, ASRRuntimeState]:
    backend, resolution_issue = build_backend(settings)
    now = utc_now()
    selected_preset = model_preset or settings.default_model_preset
    runtime = ASRRuntimeState(
        warmed=False,
        active_preset=selected_preset,
        backend_name=backend.name,
        model_name=(
            f"stub-{selected_preset}"
            if backend.name == "stub"
            else (settings.faster_whisper_model or settings.faster_whisper_model_path)
        ),
        model_path=getattr(backend, "model_path", None),
        backend_warning_code=resolution_issue.code if resolution_issue else None,
        backend_warning=resolution_issue.message if resolution_issue else None,
        backend_warning_detail=resolution_issue.detail if resolution_issue else None,
        backend_warning_at=now if resolution_issue else None,
        last_restart_at=now if previous_runtime is not None else None,
        restart_count=(previous_runtime.restart_count + 1) if previous_runtime is not None else 0,
    )

    should_warm = settings.warmup_on_startup if warm is None else warm
    if not should_warm:
        return backend, runtime

    preflight = assess_preflight(settings, runtime)
    if preflight.requested_mode == "real-asr" and preflight.fallback_active:
        runtime.last_error = RuntimeErrorSummary(
            code="warmup-blocked",
            message="ASR warmup was blocked because a faster-whisper runtime is not ready.",
            recoverable=True,
            occurred_at=now,
            detail=_warmup_blocked_message(preflight),
        )
        return backend, runtime

    try:
        resolved_model_name = backend.warmup(selected_preset)
        runtime.model_name = resolved_model_name or runtime.model_name
        runtime.model_path = getattr(backend, "model_path", None)
        runtime.warmed = True
        runtime.last_warmup_at = now
        runtime.last_warmup_preset = selected_preset
    except Exception as exc:
        runtime.last_error = RuntimeErrorSummary(
            code="warmup-failed",
            message="ASR warmup failed.",
            recoverable=True,
            occurred_at=now,
            detail=str(exc),
        )

    return backend, runtime
