"""HTTP schemas for the ASR service."""

from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field


class CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


AudioSource = Literal["push-to-talk", "continuous"]
AsrBackend = Literal["stub", "faster-whisper"]
AsrOperatingMode = Literal["contract-validation", "real-asr"]
AsrPreflightState = Literal["contract-validation-only", "blocked", "needs-warmup", "ready", "degraded"]


class ServiceErrorSummary(CamelModel):
    code: str
    message: str
    recoverable: bool
    occurred_at: str = Field(serialization_alias="occurredAt")
    detail: str | None = None


class ServiceRuntimeInfo(CamelModel):
    engine: Literal["faster-whisper", "whisper-compatible"] = "whisper-compatible"
    device: Literal["gpu", "cpu"] = "gpu"
    model_name: str | None = Field(default="stub-balanced", serialization_alias="modelName")
    model_path: str | None = Field(default=None, serialization_alias="modelPath")
    warm: bool = False
    version: str = "0.1.0"


class ServiceQueueStats(CamelModel):
    pending_utterances: int = Field(default=0, serialization_alias="pendingUtterances")
    active_utterances: int = Field(default=0, serialization_alias="activeUtterances")
    max_concurrent: int = Field(default=1, serialization_alias="maxConcurrent")


class VadStatus(CamelModel):
    engine: Literal["silero"] = "silero"
    loaded: bool = False
    sample_rate_hz: int = Field(default=16000, serialization_alias="sampleRateHz")


class HealthResponse(CamelModel):
    service: Literal["asr"] = "asr"
    status: Literal["starting", "warming", "ready", "degraded", "error"]
    checked_at: str = Field(serialization_alias="checkedAt")
    uptime_ms: int = Field(serialization_alias="uptimeMs")
    runtime: ServiceRuntimeInfo
    queue: ServiceQueueStats
    partial_transcripts: bool = Field(default=True, serialization_alias="partialTranscripts")
    vad: VadStatus
    last_error: ServiceErrorSummary | None = Field(default=None, serialization_alias="lastError")


class ModelArtifactStatus(CamelModel):
    configured_identifier: str | None = Field(default=None, serialization_alias="configuredIdentifier")
    resolved_name: str | None = Field(default=None, serialization_alias="resolvedName")
    resolved_path: str | None = Field(default=None, serialization_alias="resolvedPath")
    presence: Literal["not-required", "present", "missing", "unknown"]
    loaded: bool
    warm: bool
    note: str | None = None


class RuntimeLifecycle(CamelModel):
    started_at: str = Field(serialization_alias="startedAt")
    last_warmup_at: str | None = Field(default=None, serialization_alias="lastWarmupAt")
    last_warmup_hint: str | None = Field(default=None, serialization_alias="lastWarmupHint")
    last_restart_at: str | None = Field(default=None, serialization_alias="lastRestartAt")
    restart_count: int = Field(serialization_alias="restartCount")


class AsrPreflightStatus(CamelModel):
    requested_mode: AsrOperatingMode = Field(serialization_alias="requestedMode")
    effective_mode: AsrOperatingMode = Field(serialization_alias="effectiveMode")
    state: AsrPreflightState
    contract_validation_only: bool = Field(serialization_alias="contractValidationOnly")
    fallback_active: bool = Field(serialization_alias="fallbackActive")
    can_transcribe: bool = Field(serialization_alias="canTranscribe")
    real_model_ready: bool = Field(serialization_alias="realModelReady")
    summary: str
    blockers: list[str]
    warnings: list[str]


class AsrModelStatusResponse(CamelModel):
    service: Literal["asr"] = "asr"
    requested_backend: str = Field(serialization_alias="requestedBackend")
    active_backend: AsrBackend = Field(serialization_alias="activeBackend")
    default_preset: str = Field(serialization_alias="defaultPreset")
    active_preset: str | None = Field(default=None, serialization_alias="activePreset")
    warmup_on_startup: bool = Field(serialization_alias="warmupOnStartup")
    available_presets: list[str] = Field(serialization_alias="availablePresets")
    supports_partial_transcripts: bool = Field(serialization_alias="supportsPartialTranscripts")
    runtime: ServiceRuntimeInfo
    queue: ServiceQueueStats
    model: ModelArtifactStatus
    preflight: AsrPreflightStatus
    lifecycle: RuntimeLifecycle
    last_error: ServiceErrorSummary | None = Field(default=None, serialization_alias="lastError")


