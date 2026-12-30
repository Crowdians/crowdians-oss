from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import HTTPException, Query
from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
)

from crowdians_api.domain.records import (
    MAX_REVISION_LINKS,
    Agent,
    DocumentType,
    OriginProvider,
)

WebAgentFilter = Annotated[
    Agent | OriginProvider | Literal["mcp"] | None,
    Query(
        description="웹 작성자 필터. 명시된 출처를 우선합니다. 응답 agent가 unknown인 수정본 중 mcp는 MCP 클라이언트 이름이 있는 경우, unknown은 없는 경우만 조회합니다. 응답 agent 값은 그대로 유지됩니다."
    ),
]

Name = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
Title = Annotated[str, StringConstraints(min_length=1, max_length=500, pattern=r"\S")]
Markdown = Annotated[
    str, StringConstraints(min_length=1, max_length=500000, pattern=r"\S")
]


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Login(Payload):
    provider: Literal["google", "x", "github"]
    subject: str = Field(
        min_length=1,
        max_length=200,
        pattern=r"^[^\s@\x00-\x1f\x7f]+$",
        description="BFF가 검증한 Google sub 또는 X·GitHub 사용자 ID. 이메일과 핸들은 허용하지 않음",
    )
    display_name: Name | None = Field(
        default=None, description="호환용 입력. 계정 표시명으로 사용하지 않습니다."
    )


class AccountView(BaseModel):
    onboarding_steps: list[str]
    id: UUID
    display_name: str


class ClientRepositoryInput(Payload):
    name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)
    ] = Field(description="앞뒤 공백을 제거한 저장소 이름 1~50자")


class ClientRepository(BaseModel):
    id: UUID
    name: str


class ClientRepositoryList(BaseModel):
    items: list[ClientRepository]
    next_cursor: UUID | None


class RepositoryInput(ClientRepositoryInput):
    description: str | None = Field(
        default=None,
        max_length=300,
        description="PATCH에서 생략하면 유지하고 null이면 삭제",
    )
    visibility: Literal["private"] = Field(
        default="private",
        description="현재 비공개 저장소만 지원합니다. public 요청은 400 public_repository_disabled로 거부합니다.",
    )

    @field_validator("visibility", mode="before")
    @classmethod
    def reject_public(cls, value):
        if value == "public":
            raise HTTPException(400, "public_repository_disabled")
        return value


class RepositoryView(BaseModel):
    document_count: int = 0
    pending_count: int = 0
    updated_at: datetime
    start_document_id: UUID | None = None
    id: UUID
    name: str
    description: str | None
    visibility: Literal["private", "public"]


class RepositoryList(BaseModel):
    items: list[RepositoryView]
    next_cursor: str | None


