"""Backend contracts for local ASR inference."""

from dataclasses import dataclass
from typing import Literal, Protocol


AsrBackendName = Literal["stub", "faster-whisper"]


@dataclass(slots=True)
class AudioMetadata:
    filename: str | None
    mime_type: str | None
    audio_bytes: int
    sample_rate_hz: int | None
    duration_ms: int | None


@dataclass(slots=True)
class TranscriptionRequest:
    utterance_id: str
    correlation_id: str
    source: Literal["push-to-talk", "continuous"]
    language: str | None
    model_preset: str


@dataclass(slots=True)
class BackendTranscription:
    backend: AsrBackendName
    model_name: str | None
    language: str | None
    partial_text: str
    stable_prefix: str
    unstable_suffix: str
    final_text: str
    average_confidence: float | None


class ASRBackend(Protocol):
    """Local inference backend interface."""

    name: AsrBackendName
    model_path: str | None

    def warmup(self, model_preset: str) -> str | None:
        """Load any backend state needed for low-latency inference."""

    def transcribe(
        self,
        audio_bytes: bytes,
        metadata: AudioMetadata,
        request: TranscriptionRequest,
    ) -> BackendTranscription:
        """Transcribe one uploaded audio payload into a UI-friendly result."""
