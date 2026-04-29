"""Backend resolution with conservative local fallbacks."""

from dataclasses import dataclass

from flowfree_asr.backends.base import ASRBackend
from flowfree_asr.backends.faster_whisper_backend import FasterWhisperBackend
from flowfree_asr.backends.stub import StubASRBackend
from flowfree_asr.config.settings import ASRServiceSettings


@dataclass(slots=True)
class BackendResolutionIssue:
    code: str
    message: str
    detail: str | None = None


def build_backend(settings: ASRServiceSettings) -> tuple[ASRBackend, BackendResolutionIssue | None]:
    """Resolve the requested backend without breaking the default lightweight bootstrap."""

    requested_backend = settings.model_backend.strip().lower()
    if requested_backend in {"stub", "faster-whisper-stub"}:
        return StubASRBackend(default_language=settings.default_language), None

    if requested_backend in {"auto", "faster-whisper"}:
        try:
            return FasterWhisperBackend(settings), None
        except Exception as exc:
            return (
                StubASRBackend(default_language=settings.default_language),
                BackendResolutionIssue(
                    code="backend-fallback",
                    message="Requested faster-whisper backend is unavailable; using contract-validation stub fallback.",
                    detail=str(exc),
                ),
            )

    return (
        StubASRBackend(default_language=settings.default_language),
        BackendResolutionIssue(
            code="backend-unknown",
            message=f"Unknown backend '{settings.model_backend}' requested; using contract-validation stub fallback.",
            detail="Supported backends are 'stub', 'auto', and 'faster-whisper'.",
        ),
    )
