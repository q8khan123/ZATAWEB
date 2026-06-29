"""Application configuration via environment variables."""
from __future__ import annotations

from functools import lru_cache
from typing import List

from pydantic import Field, field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # Data source
    data_source: str = Field(default="simulation", alias="DATA_SOURCE")

    # Kite
    kite_api_key: str = Field(default="", alias="KITE_API_KEY")
    kite_api_secret: str = Field(default="", alias="KITE_API_SECRET")
    kite_access_token: str = Field(default="", alias="KITE_ACCESS_TOKEN")

    # Instruments
    indices: List[str] = Field(default=["NIFTY", "BANKNIFTY"], alias="INDICES")

    # Database
    postgres_user: str = Field(default="whp", alias="POSTGRES_USER")
    postgres_password: str = Field(default="whp_secret", alias="POSTGRES_PASSWORD")
    postgres_db: str = Field(default="writerhunt", alias="POSTGRES_DB")
    postgres_host: str = Field(default="localhost", alias="POSTGRES_HOST")
    postgres_port: int = Field(default=5432, alias="POSTGRES_PORT")

    # Redis
    redis_host: str = Field(default="localhost", alias="REDIS_HOST")
    redis_port: int = Field(default=6379, alias="REDIS_PORT")

    # App
    api_port: int = Field(default=8000, alias="API_PORT")
    log_level: str = Field(default="INFO", alias="LOG_LEVEL")
    cors_origins: List[str] = Field(
        default=["http://localhost:5173", "http://localhost:4173"],
        alias="CORS_ORIGINS",
    )

    # Pipeline tick cadence (seconds)
    tick_interval: float = Field(default=0.2, alias="TICK_INTERVAL")

    @field_validator("indices", "cors_origins", mode="before")
    @classmethod
    def _split_csv(cls, v):
        if isinstance(v, str):
            return [item.strip() for item in v.split(",") if item.strip()]
        return v

    @model_validator(mode="after")
    def _load_external_token(self) -> Settings:
        import os
        import json
        external_path = r"D:\algo\KITE\.kite_token"
        if os.path.exists(external_path):
            try:
                with open(external_path, "r", encoding="utf-8") as f:
                    data = json.load(f)
                if "token" in data:
                    self.kite_access_token = data["token"]
                if "api_key" in data:
                    self.kite_api_key = data["api_key"]
            except Exception:
                pass
        return self

    @property
    def database_url(self) -> str:
        return (
            f"postgresql+asyncpg://{self.postgres_user}:{self.postgres_password}"
            f"@{self.postgres_host}:{self.postgres_port}/{self.postgres_db}"
        )

    @property
    def redis_url(self) -> str:
        return f"redis://{self.redis_host}:{self.redis_port}/0"

    @property
    def use_kite(self) -> bool:
        return self.data_source.lower() == "kite" and bool(self.kite_api_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()


settings = get_settings()
