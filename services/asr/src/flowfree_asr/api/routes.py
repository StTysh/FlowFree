"""Local HTTP routes for health, warmup, and transcription."""

from datetime import datetime, timezone
from io import BytesIO
import logging
from time import monotonic
from uuid import uuid4
import wave

from fastapi import APIRouter, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool

from flowfree_asr.backends import AudioMetadata, TranscriptionRequest
from flowfree_asr.runtime import (
    assess_preflight,
    initialize_runtime,
    resolve_model_status,
    utc_now,
)
from flowfree_asr.logging_utils import log_event
from flowfree_asr.schemas import (
    AsrPreflightStatus,
    AsrTranscriptionResponse,
    AsrModelStatusResponse,
    AudioSource,
    FlowFreeUtterance,
    HealthResponse,
    InsertionOutcome,
    LatencyBreakdown,
    ModelArtifactStatus,
    PrivacySettings,
    HistoryRetentionSettings,
    RestartRequest,
    RestartResponse,
    RuntimeLifecycle,
    ServiceErrorSummary,
    ServiceQueueStats,
    ServiceRuntimeInfo,
    SettingsSnapshot,
    TranscriptSnapshot,
    TranscriptionPreview,
    TranscriptionTransportMetadata,
    UtteranceDebugMetadata,
    UtteranceTiming,
    VadStatus,
    VadSettings,
    WarmupRequest,
    WarmupResponse,
    HotkeyChord,
)
from flowfree_asr.state import RuntimeErrorSummary

router = APIRouter()
logger = logging.getLogger("flowfree.asr.routes")


def _utc_now() -> str:
    return utc_now()


def _default_settings_snapshot(model_preset: str) -> SettingsSnapshot:
    # Keep this aligned with packages/config until settings are sourced from shared persistence.
    return SettingsSnapshot(
        microphone_device_id=None,
        push_to_talk_hotkey=HotkeyChord(modifiers=["ctrl", "shift"], key="Space"),
        continuous_mode=False,
        start_on_boot=False,
        asr_model_preset=model_preset,
        rewrite_enabled=True,
        rewrite_strength="safe-cleanup",
        formatting_mode="smart-prose",
        filler_word_removal=False,
        insertion_mode="simulated-typing",
        logging_level="info",
        backend_preference="gpu-preferred",
        warm_models_on_startup=True,
        experimental_live_rewrite=False,
        history_retention=HistoryRetentionSettings(
            max_utterances=250,
            max_days=30,
            persist_raw_transcripts=True,
            persist_rewritten_transcripts=True,
        ),
        privacy=PrivacySettings(
            store_transcript_history=True,
            store_debug_logs=True,
            redact_debug_logs=False,
        ),
        vad=VadSettings(
            speech_threshold=0.6,
            silence_threshold=0.35,
            min_speech_ms=120,
            min_silence_ms=450,
            pre_speech_pad_ms=150,
            max_utterance_ms=30000,
        ),
    )


def _serialize_error(summary: RuntimeErrorSummary | None) -> ServiceErrorSummary | None:
    if summary is None:
        return None
    return ServiceErrorSummary(
        code=summary.code,
        message=summary.message,
        recoverable=summary.recoverable,
        occurred_at=summary.occurred_at,
        detail=summary.detail,
    )


def _serialize_warning(runtime: object) -> ServiceErrorSummary | None:
    warning = getattr(runtime, "backend_warning", None)
    if not warning:
        return None
    return ServiceErrorSummary(
        code=getattr(runtime, "backend_warning_code", None) or "backend-fallback",
        message=warning,
        recoverable=True,
        occurred_at=getattr(runtime, "backend_warning_at", None) or _utc_now(),
        detail=getattr(runtime, "backend_warning_detail", None),
    )


def _serialize_last_issue(runtime: object) -> ServiceErrorSummary | None:
    return _serialize_error(getattr(runtime, "last_error", None)) or _serialize_warning(runtime)


