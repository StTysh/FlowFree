"""Mutable runtime state for the rewrite service process."""

from dataclasses import dataclass, field
from datetime import datetime, timezone
from time import monotonic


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
class RewriteRuntimeState:
    started_at_monotonic: float = field(default_factory=monotonic)
    started_at: str = field(default_factory=_utc_now)
    warmed: bool = False
    model_name: str | None = None
    model_path: str | None = None
    active_rewrite_strength: str | None = None
    active_formatting_mode: str | None = None
    last_warmup_at: str | None = None
    last_restart_at: str | None = None
    restart_count: int = 0
    active_requests: int = 0
    pending_requests: int = 0
    last_error: RuntimeErrorSummary | None = None
    passthrough_only: bool = False
