"""Rewrite routes for local health and deterministic cleanup."""

import logging
from time import monotonic

from fastapi import APIRouter, Request

from flowfree_rewrite.engine import rewrite_text
from flowfree_rewrite.logging_utils import log_event
from flowfree_rewrite.runtime import initialize_runtime, resolve_model_presence, utc_now
from flowfree_rewrite.state import RuntimeErrorSummary
from flowfree_rewrite.schemas import (
    FORMATTING_MODE_VALUES,
    HealthResponse,
    ModelArtifactStatus,
    RestartRequest,
    RestartResponse,
    RewriteModelStatusResponse,
    RewriteRequest,
    RewriteResponse,
    RuntimeLifecycle,
    ServiceErrorSummary,
    ServiceQueueStats,
    ServiceRuntimeInfo,
    WarmupRequest,
    WarmupResponse,
)

router = APIRouter()
logger = logging.getLogger("flowfree.rewrite.routes")


def _serialize_error(runtime: object) -> ServiceErrorSummary | None:
    summary = getattr(runtime, "last_error", None)
    if summary is None:
        return None
    return ServiceErrorSummary(
        code=summary.code,
        message=summary.message,
        recoverable=summary.recoverable,
        occurred_at=summary.occurred_at,
        detail=summary.detail,
    )


def _determine_status(runtime: object) -> str:
    if getattr(runtime, "last_error", None):
        return "degraded"
    if getattr(runtime, "warmed", False):
        return "ready"
    return "warming"


def _runtime_info(settings: object, runtime: object) -> ServiceRuntimeInfo:
    return ServiceRuntimeInfo(
        engine="llama.cpp",
        device="gpu" if getattr(settings, "model_device", "cpu") == "gpu" else "cpu",
        model_name=getattr(runtime, "model_name", None),
        model_path=getattr(runtime, "model_path", None),
        warm=getattr(runtime, "warmed", False),
    )


def _queue_info(runtime: object) -> ServiceQueueStats:
    return ServiceQueueStats(
        pending_utterances=getattr(runtime, "pending_requests", 0),
        active_utterances=getattr(runtime, "active_requests", 0),
        max_concurrent=1,
    )


@router.get("/health", response_model=HealthResponse)
async def health(request: Request) -> HealthResponse:
    settings = request.app.state.settings
    runtime = request.app.state.runtime
    checked_at = utc_now()
    uptime_ms = int((monotonic() - runtime.started_at_monotonic) * 1000)
    return HealthResponse(
        status=_determine_status(runtime),
        checked_at=checked_at,
        uptime_ms=uptime_ms,
        runtime=_runtime_info(settings, runtime),
        queue=_queue_info(runtime),
        supported_formatting_modes=list(FORMATTING_MODE_VALUES),
        safe_cleanup_default=settings.default_rewrite_strength == "safe-cleanup",
        last_error=_serialize_error(runtime),
    )


@router.get("/model/status", response_model=RewriteModelStatusResponse)
async def model_status(request: Request) -> RewriteModelStatusResponse:
    settings = request.app.state.settings
    runtime = request.app.state.runtime
    presence, note = resolve_model_presence(settings.model_path, backend_name=settings.model_backend)
    return RewriteModelStatusResponse(
        backend=settings.model_backend,
        default_rewrite_strength=settings.default_rewrite_strength,
        default_formatting_mode=settings.default_formatting_mode,
        warmup_on_startup=settings.warmup_on_startup,
        supported_formatting_modes=list(FORMATTING_MODE_VALUES),
        runtime=_runtime_info(settings, runtime),
        queue=_queue_info(runtime),
        model=ModelArtifactStatus(
            configured_identifier=settings.model_path,
            resolved_name=runtime.model_name,
            resolved_path=runtime.model_path,
            presence=presence,
            loaded=runtime.warmed,
            warm=runtime.warmed,
            note=note,
        ),
        lifecycle=RuntimeLifecycle(
            started_at=runtime.started_at,
            last_warmup_at=runtime.last_warmup_at,
            last_warmup_hint=runtime.active_rewrite_strength,
            last_restart_at=runtime.last_restart_at,
            restart_count=runtime.restart_count,
        ),
        passthrough_only=runtime.passthrough_only,
        last_error=_serialize_error(runtime),
    )