class WarmupRequest(CamelModel):
    model_preset: str | None = Field(
        default=None,
        validation_alias=AliasChoices("modelPreset", "model_preset"),
        serialization_alias="modelPreset",
        description="Optional preset hint for later model loading.",
    )


class WarmupResponse(CamelModel):
    status: Literal["accepted"] = "accepted"
    service: Literal["asr"] = "asr"
    warmed: bool
    selected_preset: str = Field(serialization_alias="selectedPreset")
    model_name: str | None = Field(default=None, serialization_alias="modelName")
    model_path: str | None = Field(default=None, serialization_alias="modelPath")
    preflight: AsrPreflightStatus
    note: str


class RestartRequest(CamelModel):
    warm: bool = True
    model_preset: str | None = Field(
        default=None,
        validation_alias=AliasChoices("modelPreset", "model_preset"),
        serialization_alias="modelPreset",
    )


class RestartResponse(CamelModel):
    status: Literal["ok"] = "ok"
    service: Literal["asr"] = "asr"
    restarted: bool = True
    warmed: bool
    active_backend: AsrBackend = Field(serialization_alias="activeBackend")
    selected_preset: str = Field(serialization_alias="selectedPreset")
    restart_count: int = Field(serialization_alias="restartCount")
    preflight: AsrPreflightStatus
    note: str


class TranscriptSnapshot(CamelModel):
    raw: str
    rewritten: str | None = None
    stable_prefix: str = Field(serialization_alias="stablePrefix")
    unstable_suffix: str = Field(serialization_alias="unstableSuffix")
    partial_revision: int = Field(serialization_alias="partialRevision")
    is_final: bool = Field(serialization_alias="isFinal")
    language: str | None = None
    average_confidence: float | None = Field(default=None, serialization_alias="averageConfidence")


class TranscriptionPreview(CamelModel):
    text: str
    stable_prefix: str = Field(serialization_alias="stablePrefix")
    unstable_suffix: str = Field(serialization_alias="unstableSuffix")
    revision: int


class TranscriptionTransportMetadata(CamelModel):
    mime_type: str | None = Field(serialization_alias="mimeType")
    audio_bytes: int = Field(serialization_alias="audioBytes")
    sample_rate_hz: int | None = Field(default=None, serialization_alias="sampleRateHz")
    duration_ms: int | None = Field(default=None, serialization_alias="durationMs")


class HotkeyChord(CamelModel):
    modifiers: list[Literal["ctrl", "alt", "shift", "meta"]]
    key: str


class VadSettings(CamelModel):
    speech_threshold: float = Field(serialization_alias="speechThreshold")
    silence_threshold: float = Field(serialization_alias="silenceThreshold")
    min_speech_ms: int = Field(serialization_alias="minSpeechMs")
    min_silence_ms: int = Field(serialization_alias="minSilenceMs")
    pre_speech_pad_ms: int = Field(serialization_alias="preSpeechPadMs")
    max_utterance_ms: int = Field(serialization_alias="maxUtteranceMs")


class HistoryRetentionSettings(CamelModel):
    max_utterances: int = Field(serialization_alias="maxUtterances")
    max_days: int = Field(serialization_alias="maxDays")
    persist_raw_transcripts: bool = Field(serialization_alias="persistRawTranscripts")
    persist_rewritten_transcripts: bool = Field(serialization_alias="persistRewrittenTranscripts")


class PrivacySettings(CamelModel):
    store_transcript_history: bool = Field(serialization_alias="storeTranscriptHistory")
    store_debug_logs: bool = Field(serialization_alias="storeDebugLogs")
    redact_debug_logs: bool = Field(serialization_alias="redactDebugLogs")