def _determine_status(settings: object, runtime: object) -> str:
    preflight = assess_preflight(settings, runtime)
    if preflight.state == "ready":
        return "ready"
    if preflight.state == "needs-warmup":
        return "warming"
    if preflight.state in {"contract-validation-only", "blocked", "degraded"}:
        return "degraded"
    return "warming"


def _runtime_info(runtime: object) -> ServiceRuntimeInfo:
    return ServiceRuntimeInfo(
        engine="faster-whisper" if runtime.backend_name == "faster-whisper" else "whisper-compatible",
        device="gpu" if runtime.backend_name == "faster-whisper" else "cpu",
        model_name=runtime.model_name or f"stub-{getattr(runtime, 'active_preset', 'balanced')}",
        model_path=runtime.model_path,
        warm=runtime.warmed,
    )


def _queue_info(runtime: object) -> ServiceQueueStats:
    return ServiceQueueStats(
        pending_utterances=runtime.pending_utterances,
        active_utterances=runtime.active_utterances,
        max_concurrent=1,
    )


def _preflight(settings: object, runtime: object):
    return assess_preflight(settings, runtime)


def _serialize_preflight(settings: object, runtime: object) -> AsrPreflightStatus:
    preflight = _preflight(settings, runtime)
    return AsrPreflightStatus(
        requested_mode=preflight.requested_mode,
        effective_mode=preflight.effective_mode,
        state=preflight.state,
        contract_validation_only=preflight.contract_validation_only,
        fallback_active=preflight.fallback_active,
        can_transcribe=preflight.can_transcribe,
        real_model_ready=preflight.real_model_ready,
        summary=preflight.summary,
        blockers=preflight.blockers,
        warnings=preflight.warnings,
    )


def _extract_transport_metadata(file: UploadFile, audio_bytes: bytes) -> AudioMetadata:
    sample_rate_hz = None
    duration_ms = None
    try:
        with wave.open(BytesIO(audio_bytes), "rb") as wav_file:
            frame_rate = wav_file.getframerate()
            frame_count = wav_file.getnframes()
            sample_rate_hz = frame_rate or None
            if frame_rate:
                duration_ms = int((frame_count / frame_rate) * 1000)
    except (wave.Error, EOFError):
        sample_rate_hz = None
        duration_ms = None

    return AudioMetadata(
        filename=file.filename,
        mime_type=file.content_type,
        audio_bytes=len(audio_bytes),
        sample_rate_hz=sample_rate_hz,
        duration_ms=duration_ms,
    )


@router.get("/health", response_model=HealthResponse)
async def health(request: Request) -> HealthResponse:
    settings = request.app.state.settings
    runtime = request.app.state.runtime
    checked_at = _utc_now()
    uptime_ms = int((monotonic() - runtime.started_at_monotonic) * 1000)
    return HealthResponse(
        status=_determine_status(settings, runtime),
        checked_at=checked_at,
        uptime_ms=uptime_ms,
        runtime=_runtime_info(runtime),
        queue=_queue_info(runtime),
        partial_transcripts=True,
        vad=VadStatus(loaded=False),
        last_error=_serialize_last_issue(runtime),
    )


@router.get("/model/status", response_model=AsrModelStatusResponse)
async def model_status(request: Request) -> AsrModelStatusResponse:
    settings = request.app.state.settings
    runtime = request.app.state.runtime
    model_status = resolve_model_status(settings, runtime)
    preflight = _serialize_preflight(settings, runtime)
    return AsrModelStatusResponse(
        requested_backend=settings.model_backend,
        active_backend=runtime.backend_name,
        default_preset=settings.default_model_preset,
        active_preset=runtime.active_preset,
        warmup_on_startup=settings.warmup_on_startup,
        available_presets=["fast", "balanced", "best-quality"],
        supports_partial_transcripts=True,
        runtime=_runtime_info(runtime),
        queue=_queue_info(runtime),
        model=ModelArtifactStatus(
            configured_identifier=model_status.configured_identifier,
            resolved_name=model_status.resolved_name,
            resolved_path=model_status.resolved_path,
            presence=model_status.presence,
            loaded=runtime.warmed,
            warm=runtime.warmed,
            note=model_status.note,
        ),
        preflight=preflight,
        lifecycle=RuntimeLifecycle(
            started_at=runtime.started_at,
            last_warmup_at=runtime.last_warmup_at,
            last_warmup_hint=runtime.last_warmup_preset,
            last_restart_at=runtime.last_restart_at,
            restart_count=runtime.restart_count,
        ),
        last_error=_serialize_last_issue(runtime),
    )


