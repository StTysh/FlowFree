"""Settings for the local-only ASR service."""

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class ASRServiceSettings(BaseSettings):
    host: str = Field(default="127.0.0.1")
    port: int = Field(default=58080)
    log_level: str = Field(default="INFO")
    log_file_path: str | None = Field(default=None)
    model_backend: str = Field(default="faster-whisper")
    default_model_preset: str = Field(default="balanced")
    warmup_on_startup: bool = Field(default=False)
    faster_whisper_model: str | None = Field(default=None)
    faster_whisper_model_path: str | None = Field(default=None)
    faster_whisper_device: str = Field(default="auto")
    faster_whisper_compute_type: str = Field(default="auto")
    default_language: str = Field(default="en")

    model_config = SettingsConfigDict(
        env_prefix="FLOWFREE_ASR_",
        env_file=".env",
        extra="ignore",
    )
