"""Runtime helpers for rewrite warmup, status, and restart handling."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from flowfree_rewrite.config.settings import RewriteServiceSettings
from flowfree_rewrite.state import RewriteRuntimeState


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def resolve_model_presence(
    model_reference: str | None,
    *,
    backend_name: str,
) -> tuple[str, str | None]:
    if backend_name == "local-heuristic":
        return "not-required", "Deterministic heuristic cleanup does not require a downloaded model."

    if not model_reference:
        return "missing", "No local rewrite model path is configured."

    resolved_path = Path(model_reference).expanduser()
    if resolved_path.exists():
        return "present", "Configured local rewrite model path is available."
    return "missing", "Configured local rewrite model path does not exist."


def initialize_runtime(
    settings: RewriteServiceSettings,
    *,
    warm: bool | None = None,
    rewrite_strength: str | None = None,
    formatting_mode: str | None = None,
    previous_runtime: RewriteRuntimeState | None = None,
) -> RewriteRuntimeState:
    now = utc_now()
    selected_strength = rewrite_strength or settings.default_rewrite_strength
    selected_mode = formatting_mode or settings.default_formatting_mode
    should_warm = settings.warmup_on_startup if warm is None else warm
    return RewriteRuntimeState(
        warmed=should_warm,
        model_name=f"{settings.model_backend}-{selected_strength}",
        model_path=settings.model_path,
        active_rewrite_strength=selected_strength,
        active_formatting_mode=selected_mode,
        last_warmup_at=now if should_warm else None,
        last_restart_at=now if previous_runtime is not None else None,
        restart_count=(previous_runtime.restart_count + 1) if previous_runtime is not None else 0,
        passthrough_only=settings.model_backend == "local-heuristic",
    )