class SettingsSnapshot(CamelModel):
    microphone_device_id: str | None = Field(default=None, serialization_alias="microphoneDeviceId")
    push_to_talk_hotkey: HotkeyChord = Field(serialization_alias="pushToTalkHotkey")
    continuous_mode: bool = Field(serialization_alias="continuousMode")
    start_on_boot: bool = Field(serialization_alias="startOnBoot")
    asr_model_preset: str = Field(serialization_alias="asrModelPreset")
    rewrite_enabled: bool = Field(serialization_alias="rewriteEnabled")
    rewrite_strength: str = Field(serialization_alias="rewriteStrength")
    formatting_mode: str = Field(serialization_alias="formattingMode")
    filler_word_removal: bool = Field(serialization_alias="fillerWordRemoval")
    insertion_mode: str = Field(serialization_alias="insertionMode")
    logging_level: str = Field(serialization_alias="loggingLevel")
    backend_preference: str = Field(serialization_alias="backendPreference")
    warm_models_on_startup: bool = Field(serialization_alias="warmModelsOnStartup")
    experimental_live_rewrite: bool = Field(serialization_alias="experimentalLiveRewrite")
    history_retention: HistoryRetentionSettings = Field(serialization_alias="historyRetention")
    privacy: PrivacySettings
    vad: VadSettings


class UtteranceTiming(CamelModel):
    created_at: str = Field(serialization_alias="createdAt")
    updated_at: str = Field(serialization_alias="updatedAt")
    recording_started_at: str | None = Field(default=None, serialization_alias="recordingStartedAt")
    speech_started_at: str | None = Field(default=None, serialization_alias="speechStartedAt")
    speech_ended_at: str | None = Field(default=None, serialization_alias="speechEndedAt")
    finalized_at: str | None = Field(default=None, serialization_alias="finalizedAt")
    rewrite_completed_at: str | None = Field(default=None, serialization_alias="rewriteCompletedAt")
    insertion_completed_at: str | None = Field(default=None, serialization_alias="insertionCompletedAt")


class LatencyBreakdown(CamelModel):
    audio_capture_ms: int | None = Field(default=None, serialization_alias="audioCaptureMs")
    vad_ms: int | None = Field(default=None, serialization_alias="vadMs")
    asr_ms: int | None = Field(default=None, serialization_alias="asrMs")
    rewrite_ms: int | None = Field(default=None, serialization_alias="rewriteMs")
    insertion_ms: int | None = Field(default=None, serialization_alias="insertionMs")
    end_to_end_ms: int | None = Field(default=None, serialization_alias="endToEndMs")


class InsertionOutcome(CamelModel):
    mode: str
    status: str
    fallback_used: bool = Field(serialization_alias="fallbackUsed")
    target_application: str | None = Field(default=None, serialization_alias="targetApplication")
    inserted_text: str | None = Field(default=None, serialization_alias="insertedText")
    error_message: str | None = Field(default=None, serialization_alias="errorMessage")


class UtteranceDebugMetadata(CamelModel):
    source: AudioSource
    service_correlation_id: str = Field(serialization_alias="serviceCorrelationId")
    audio_duration_ms: int | None = Field(default=None, serialization_alias="audioDurationMs")
    vad_triggered: bool = Field(serialization_alias="vadTriggered")
    latency: LatencyBreakdown
    last_error: ServiceErrorSummary | None = Field(default=None, serialization_alias="lastError")


class FlowFreeUtterance(CamelModel):
    id: str
    correlation_id: str = Field(serialization_alias="correlationId")
    state: Literal[
        "recording",
        "speech-detected",
        "transcribing",
        "partial-ready",
        "final-ready",
        "rewriting",
        "insertion-ready",
        "inserted",
        "error",
    ]
    transcript: TranscriptSnapshot
    insertion: InsertionOutcome
    timing: UtteranceTiming
    settings_snapshot: SettingsSnapshot = Field(serialization_alias="settingsSnapshot")
    debug: UtteranceDebugMetadata


class AsrTranscriptionResponse(CamelModel):
    utterance_id: str = Field(serialization_alias="utteranceId")
    correlation_id: str = Field(serialization_alias="correlationId")
    source: AudioSource
    backend: AsrBackend
    partial: TranscriptionPreview
    final: TranscriptSnapshot
    utterance: FlowFreeUtterance
    transport: TranscriptionTransportMetadata