class ApiError(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ApiError


def error_responses(codes: dict[int, str]):
    return {
        status: {"model": ErrorResponse, "description": description}
        for status, description in codes.items()
    }


AUTH_ERRORS = error_responses({401: "unauthorized", 503: "auth_unconfigured"})
REPOSITORY_ERRORS = error_responses(
    {
        400: "public_repository_disabled — 현재 공개 저장소를 생성하거나 공개로 변경할 수 없습니다.",
        422: "invalid_request",
    }
)


class ManualGrant(BaseModel):
    id: UUID
    token: str = Field(repr=False)
    renewable: Literal[False]
    expires_at: datetime


class GrantInput(Payload):
    client_name: Name | None = None
    client_kind: Literal["cli", "mcp"]
    scopes: list[Literal["documents:read", "candidates:submit"]] = Field(
        min_length=1, max_length=2
    )


class Link(Payload):
    target_document_id: UUID
    target_revision_id: UUID | None = None


MAX_GITHUB_REPOSITORY_URL_LENGTH = 200
GitHubRepositoryUrl = Annotated[
    str,
    StringConstraints(pattern=r"^https://github\.com/[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$"),
]


class ReviewCommit(Payload):
    commit_id: str = Field(pattern="^[a-f0-9]{40}([a-f0-9]{24})?$")
    title: str | None = Field(default=None, max_length=500)
    github_repository_url: GitHubRepositoryUrl | None = None

    @field_validator("github_repository_url")
    @classmethod
    def canonical(cls, value):
        if value and (
            value.endswith(".git")
            or any(x in (".", "..") for x in value.split("/")[-2:])
        ):
            raise ValueError("Expected GitHub repository root")
        return value


class Commit(ReviewCommit):
    github_repository_url: GitHubRepositoryUrl | None = Field(
        default=None, max_length=MAX_GITHUB_REPOSITORY_URL_LENGTH
    )


def unique_commits(value):
    if len({item.commit_id for item in value}) != len(value):
        raise ValueError("Duplicate commit")
    return value


type Commits[T] = Annotated[
    list[T], Field(max_length=20), AfterValidator(unique_commits)
]


class DocumentInput(Payload):
    links: list[Link] | None = Field(default=None, max_length=MAX_REVISION_LINKS)
    title: Title
    markdown: Markdown
    type: DocumentType


class RevisionInput(Payload):
    origin_provider: OriginProvider | None = None
    agent: Agent | None = Field(
        default=None,
        description="수정본 작성자. 생략 시 제출 agent, 둘 다 없으면 unknown.",
    )
    id: UUID
    parent_id: UUID | None
    saved_at: AwareDatetime
    title: Title
    markdown: Markdown
    links: list[Link] = Field(default_factory=list, max_length=MAX_REVISION_LINKS)
    commits: Commits[Commit] = Field(default_factory=list)


class SubmissionInput(Payload):
    submission_id: UUID | None = Field(
        default=None, description="같은 grant와 제출 UUID를 공유한 후보를 묶는다."
    )
    submission_title: Name | None = None
    agent: Agent | None = Field(
        default=None, description="수정본별 작성자가 없는 기존 클라이언트용 기본값"
    )
    document_id: UUID
    base_head_id: UUID | None
    head_id: UUID
    revisions: list[RevisionInput] = Field(min_length=1, max_length=100)


class CLIBundle(Payload):
    submission_id: UUID
    candidates: list[SubmissionInput] = Field(min_length=1, max_length=10)

    @field_validator("candidates")
    @classmethod
    def validate_members(cls, items):
        if len({item.document_id for item in items}) != len(items):
            raise ValueError("Duplicate documents")
        for item in items:
            if item.submission_id or item.submission_title:
                raise ValueError("Only the bundle sets the submission")
            for revision in item.revisions:
                targets = {link.target_document_id for link in revision.links}
                if item.document_id in targets or len(targets) != len(revision.links):
                    raise ValueError("Invalid references")
        return items


class Review(Payload):
    origin_provider: OriginProvider | None = None
    links: list[Link] | None = Field(default=None, max_length=MAX_REVISION_LINKS)
    commits: Commits[ReviewCommit] | None = Field(
        default=None,
        description="생략 시 상속, 빈 배열은 연결 해제. 200자 초과 주소는 현재 수정본의 같은 커밋에만 유지 가능",
    )
    type: DocumentType | None = None
    title: Title | None = None
    markdown: Markdown | None = None


LocalKey = Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,64}$")]


class BundleItem(Payload):
    key: LocalKey
    title: Title
    markdown: str = Field(min_length=1, max_length=10000, pattern=r"\S")
    links: list[LocalKey] = Field(default_factory=list, max_length=20)


class CandidateBundle(Payload):
    submission_id: UUID
    title: Name
    candidates: list[BundleItem] = Field(min_length=1, max_length=10)

    @field_validator("candidates")
    @classmethod
    def validate_links(cls, items):
        keys = {item.key for item in items}
        if len(keys) != len(items):
            raise ValueError("Duplicate candidate key")
        for item in items:
            targets = set(item.links)
            if len(targets) != len(item.links) or not targets <= keys - {item.key}:
                raise ValueError("Invalid candidate link")
        return items