@router.post("/warmup", response_model=WarmupResponse)
async def warmup(payload: WarmupRequest, request: Request) -> WarmupResponse:
    settings = request.app.state.settings
    runtime = request.app.state.runtime
    request_id = getattr(request.state, "request_id", None)
    selected_strength = payload.rewrite_strength or runtime.active_rewrite_strength or settings.default_rewrite_strength
    selected_mode = payload.formatting_mode or runtime.active_formatting_mode or settings.default_formatting_mode
    runtime.warmed = True
    runtime.active_rewrite_strength = selected_strength
    runtime.active_formatting_mode = selected_mode
    runtime.model_name = f"{settings.model_backend}-{selected_strength}"
    runtime.model_path = settings.model_path
    runtime.last_warmup_at = utc_now()
    runtime.last_error = None
    log_event(
        logger,
        logging.INFO,
        "rewrite.warmup.completed",
        request_id=request_id,
        selected_rewrite_strength=selected_strength,
        selected_formatting_mode=selected_mode,
        backend=settings.model_backend,
        model_name=runtime.model_name,
    )
    return WarmupResponse(
        warmed=runtime.warmed,
        selected_rewrite_strength=selected_strength,
        selected_formatting_mode=selected_mode,
        model_name=runtime.model_name,
        model_path=runtime.model_path,
        note="Rewrite runtime prepared for deterministic local cleanup.",
    )


@router.post("/restart", response_model=RestartResponse)
async def restart(payload: RestartRequest, request: Request) -> RestartResponse:
    settings = request.app.state.settings
    previous_runtime = request.app.state.runtime
    request_id = getattr(request.state, "request_id", None)
    runtime = initialize_runtime(
        settings,
        warm=payload.warm,
        rewrite_strength=payload.rewrite_strength,
        formatting_mode=payload.formatting_mode,
        previous_runtime=previous_runtime,
    )
    request.app.state.runtime = runtime
    log_event(
        logger,
        logging.INFO,
        "rewrite.restart.completed",
        request_id=request_id,
        warmed=runtime.warmed,
        restart_count=runtime.restart_count,
        selected_rewrite_strength=runtime.active_rewrite_strength or settings.default_rewrite_strength,
        selected_formatting_mode=runtime.active_formatting_mode or settings.default_formatting_mode,
        backend=settings.model_backend,
    )
    return RestartResponse(
        warmed=runtime.warmed,
        restart_count=runtime.restart_count,
        selected_rewrite_strength=runtime.active_rewrite_strength or settings.default_rewrite_strength,
        selected_formatting_mode=runtime.active_formatting_mode or settings.default_formatting_mode,
        note="Rewrite runtime state refreshed from local configuration.",
    )


@router.post("/rewrite", response_model=RewriteResponse)
async def rewrite(payload: RewriteRequest, request: Request) -> RewriteResponse:
    runtime = request.app.state.runtime
    request_id = getattr(request.state, "request_id", None)
    runtime.active_requests += 1
    log_event(
        logger,
        logging.INFO,
        "rewrite.request.started",
        request_id=request_id,
        rewrite_strength=payload.rewrite_strength,
        formatting_mode=payload.formatting_mode,
        remove_fillers=payload.remove_fillers,
        input_length=len(payload.text),
    )
    try:
        result = rewrite_text(
            text=payload.text,
            rewrite_strength=payload.rewrite_strength,
            formatting_mode=payload.formatting_mode,
            remove_fillers=payload.remove_fillers,
        )
        runtime.active_rewrite_strength = payload.rewrite_strength
        runtime.active_formatting_mode = payload.formatting_mode
        runtime.warmed = True
        runtime.model_name = f"{request.app.state.settings.model_backend}-{payload.rewrite_strength}"
        runtime.last_error = None
        log_event(
            logger,
            logging.INFO,
            "rewrite.request.completed",
            request_id=request_id,
            rewrite_strength=payload.rewrite_strength,
            formatting_mode=payload.formatting_mode,
            changed=result.changed,
            passthrough=result.passthrough,
            output_length=len(result.rewritten_text),
        )
        return RewriteResponse(
            rewrite_strength=payload.rewrite_strength,
            formatting_mode=payload.formatting_mode,
            original_text=payload.text,
            rewritten_text=result.rewritten_text,
            changed=result.changed,
            passthrough=result.passthrough,
            note=result.note,
        )
    except Exception as exc:
        runtime.last_error = RuntimeErrorSummary(
            code="rewrite-failed",
            message="Rewrite request failed.",
            recoverable=True,
            occurred_at=utc_now(),
            detail=str(exc),
        )
        log_event(
            logger,
            logging.ERROR,
            "rewrite.request.failed",
            request_id=request_id,
            rewrite_strength=payload.rewrite_strength,
            formatting_mode=payload.formatting_mode,
            error=str(exc),
        )
        raise
    finally:
        runtime.active_requests = max(0, runtime.active_requests - 1)
