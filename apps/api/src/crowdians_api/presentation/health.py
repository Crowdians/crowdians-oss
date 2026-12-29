import asyncio

from asyncpg import PostgresError
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.infrastructure.persistence.database import SessionProvider


def health_router(sessions: SessionProvider) -> APIRouter:
    router = APIRouter(prefix="/health", tags=["health"])

    @router.get("/live")
    async def live() -> dict[str, str]:
        return {"status": "alive"}

    @router.get("/ready", responses={503: {"description": "Database unavailable"}})
    async def ready(session: AsyncSession = Depends(sessions)) -> dict[str, str]:
        try:
            async with asyncio.timeout(5):
                await session.execute(text("SELECT 1"))
        except (OSError, PostgresError, SQLAlchemyError):
            raise HTTPException(503, "Database unavailable") from None
        return {"status": "ready"}

    return router
