"""HTTP schemas for the rewrite service."""

from typing import Literal

from pydantic import AliasChoices, BaseModel, ConfigDict, Field

REWRITE_STRENGTH_VALUES = ("off", "safe-cleanup", "stronger-rewrite")
FORMATTING_MODE_VALUES = (
    "plain",
    "smart-prose",
    "email",
    "chat",
    "notes-bullets",
    "code-comments",
)

RewriteStrength = Literal["off", "safe-cleanup", "stronger-rewrite"]
FormattingMode = Literal[
    "plain",
    "smart-prose",
    "email",
    "chat",
    "notes-bullets",
    "code-comments",
]


class CamelModel(BaseModel):
    model_config = ConfigDict(populate_by_name=True)


class ServiceRuntimeInfo(CamelModel):
    engine: Literal["llama.cpp"] = "llama.cpp"
    device: Literal["gpu", "cpu"] = "gpu"
    model_name: str | None = Field(default="stub-safe-cleanup", serialization_alias="modelName")
    model_path: str | None = Field(default=None, serialization_alias="modelPath")
    warm: bool = True
    version: str = "0.1.0"


class ServiceQueueStats(CamelModel):
    pending_utterances: int = Field(default=0, serialization_alias="pendingUtterances")
    active_utterances: int = Field(default=0, serialization_alias="activeUtterances")
    max_concurrent: int = Field(default=1, serialization_alias="maxConcurrent")


class ServiceErrorSummary(CamelModel):
    code: str
    message: str
    recoverable: bool
    occurred_at: str = Field(serialization_alias="occurredAt")
    detail: str | None = None


class HealthResponse(CamelModel):
    service: Literal["rewrite"] = "rewrite"
    status: Literal["starting", "warming", "ready", "degraded", "error"] = "ready"
    checked_at: str = Field(serialization_alias="checkedAt")
    uptime_ms: int = Field(serialization_alias="uptimeMs")
    runtime: ServiceRuntimeInfo
    queue: ServiceQueueStats
    supported_formatting_modes: list[str] = Field(serialization_alias="supportedFormattingModes")
    safe_cleanup_default: bool = Field(serialization_alias="safeCleanupDefault")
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


class RewriteModelStatusResponse(CamelModel):
    service: Literal["rewrite"] = "rewrite"
    backend: str
    default_rewrite_strength: RewriteStrength = Field(serialization_alias="defaultRewriteStrength")
    default_formatting_mode: FormattingMode = Field(serialization_alias="defaultFormattingMode")
    warmup_on_startup: bool = Field(serialization_alias="warmupOnStartup")
    supported_formatting_modes: list[FormattingMode] = Field(
        serialization_alias="supportedFormattingModes"
    )
    runtime: ServiceRuntimeInfo
    queue: ServiceQueueStats
    model: ModelArtifactStatus
    lifecycle: RuntimeLifecycle
    passthrough_only: bool = Field(serialization_alias="passthroughOnly")
    last_error: ServiceErrorSummary | None = Field(default=None, serialization_alias="lastError")


class WarmupRequest(CamelModel):
    rewrite_strength: RewriteStrength | None = Field(
        default=None,
        validation_alias=AliasChoices("rewriteStrength", "rewrite_strength"),
        serialization_alias="rewriteStrength",
    )
    formatting_mode: FormattingMode | None = Field(
        default=None,
        validation_alias=AliasChoices("formattingMode", "formatting_mode"),
        serialization_alias="formattingMode",
    )


class WarmupResponse(CamelModel):
    status: Literal["accepted"] = "accepted"
    service: Literal["rewrite"] = "rewrite"
    warmed: bool
    selected_rewrite_strength: RewriteStrength = Field(serialization_alias="selectedRewriteStrength")
    selected_formatting_mode: FormattingMode = Field(serialization_alias="selectedFormattingMode")
    model_name: str | None = Field(default=None, serialization_alias="modelName")
    model_path: str | None = Field(default=None, serialization_alias="modelPath")
    note: str


class RestartRequest(CamelModel):
    warm: bool = True
    rewrite_strength: RewriteStrength | None = Field(
        default=None,
        validation_alias=AliasChoices("rewriteStrength", "rewrite_strength"),
        serialization_alias="rewriteStrength",
    )
    formatting_mode: FormattingMode | None = Field(
        default=None,
        validation_alias=AliasChoices("formattingMode", "formatting_mode"),
        serialization_alias="formattingMode",
    )


class RestartResponse(CamelModel):
    status: Literal["ok"] = "ok"
    service: Literal["rewrite"] = "rewrite"
    restarted: bool = True
    warmed: bool
    restart_count: int = Field(serialization_alias="restartCount")
    selected_rewrite_strength: RewriteStrength = Field(serialization_alias="selectedRewriteStrength")
    selected_formatting_mode: FormattingMode = Field(serialization_alias="selectedFormattingMode")
    note: str


class RewriteRequest(CamelModel):
    text: str = Field(min_length=1)
    rewrite_strength: RewriteStrength = Field(
        validation_alias=AliasChoices("rewriteStrength", "rewrite_strength"),
        serialization_alias="rewriteStrength",
    )
    formatting_mode: FormattingMode = Field(
        validation_alias=AliasChoices("formattingMode", "formatting_mode", "mode", "formatting_preset"),
        serialization_alias="formattingMode",
    )
    remove_fillers: bool = Field(
        validation_alias=AliasChoices("removeFillers", "remove_fillers"),
        serialization_alias="removeFillers",
    )


class RewriteResponse(CamelModel):
    status: Literal["ok"] = "ok"
    service: Literal["rewrite"] = "rewrite"
    rewrite_strength: RewriteStrength = Field(serialization_alias="rewriteStrength")
    formatting_mode: FormattingMode = Field(serialization_alias="formattingMode")
    original_text: str = Field(serialization_alias="originalText")
    rewritten_text: str = Field(serialization_alias="rewrittenText")
    changed: bool
    passthrough: bool
    note: str
