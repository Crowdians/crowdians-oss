import os
from uuid import UUID

from pydantic import Field, SecretStr, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import make_url
from sqlalchemy.exc import ArgumentError


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        extra="ignore", hide_input_in_errors=True, env_ignore_empty=True
    )
    environment: str = "development"
    api_jwt_secret: SecretStr | None = None
    internal_auth_exchange_secret: SecretStr | None = None
    api_jwt_issuer: str = "crowdians"
    api_jwt_audience: str = "crowdians-web"
    cli_verification_uri: str | None = None
    redis_url: SecretStr | None = None
    mcp_gateway_secret: SecretStr | None = None
    mcp_server_url: str | None = None
    analytics_enabled: bool = False
    analytics_excluded_user_ids: frozenset[UUID] = frozenset()
    posthog_delete_key: SecretStr | None = None
    posthog_project_id: str | None = None
    posthog_capture_key: SecretStr | None = None
    posthog_ingest_host: str | None = None
    email_delivery_enabled: bool = False
    stage_email_recipients: str = ""
    openrouter_api_key: SecretStr | None = None
    openrouter_decision_model: str = "typesafe/jev-1.14"
    resend_api_key: SecretStr | None = None
    password_reset_from_email: str | None = None
    cookie_secure: bool = True
    postgres_dsn: SecretStr
    postgres_migration_dsn: SecretStr | None = None
    postgres_pool_size: int = Field(default=5, gt=0)
    postgres_max_overflow: int = Field(default=10, ge=0)
    postgres_pool_timeout_seconds: float = Field(default=30, gt=0)
    postgres_connect_timeout_seconds: float = Field(default=5, gt=0)
    postgres_command_timeout_seconds: float = Field(default=30, gt=0)

    @field_validator("postgres_dsn", "postgres_migration_dsn")
    @classmethod
    def validate_postgres_dsn(cls, value: SecretStr | None) -> SecretStr | None:
        if value is None:
            return None
        try:
            url = make_url(value.get_secret_value())
            if url.drivername == "postgresql+asyncpg" and url.database:
                return value
        except (ArgumentError, ValueError):
            pass
        raise ValueError("Expected a postgresql+asyncpg URL with database name")


def load_settings() -> Settings:
    environment = os.getenv("ENVIRONMENT", "development").strip().casefold()
    filename = ".env.prod" if environment in {"prod", "production"} else ".env.local"
    return Settings(_env_file=filename)
