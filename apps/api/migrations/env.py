import asyncio

from alembic import context
from sqlalchemy.engine import Connection

from crowdians_api.bootstrap.settings import load_settings
from crowdians_api.infrastructure.persistence import models  # noqa: F401
from crowdians_api.infrastructure.persistence.database import Base, create_engine


def migrate(connection: Connection | None = None) -> None:
    context.configure(
        connection=connection,
        dialect_name="postgresql",
        target_metadata=Base.metadata,
        literal_binds=connection is None,
    )
    with context.begin_transaction():
        context.run_migrations()


async def migrate_online() -> None:
    engine = create_engine(load_settings(), for_migrations=True)
    try:
        async with engine.connect() as connection:
            await connection.run_sync(migrate)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    migrate()
elif (connection := context.config.attributes.get("connection")) is not None:
    # The production release command checks application grants before committing.
    migrate(connection)
else:
    asyncio.run(migrate_online())
