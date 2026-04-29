"""Optional faster-whisper wiring for local ASR."""

from __future__ import annotations

from os import unlink
from pathlib import Path
from tempfile import NamedTemporaryFile
from typing import Any

from flowfree_asr.backends.base import ASRBackend, AudioMetadata, BackendTranscription, TranscriptionRequest
from flowfree_asr.backends.stub import build_partial_preview
from flowfree_asr.config.settings import ASRServiceSettings

try:
    from faster_whisper import WhisperModel
except ImportError:  # pragma: no cover - optional dependency
    WhisperModel = None


def _resolve_beam_size(model_preset: str) -> int:
    if model_preset == "fast":
        return 1
    if model_preset == "best-quality":
        return 5
    return 3


def _path_like_model_reference(value: str) -> bool:
    return (
        value.startswith((".", "~", "/", "\\"))
        or "\\" in value
        or (len(value) > 2 and value[1:3] == ":\\")
        or value.lower().endswith((".bin", ".gguf", ".pt", ".onnx"))
    )


def _resolve_model_reference(settings: ASRServiceSettings) -> tuple[str, str | None, str]:
    configured_path = settings.faster_whisper_model_path
    configured_identifier = settings.faster_whisper_model

    if configured_path:
        resolved_path = Path(configured_path).expanduser().resolve(strict=False)
        if not resolved_path.exists():
            raise RuntimeError(
                f"Configured FLOWFREE_ASR_FASTER_WHISPER_MODEL_PATH does not exist: {resolved_path}"
            )
        return str(resolved_path), str(resolved_path), resolved_path.name

    if not configured_identifier:
        raise RuntimeError(
            "Set FLOWFREE_ASR_FASTER_WHISPER_MODEL_PATH or FLOWFREE_ASR_FASTER_WHISPER_MODEL "
            "before using the faster-whisper backend."
        )

    if _path_like_model_reference(configured_identifier):
        resolved_path = Path(configured_identifier).expanduser().resolve(strict=False)
        if not resolved_path.exists():
            raise RuntimeError(
                "Configured FLOWFREE_ASR_FASTER_WHISPER_MODEL looks like a local path, "
                f"but it does not exist: {resolved_path}"
            )
        return str(resolved_path), str(resolved_path), resolved_path.name

    return configured_identifier, None, configured_identifier


class FasterWhisperBackend(ASRBackend):
    """Local `faster-whisper` adapter loaded only when explicitly configured."""

    name = "faster-whisper"

    def __init__(self, settings: ASRServiceSettings) -> None:
        if WhisperModel is None:  # pragma: no cover - guarded by factory
            raise RuntimeError(
                "faster-whisper is not installed. Install the optional dependency with "
                "`python -m pip install -e \".[faster-whisper]\"`."
            )
        if not settings.faster_whisper_model:
            if not settings.faster_whisper_model_path:
                raise RuntimeError(
                    "No faster-whisper model is configured. Set FLOWFREE_ASR_FASTER_WHISPER_MODEL_PATH "
                    "or FLOWFREE_ASR_FASTER_WHISPER_MODEL."
                )
        self._settings = settings
        self._model: Any | None = None
        self._model_reference, self.model_path, self._resolved_model_name = _resolve_model_reference(
            settings
        )

    def _ensure_model(self) -> Any:
        if self._model is None:
            self._model = WhisperModel(
                self._model_reference,
                device=self._settings.faster_whisper_device,
                compute_type=self._settings.faster_whisper_compute_type,
            )
        return self._model

    def warmup(self, model_preset: str) -> str | None:
        self._ensure_model()
        return self._resolved_model_name

    def transcribe(
        self,
        audio_bytes: bytes,
        metadata: AudioMetadata,
        request: TranscriptionRequest,
    ) -> BackendTranscription:
        model = self._ensure_model()
        suffix = Path(metadata.filename or "upload.wav").suffix or ".wav"
        temp_path: str | None = None
        try:
            with NamedTemporaryFile(delete=False, suffix=suffix) as handle:
                handle.write(audio_bytes)
                temp_path = handle.name

            segments_iter, info = model.transcribe(
                temp_path,
                language=request.language,
                beam_size=_resolve_beam_size(request.model_preset),
                vad_filter=False,
                word_timestamps=False,
            )
            segments = list(segments_iter)
            text = " ".join(segment.text.strip() for segment in segments if segment.text.strip()).strip()
            if not text:
                text = "No speech detected"
            partial = build_partial_preview(text)
            average_confidence = None
            if segments:
                logprobs = [getattr(segment, "avg_logprob", None) for segment in segments]
                available_logprobs = [value for value in logprobs if isinstance(value, (int, float))]
                if available_logprobs:
                    average_confidence = max(
                        0.0,
                        min(1.0, 1.0 + (sum(available_logprobs) / len(available_logprobs)) / 5.0),
                    )

            return BackendTranscription(
                backend=self.name,
                model_name=self._resolved_model_name,
                language=getattr(info, "language", None) or request.language,
                partial_text=partial["text"],
                stable_prefix=partial["stable_prefix"],
                unstable_suffix=partial["unstable_suffix"],
                final_text=text,
                average_confidence=average_confidence,
            )
        finally:
            if temp_path:
                try:
                    unlink(temp_path)
                except FileNotFoundError:  # pragma: no cover - best effort cleanup
                    pass
