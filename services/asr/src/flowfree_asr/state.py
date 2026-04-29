"""Mutable runtime state for the ASR service process."""

from dataclasses import dataclass, field
from time import monotonic
from datetime import datetime, timezone


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


@dataclass(slots=True)
class RuntimeErrorSummary:
    code: str
    message: str
    recoverable: bool
    occurred_at: str
    detail: str | None = None


@dataclass(slots=True)
class ASRRuntimeState:
    started_at_monotonic: float = field(default_factory=monotonic)
    started_at: str = field(default_factory=_utc_now)
    warmed: bool = False
    active_preset: str | None = None
    backend_name: str = "stub"
    model_name: str | None = "stub-balanced"
    model_path: str | None = None
    backend_warning_code: str | None = None
    backend_warning: str | None = None
    backend_warning_detail: str | None = None
    backend_warning_at: str | None = None
    last_warmup_at: str | None = None
    last_warmup_preset: str | None = None
    last_restart_at: str | None = None
    restart_count: int = 0
    active_utterances: int = 0
    pending_utterances: int = 0
    last_error: RuntimeErrorSummary | None = None