@router.post("/warmup", response_model=WarmupResponse)
async def warmup(payload: WarmupRequest, request: Request) -> WarmupResponse:
    settings = request.app.state.settings
    backend = request.app.state.backend
    runtime = request.app.state.runtime
    request_id = getattr(request.state, "request_id", None)
    runtime.active_preset = payload.model_preset or settings.default_model_preset
    preflight = _preflight(settings, runtime)

    if preflight.requested_mode == "real-asr" and preflight.fallback_active:
        runtime.last_error = RuntimeErrorSummary(
            code="warmup-blocked",
            message="ASR warmup was blocked because a faster-whisper runtime is not ready.",
            recoverable=True,
            occurred_at=_utc_now(),
            detail="; ".join(preflight.blockers) if preflight.blockers else preflight.summary,
        )
        log_event(
            logger,
            logging.WARNING,
            "asr.warmup.blocked",
            request_id=request_id,
            selected_preset=runtime.active_preset,
            blockers=preflight.blockers,
            summary=preflight.summary,
        )
        raise HTTPException(status_code=409, detail=runtime.last_error.detail or preflight.summary)

    try:
        runtime.model_name = await run_in_threadpool(backend.warmup, runtime.active_preset)
        runtime.model_path = getattr(backend, "model_path", None)
        runtime.backend_name = backend.name
        runtime.warmed = True
        runtime.last_warmup_at = _utc_now()
        runtime.last_warmup_preset = runtime.active_preset
        runtime.last_error = None
    except Exception as exc:
        runtime.last_error = RuntimeErrorSummary(
            code="warmup-failed",
            message="ASR warmup failed.",
            recoverable=True,
            occurred_at=_utc_now(),
            detail=str(exc),
        )
        log_event(
            logger,
            logging.ERROR,
            "asr.warmup.failed",
            request_id=request_id,
            selected_preset=runtime.active_preset,
            backend=backend.name,
            error=str(exc),
        )
        raise HTTPException(status_code=500, detail=f"ASR warmup failed: {exc}") from exc

    preflight = _serialize_preflight(settings, runtime)
    log_event(
        logger,
        logging.INFO,
        "asr.warmup.completed",
        request_id=request_id,
        selected_preset=runtime.active_preset,
        backend=runtime.backend_name,
        model_name=runtime.model_name,
        preflight_state=preflight.state,
    )

    return WarmupResponse(
        warmed=runtime.warmed,
        selected_preset=runtime.active_preset,
        model_name=runtime.model_name,
        model_path=runtime.model_path,
        preflight=preflight,
        note=(
            "Stub warmup completed for explicit contract validation."
            if preflight.contract_validation_only
            else f"{runtime.backend_name} warmup completed."
        ),
    )


@router.post("/restart", response_model=RestartResponse)
async def restart(payload: RestartRequest, request: Request) -> RestartResponse:
    settings = request.app.state.settings
    previous_runtime = request.app.state.runtime
    request_id = getattr(request.state, "request_id", None)
    backend, runtime = initialize_runtime(
        settings,
        warm=payload.warm,
        model_preset=payload.model_preset,
        previous_runtime=previous_runtime,
    )
    request.app.state.backend = backend
    request.app.state.runtime = runtime
    preflight = _serialize_preflight(settings, runtime)
    log_event(
        logger,
        logging.INFO,
        "asr.restart.completed",
        request_id=request_id,
        warmed=runtime.warmed,
        backend=runtime.backend_name,
        selected_preset=runtime.active_preset or settings.default_model_preset,
        restart_count=runtime.restart_count,
        preflight_state=preflight.state,
        last_error=runtime.last_error.detail if runtime.last_error else None,
    )
    return RestartResponse(
        warmed=runtime.warmed,
        active_backend=runtime.backend_name,
        selected_preset=runtime.active_preset or settings.default_model_preset,
        restart_count=runtime.restart_count,
        preflight=preflight,
        note=(
            "ASR runtime state refreshed in explicit contract-validation mode."
            if preflight.contract_validation_only
            else (
                "ASR runtime state refreshed, but real-model readiness is still blocked."
                if preflight.fallback_active
                else "ASR runtime state refreshed from local configuration."
            )
        ),
    )


