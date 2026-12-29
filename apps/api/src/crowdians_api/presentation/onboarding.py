import asyncio
from datetime import date
from typing import Annotated, get_args
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, HTTPException, Request, Response, UploadFile
from pydantic import BaseModel, Field, StringConstraints, field_validator
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from crowdians_api.domain.profile_options import (
    Occupation,
    SuggestedInterest,
    interest_codes,
    occupation_codes,
)
from crowdians_api.infrastructure.analytics import track
from crowdians_api.infrastructure.image_protocol import (
    MAX_UPLOAD,
    ImageWorkerUnavailable,
    InvalidProfileImage,
)
from crowdians_api.infrastructure.persistence.models import ProfileImage, User
from crowdians_api.infrastructure.profile_images import profile_png

from .contracts import Payload, error_responses

Nickname = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=2, max_length=12)
]
Occupations = Annotated[
    list[Occupation],
    Field(
        min_length=0,
        max_length=3,
        description="직업 코드 0~3개. 빈 배열은 선택 해제입니다. 기존 한국어 라벨도 입력 시 코드로 변환합니다.",
    ),
]


class ProfilePatch(Payload):
    nickname: Nickname | None = None
    birth_date: date | None = None
    occupations: Occupations | None = None

    @field_validator("occupations", mode="before")
    @classmethod
    def normalize_occupations(cls, value):
        return occupation_codes(value)

    @field_validator("nickname", "occupations", "birth_date")
    @classmethod
    def check_value(cls, value):
        if value is None or (
            isinstance(value, date) and not date(1900, 1, 1) <= value <= date.today()
        ):
            raise ValueError()
        if isinstance(value, list) and len(set(value)) != len(value):
            raise ValueError()
        return value


class SignupProfile(ProfilePatch):
    nickname: Nickname = Field(...)
    birth_date: date = Field(...)
    occupations: Occupations = Field(default_factory=list)


class ProfileView(BaseModel):
    nickname: str | None
    birth_date: date | None
    occupations: list[Occupation]
    image_id: UUID | None


InterestTag = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
]


class Interests(Payload):
    interests: list[InterestTag]
    recent_experience: str | None = Field(default=None, max_length=3000)

    @field_validator("interests")
    @classmethod
    def normalize_interests(cls, values):
        return interest_codes(values)


class InterestsInput(Interests):
    interests: list[InterestTag] = Field(
        min_length=0,
        max_length=10,
        description="추천 관심사와 직접 입력 태그를 합쳐 0~10개. 기존 추천 라벨은 코드로 변환합니다.",
    )


class UploadedImage(BaseModel):
    image_id: UUID


async def normalize_upload(file):
    raw = await file.read(MAX_UPLOAD + 1)
    if len(raw) > MAX_UPLOAD:
        raise HTTPException(413, "image_too_large")
    try:
        return await profile_png(raw, file.filename)
    except InvalidProfileImage:
        raise HTTPException(415, "invalid_image") from None


async def _while_connected(request, conversion):
    # FastAPI has already consumed the multipart body. A disconnect cancels the
    # conversion even when the ASGI server leaves the request task running.
    job = asyncio.create_task(conversion)
    disconnect = asyncio.create_task(request.receive())
    try:
        done, _ = await asyncio.wait(
            (job, disconnect), return_when=asyncio.FIRST_COMPLETED
        )
        if disconnect in done:
            raise ImageWorkerUnavailable
        return job.result()
    finally:
        for task in (job, disconnect):
            task.cancel()
        await asyncio.gather(job, disconnect, return_exceptions=True)


def onboarding_router(sessions, account):
    # Keep queued uploads spooled instead of holding 5 MiB buffers per request.
    image_slot = asyncio.Lock()
    image_capacity = asyncio.Semaphore(3)  # One in flight and at most two waiting.

    async def convert(file):
        async with image_slot:
            return await normalize_upload(file)

    router = APIRouter(
        prefix="/users/me",
        responses=error_responses(
            {
                401: "unauthorized",
                422: "invalid_request, nickname_required, nickname_length",
            }
        ),
    )

    @router.get("/profile", response_model=ProfileView)
    async def profile(
        user: User = Depends(account), db: AsyncSession = Depends(sessions)
    ):
        image_id = await db.scalar(
            select(ProfileImage.id).where(ProfileImage.user_id == user.id)
        )
        return ProfileView(
            nickname=user.nickname,
            birth_date=user.birth_date,
            occupations=occupation_codes(user.occupations or []),
            image_id=image_id,
        )

    @router.patch("/profile", response_model=ProfileView)
    async def patch(
        body: ProfilePatch,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        if not body.nickname and not user.nickname:
            raise HTTPException(422, "nickname_required")
        for key, value in body.model_dump(exclude_unset=True).items():
            setattr(user, key, value)
        user.display_name = user.nickname
        await db.commit()
        return await profile(user, db)

    @router.post(
        "/profile/image",
        response_model=UploadedImage,
        description="확장자(.jpg/.jpeg/.png/.webp)와 실제 형식이 일치하는 단일 이미지, 5 MiB와 1600만 픽셀 이하. 메타데이터 제거 후 최대 512px PNG로 교체.",
        responses=error_responses(
            {413: "image_too_large", 415: "invalid_image", 503: "temporarily_unavailable"}
        ),
    )
    async def upload(
        request: Request,
        file: UploadFile,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        try:
            if image_capacity.locked():
                raise ImageWorkerUnavailable
            async with image_capacity, asyncio.timeout(12):
                content = await _while_connected(request, convert(file))
        except (ImageWorkerUnavailable, TimeoutError):
            raise HTTPException(
                503, "temporarily_unavailable", headers={"Cache-Control": "no-store"}
            ) from None
        image = await db.scalar(
            select(ProfileImage)
            .where(ProfileImage.user_id == user.id)
            .with_for_update()
        )
        if not image:
            image = ProfileImage(user_id=user.id)
            db.add(image)
        image.id = uuid4()
        image.content = content
        await db.commit()
        return {"image_id": image.id}

    @router.get(
        "/profile/image",
        response_class=Response,
        responses={200: {"content": {"image/png": {}}}},
    )
    async def image(
        user: User = Depends(account), db: AsyncSession = Depends(sessions)
    ):
        content = await db.scalar(
            select(ProfileImage.content).where(ProfileImage.user_id == user.id)
        )
        if not content:
            raise HTTPException(404, "not_found")
        return Response(
            content,
            media_type="image/png",
            headers={"Cache-Control": "private, no-store"},
        )

    @router.delete(
        "/profile/image",
        status_code=204,
        description="내 프로필 이미지 삭제. 이미지가 없어도 204.",
    )
    async def delete_image(
        user: User = Depends(account), db: AsyncSession = Depends(sessions)
    ):
        await db.execute(delete(ProfileImage).where(ProfileImage.user_id == user.id))
        await db.commit()

    @router.get("/interests/suggestions")
    async def options(user: User = Depends(account)) -> list[SuggestedInterest]:
        return list(get_args(SuggestedInterest))

    @router.get("/interests", response_model=Interests)
    async def interests(user: User = Depends(account)):
        return Interests(
            interests=user.interests or [], recent_experience=user.recent_experience
        )

    @router.put("/interests", response_model=Interests)
    async def save(
        body: InterestsInput,
        user: User = Depends(account),
        db: AsyncSession = Depends(sessions),
    ):
        first = user.interests is None
        user.interests = body.interests
        user.recent_experience = body.recent_experience
        await db.commit()
        if first:
            track(db, user.id, "onboarding_completed")
        return await interests(user)

    return router
