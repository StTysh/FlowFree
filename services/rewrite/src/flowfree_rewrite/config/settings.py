"""Settings for the local-only rewrite service."""

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class RewriteServiceSettings(BaseSettings):
    host: str = Field(default="127.0.0.1")
    port: int = Field(default=58081)
    log_level: str = Field(default="INFO")
    log_file_path: str | None = Field(default=None)
    default_rewrite_strength: str = Field(default="safe-cleanup")
    default_formatting_mode: str = Field(default="plain")
    model_backend: str = Field(default="local-heuristic")
    warmup_on_startup: bool = Field(default=True)
    model_path: str | None = Field(default=None)
    model_device: str = Field(default="cpu")

    model_config = SettingsConfigDict(
        env_prefix="FLOWFREE_REWRITE_",
        env_file=".env",
        extra="ignore",
    )