@router.post("/transcribe", response_model=AsrTranscriptionResponse)
async def transcribe(
    request: Request,
    audio: UploadFile = File(...),
    utterance_id: str | None = Form(default=None, alias="utteranceId"),
    utterance_id_legacy: str | None = Form(default=None, alias="utterance_id"),
    correlation_id: str | None = Form(default=None, alias="correlationId"),
    correlation_id_legacy: str | None = Form(default=None, alias="correlation_id"),
    source: AudioSource = Form(default="push-to-talk"),
    language: str | None = Form(default=None),
    model_preset: str | None = Form(default=None, alias="modelPreset"),
    model_preset_legacy: str | None = Form(default=None, alias="model_preset"),
) -> AsrTranscriptionResponse:
    settings = request.app.state.settings
    backend = request.app.state.backend
    runtime = request.app.state.runtime
    request_id = getattr(request.state, "request_id", None)
    selected_preset = model_preset or model_preset_legacy or runtime.active_preset or settings.default_model_preset
    resolved_utterance_id = utterance_id or utterance_id_legacy or str(uuid4())
    resolved_correlation_id = correlation_id or correlation_id_legacy or str(uuid4())
    started_at = monotonic()
    finalized_at = _utc_now()
    audio_bytes = await audio.read()
    transport_meta = _extract_transport_metadata(audio, audio_bytes)
    preflight = _preflight(settings, runtime)

    if not audio_bytes:
        log_event(
            logger,
            logging.WARNING,
            "asr.transcribe.empty_audio",
            request_id=request_id,
            utterance_id=resolved_utterance_id,
            correlation_id=resolved_correlation_id,
        )
        raise HTTPException(status_code=400, detail="Uploaded audio payload is empty.")
    if not preflight.can_transcribe:
        runtime.last_error = RuntimeErrorSummary(
            code="transcription-blocked",
            message="ASR transcription was blocked because the faster-whisper runtime is not ready.",
            recoverable=True,
            occurred_at=_utc_now(),
            detail="; ".join(preflight.blockers) if preflight.blockers else preflight.summary,
        )
        log_event(
            logger,
            logging.WARNING,
            "asr.transcribe.blocked",
            request_id=request_id,
            utterance_id=resolved_utterance_id,
            correlation_id=resolved_correlation_id,
            selected_preset=selected_preset,
            blockers=preflight.blockers,
            summary=preflight.summary,
        )
        raise HTTPException(status_code=503, detail=runtime.last_error.detail or preflight.summary)

    transcription_request = TranscriptionRequest(
        utterance_id=resolved_utterance_id,
        correlation_id=resolved_correlation_id,
        source=source,
        language=language,
        model_preset=selected_preset,
    )

    runtime.active_utterances += 1
    runtime.active_preset = selected_preset
    log_event(
        logger,
        logging.INFO,
        "asr.transcribe.started",
        request_id=request_id,
        utterance_id=resolved_utterance_id,
        correlation_id=resolved_correlation_id,
        source=source,
        selected_preset=selected_preset,
        audio_bytes=len(audio_bytes),
        mime_type=audio.content_type,
    )
    try:
        transcription = await run_in_threadpool(
            backend.transcribe,
            audio_bytes,
            transport_meta,
            transcription_request,
        )
        runtime.backend_name = transcription.backend
        runtime.model_name = transcription.model_name or runtime.model_name
        runtime.model_path = getattr(backend, "model_path", None)
        runtime.warmed = True
        runtime.last_error = None
    except Exception as exc:
        runtime.last_error = RuntimeErrorSummary(
            code="transcription-failed",
            message="ASR transcription failed.",
            recoverable=True,
            occurred_at=_utc_now(),
            detail=str(exc),
        )
        log_event(
            logger,
            logging.ERROR,
            "asr.transcribe.failed",
            request_id=request_id,
            utterance_id=resolved_utterance_id,
            correlation_id=resolved_correlation_id,
            selected_preset=selected_preset,
            error=str(exc),
        )
        raise HTTPException(status_code=500, detail=f"ASR transcription failed: {exc}") from exc
    finally:
        runtime.active_utterances = max(0, runtime.active_utterances - 1)

    processing_ms = int((monotonic() - started_at) * 1000)
    speech_started_at = finalized_at
    if transport_meta.duration_ms is not None:
        speech_started_timestamp = datetime.now(timezone.utc).timestamp() - (transport_meta.duration_ms / 1000)
        speech_started_at = (
            datetime.fromtimestamp(speech_started_timestamp, tz=timezone.utc)
            .isoformat()
            .replace("+00:00", "Z")
        )

    final_snapshot = TranscriptSnapshot(
        raw=transcription.final_text,
        rewritten=None,
        stable_prefix=transcription.final_text,
        unstable_suffix="",
        partial_revision=1,
        is_final=True,
        language=transcription.language,
        average_confidence=transcription.average_confidence,
    )
    partial_snapshot = TranscriptionPreview(
        text=transcription.partial_text,
        stable_prefix=transcription.stable_prefix,
        unstable_suffix=transcription.unstable_suffix,
        revision=1,
    )

    utterance = FlowFreeUtterance(
        id=resolved_utterance_id,
        correlation_id=resolved_correlation_id,
        state="final-ready",
        transcript=final_snapshot,
        insertion=InsertionOutcome(
            mode="simulated-typing",
            status="pending",
            fallback_used=False,
            target_application=None,
            inserted_text=None,
            error_message=None,
        ),
        timing=UtteranceTiming(
            created_at=speech_started_at,
            updated_at=finalized_at,
            recording_started_at=speech_started_at,
            speech_started_at=speech_started_at,
            speech_ended_at=finalized_at,
            finalized_at=finalized_at,
            rewrite_completed_at=None,
            insertion_completed_at=None,
        ),
        settings_snapshot=_default_settings_snapshot(selected_preset),
        debug=UtteranceDebugMetadata(
            source=source,
            service_correlation_id=resolved_correlation_id,
            audio_duration_ms=transport_meta.duration_ms,
            vad_triggered=bool(transport_meta.duration_ms and transport_meta.duration_ms > 0),
            latency=LatencyBreakdown(
                audio_capture_ms=transport_meta.duration_ms,
                vad_ms=0 if transport_meta.duration_ms is not None else None,
                asr_ms=processing_ms,
                rewrite_ms=None,
                insertion_ms=None,
                end_to_end_ms=processing_ms,
            ),
            last_error=None,
        ),
    )

    log_event(
        logger,
        logging.INFO,
        "asr.transcribe.completed",
        request_id=request_id,
        utterance_id=resolved_utterance_id,
        correlation_id=resolved_correlation_id,
        backend=transcription.backend,
        selected_preset=selected_preset,
        language=transcription.language,
        duration_ms=transport_meta.duration_ms,
        processing_ms=processing_ms,
    )

    return AsrTranscriptionResponse(
        utterance_id=resolved_utterance_id,
        correlation_id=resolved_correlation_id,
        source=source,
        backend=transcription.backend,
        partial=partial_snapshot,
        final=final_snapshot,
        utterance=utterance,
        transport=TranscriptionTransportMetadata(
            mime_type=transport_meta.mime_type,
            audio_bytes=transport_meta.audio_bytes,
            sample_rate_hz=transport_meta.sample_rate_hz,
            duration_ms=transport_meta.duration_ms,
        ),
    )
