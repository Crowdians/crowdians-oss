from collections.abc import AsyncIterator

from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from crowdians_api.bootstrap.settings import Settings


class Base(DeclarativeBase):
    pass


def create_engine(settings: Settings, *, for_migrations: bool = False) -> AsyncEngine:
    dsn = settings.postgres_dsn
    if for_migrations and settings.postgres_migration_dsn is not None:
        dsn = settings.postgres_migration_dsn
    return create_async_engine(
        dsn.get_secret_value(),
        pool_pre_ping=True,
        hide_parameters=True,
        pool_size=settings.postgres_pool_size,
        max_overflow=settings.postgres_max_overflow,
        pool_timeout=settings.postgres_pool_timeout_seconds,
        connect_args={
            "timeout": settings.postgres_connect_timeout_seconds,
            "command_timeout": settings.postgres_command_timeout_seconds,
        },
    )


class SessionProvider:
    def __init__(self, engine: AsyncEngine, *, decisions_enabled: bool = False) -> None:
        self.decisions_enabled = decisions_enabled
        self.engine = engine
        self.analytics = None
        self.analytics_excluded = frozenset()

    async def __call__(self) -> AsyncIterator[AsyncSession]:
        async with AsyncSession(self.engine, expire_on_commit=False) as session:
            session.info["decisions_enabled"] = self.decisions_enabled
            session.info["analytics"] = self.analytics
            session.info["analytics_excluded"] = self.analytics_excluded
            yield session
