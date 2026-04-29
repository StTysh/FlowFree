"""Deterministic local stub backend for milestone development and testing."""

from __future__ import annotations

import hashlib
import re
from pathlib import Path

from flowfree_asr.backends.base import ASRBackend, AudioMetadata, BackendTranscription, TranscriptionRequest

_WORD_BANK = (
    "anchor",
    "apex",
    "atlas",
    "cinder",
    "delta",
    "ember",
    "field",
    "harbor",
    "linen",
    "meadow",
    "north",
    "orchid",
    "pencil",
    "quartz",
    "signal",
    "summit",
    "tangent",
    "vector",
)


def _sanitize_filename_tokens(filename: str | None) -> list[str]:
    if not filename:
        return []
    stem = Path(filename).stem.lower()
    return [token for token in re.findall(r"[a-z0-9]+", stem) if token not in {"wav", "mp3", "m4a", "ogg"}]


def build_partial_preview(text: str) -> dict[str, str]:
    raw_preview = text.strip().rstrip(".")
    words = raw_preview.split()
    if not words:
        return {
            "text": "",
            "stable_prefix": "",
            "unstable_suffix": "",
        }

    stable_count = max(1, int(len(words) * 0.6))
    if stable_count >= len(words):
        stable_count = max(0, len(words) - 1)
    stable_prefix = " ".join(words[:stable_count]).strip()
    unstable_suffix = " ".join(words[stable_count:]).strip()
    if stable_prefix and unstable_suffix:
        unstable_suffix = f" {unstable_suffix}"
    partial_text = f"{stable_prefix}{unstable_suffix}".strip()
    return {
        "text": partial_text,
        "stable_prefix": stable_prefix,
        "unstable_suffix": unstable_suffix,
    }


class StubASRBackend(ASRBackend):
    """Hash-based transcript stub that is deterministic for a given audio payload."""

    name = "stub"
    model_path = None

    def __init__(self, default_language: str = "en") -> None:
        self._default_language = default_language

    def warmup(self, model_preset: str) -> str | None:
        return f"stub-{model_preset}"

    def transcribe(
        self,
        audio_bytes: bytes,
        metadata: AudioMetadata,
        request: TranscriptionRequest,
    ) -> BackendTranscription:
        digest = hashlib.sha1(audio_bytes).hexdigest()
        filename_tokens = _sanitize_filename_tokens(metadata.filename)
        hashed_words = [
            _WORD_BANK[int(digest[index : index + 2], 16) % len(_WORD_BANK)]
            for index in range(0, 8, 2)
        ]
        prefix_tokens = filename_tokens[:3] or [request.source.replace("-", " "), "dictation"]
        duration_token = None
        if metadata.duration_ms:
            duration_token = f"{max(1, round(metadata.duration_ms / 1000))} second"
            if not duration_token.endswith("seconds") and round(metadata.duration_ms / 1000) != 1:
                duration_token += "s"

        transcript_parts = [*prefix_tokens, *hashed_words[:3]]
        if duration_token:
            transcript_parts.extend(["sample", duration_token])
        transcript = " ".join(transcript_parts).strip()
        transcript = transcript.capitalize()
        if not transcript.endswith("."):
            transcript += "."

        partial = build_partial_preview(transcript)
        return BackendTranscription(
            backend=self.name,
            model_name=f"stub-{request.model_preset}",
            language=request.language or self._default_language,
            partial_text=partial["text"],
            stable_prefix=partial["stable_prefix"],
            unstable_suffix=partial["unstable_suffix"],
            final_text=transcript,
            average_confidence=0.84,
        )
