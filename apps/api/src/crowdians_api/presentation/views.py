from datetime import date, datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, Field, computed_field

from crowdians_api.domain.mcp_clients import AppKey
from crowdians_api.domain.recommendation import DecisionWarning
from crowdians_api.domain.records import Agent, DocumentType, OriginProvider

from .contracts import Link


class StoredCommit(BaseModel):
    # Older revisions may have GitHub URLs longer than today's input limit.
    commit_id: str
    title: str | None = None
    github_repository_url: str | None = None


class CommitView(StoredCommit):
    short_id: str


class LinkedDocument(Link):
    title: str | None
    type: str | None
    short_id: str
    kind: Literal["registered", "same_submission", "missing"]
    repository_name: str | None
    revision_number: int | None


class AuthorSource(BaseModel):
    origin_provider: OriginProvider | None = None
    source: Literal["cli", "mcp"] | None = Field(
        default=None,
        description="후보 제출 경로. 검토 중 수정해도 유지한다. 직접 작성 또는 확인할 수 없는 과거 수정본은 null",
    )
    mcp_app_key: AppKey | None = None

    @computed_field
    @property
    def mcp_verified(self) -> bool:
        return self.mcp_app_key is not None


class RevisionView(AuthorSource):
    mcp_client_name: str | None = None
    agent: Agent
    document_id: UUID
    revision_id: UUID
    parent_id: UUID | None
    title: str
    markdown: str
    type: str | None
    registered_at: datetime | None


class RevisionList(BaseModel):
    items: list[RevisionView]
    next_cursor: str | None


DecisionStatus = Literal["pending", "done", "failed", "none"]
DECISION_DESCRIPTION = "pending은 내용 변경 후 재분류를 포함한 대기·진행 중, done은 확률 계산 완료, failed는 재시도 소진, none은 분류 비활성 또는 대상 아님"
CHOICE_DESCRIPTION = "서비스가 추천하는 대표 유형. 최고 확률과 차이가 0.005 이하인 유형이 여럿이면 decision, result, proposal, question, problem, evidence 순으로 고른다. 분류 결과가 없으면 null"
WARNING_DESCRIPTION = "추천을 확인해야 하는 이유. low는 최고 확률 0.40 미만, tie는 동률이며 둘 다면 low. 사용자의 유형 선택 여부와 관계없이 계산하고, 확인할 필요가 없으면 null"


class OriginalAuthor(AuthorSource):
    agent: Agent
    mcp_client_name: str | None


class CandidateRow(AuthorSource):
    original_author: OriginalAuthor | None
    decision_status: DecisionStatus = Field(description=DECISION_DESCRIPTION)
    decision_truncated: bool | None = Field(
        description="분류 시 입력 크기 제한으로 본문을 잘랐는지 여부. 분류 결과가 없으면 null"
    )
    decision_choice: DocumentType | None = Field(description=CHOICE_DESCRIPTION)
    decision_warning: DecisionWarning | None = Field(description=WARNING_DESCRIPTION)
    mcp_client_name: str | None = None
    candidate_id: UUID
    title: str
    version: int
    agent: Agent


class CandidateList(BaseModel):
    items: list[CandidateRow]
    next_cursor: str | None


class CandidateDetail(RevisionView):
    original_author: OriginalAuthor | None
    candidate_id: UUID
    source: Literal["cli", "mcp"]
    probabilities: dict[str, float] | None
    decision_status: DecisionStatus = Field(description=DECISION_DESCRIPTION)
    decision_truncated: bool | None = Field(
        description="분류 시 입력 크기 제한으로 본문을 잘랐는지 여부. 분류 결과가 없으면 null"
    )
    decision_choice: DocumentType | None = Field(description=CHOICE_DESCRIPTION)
    decision_warning: DecisionWarning | None = Field(description=WARNING_DESCRIPTION)
    links: list[LinkedDocument]
    commits: list[StoredCommit]
    submission_id: UUID | None
    is_revision: bool
    status: str


class DocumentItem(AuthorSource):
    mcp_client_name: str | None = None
    document_id: UUID
    revision_id: UUID
    short_id: str
    repository_id: UUID
    repository_name: str
    title: str
    type: DocumentType
    agent: Agent
    registered_at: datetime
    link_count: int


class DeletedDocumentView(BaseModel):
    document_id: UUID
    title: str
    deleted_at: str = Field(
        description="삭제 시각(ISO 8601). 복구 시 따옴표로 감싸 If-Match에 전달"
    )
    expires_at: datetime


class DeletedContentView(BaseModel):
    deleted_documents: int
    deleted_repositories: int
    restorable_bytes: int


class DocumentPage(BaseModel):
    items: list[DocumentItem]
    next_cursor: UUID | None
    count: int = Field(description="커서 적용 전 필터 결과 전체 문서 수")


class Summary(AuthorSource):
    mcp_client_name: str | None = None
    repository_id: UUID
    repository_name: str
    document_id: UUID
    short_id: str
    revision_id: UUID
    short_revision_id: str
    revision_number: int
    title: str
    type: str
    agent: Agent
    commits: list[CommitView]
    registered_at: datetime
    saved_at: datetime
    visibility: str
    registration_id: UUID | None
    link_count: int


class Detail(Summary):
    links: list[LinkedDocument]
    markdown: str


class DocumentRead(Detail):
    """Web detail only. The agent read contract remains unchanged."""

    first_registered_at: datetime
    latest_revision_number: int


class History(BaseModel):
    items: list[Detail]
    next_cursor: str | None


class ReviewItem(AuthorSource):
    original_author: OriginalAuthor | None
    type: DocumentType | None = Field(
        description="사용자가 선택한 유형. 미선택 시 null"
    )
    mcp_client_name: str | None = None
    agent: Agent
    candidate_id: UUID
    title: str
    status: str
    version: int
    max_pending_links: int = Field(description="등록 대기 수정본 중 가장 많은 링크 수")
    probabilities: dict[str, float] | None
    decision_status: DecisionStatus = Field(description=DECISION_DESCRIPTION)
    decision_truncated: bool | None = Field(
        description="분류 시 입력 크기 제한으로 본문을 잘랐는지 여부. 분류 결과가 없으면 null"
    )
    decision_choice: DocumentType | None = Field(description=CHOICE_DESCRIPTION)
    decision_warning: DecisionWarning | None = Field(description=WARNING_DESCRIPTION)
    is_revision: bool


class SubmissionView(AuthorSource):
    mcp_client_name: str | None = Field(
        description="원 제출에 사용한 MCP 클라이언트 이름. 웹 수정 후에도 유지되며 MCP가 아니거나 이름이 없으면 null"
    )
    submission_id: UUID
    repository_id: UUID
    repository_name: str
    title: str
    agent: Agent
    commits: list[CommitView]
    submitted_at: datetime
    candidates: list[ReviewItem]
    candidate_count: int


class Submissions(BaseModel):
    items: list[SubmissionView]


class Overview(BaseModel):
    start_revision: Detail | None
    recent_documents: list[Summary]
    submissions: list[SubmissionView]
    daily_revisions: dict[date, int]


class Usage(BaseModel):
    used: int
    limit: int
    period_start: datetime


class SharedReadError(BaseModel):
    code: Literal["shared_read_limit_exceeded"] = "shared_read_limit_exceeded"
    message: str = "Weekly shared document search limit exceeded"
    limit: int
    used: int
    reset_at: datetime = Field(description="다음 월요일 00:00 KST")


class SharedReadResponse(BaseModel):
    error: SharedReadError


class Activity(BaseModel):
    daily: dict[date, int]
    today_created: int
    daily_max: int
    longest_streak: int
    current_streak: int


class StorageBreakdown(BaseModel):
    current: int = Field(description="현재 문서")
    history: int = Field(description="과거 수정 이력")
    inbox: int = Field(description="검토함 후보")
    restorable: int = Field(description="복원 대기 문서와 삭제된 저장소의 모든 수정본")


class StorageUsage(BaseModel):
    used_bytes: int = Field(description="내역 네 항목의 합계")
    limit_bytes: int = Field(
        description="무료 100 MB, 개인 구독 5,000 MB (1 MB = 1,000,000 B)"
    )
    breakdown: StorageBreakdown
    deleted_documents: int = Field(description="남아 있는 저장소의 복원 대기 문서 수")
    deleted_repositories: int = Field(description="아직 지워지지 않은 삭제된 저장소 수")
    record_estimate_bytes: int = Field(description="기록 한 개당 예상 바이트")


class DocumentUsage(BaseModel):
    count: int = Field(description="보유한 정식 문서 수")
    limit: int = Field(description="출시 예정 무료 요금제의 문서 수 한도")


class Dashboard(BaseModel):
    repository_count: int
    documents: DocumentUsage
    storage: StorageUsage = Field(
        description="모든 수정본의 제목·본문 UTF-8 바이트. 수정본마다 최소 1,000 B로 셉니다."
    )
    agent_reads: Usage = Field(
        description="타인 저장소 에이전트 검색 주 20회, 월요일 00:00 KST 초기화. 본문 조회 미차감"
    )
    submissions: list[SubmissionView]
    recent_documents: list[Summary]
    activity: Activity


class Snippet(Summary):
    snippet: str


class Backlinks(BaseModel):
    items: list[Snippet]


class Match(Snippet):
    highlight: str


class Results(BaseModel):
    items: list[Match]
    count: int


class Edge(BaseModel):
    source: UUID
    target: UUID


class Graph(BaseModel):
    nodes: list[Summary]
    edges: list[Edge]
    document_count: int
    link_count: int
    incoming: list[Edge]
    outgoing: list[Edge]


class AddedLink(BaseModel):
    document_id: UUID
    title: str
    type: str


class BatchDocument(AddedLink):
    revision_id: UUID
    is_new: bool


class RegistrationSummary(BaseModel):
    documents: list[BatchDocument]
    registration_id: UUID
    candidate_count: int
    submission_count: int
    new_documents: int
    revisions: int


class Event(Summary):
    added_links: list[AddedLink]
    batch: RegistrationSummary | None
    event: str
    date: date
    event_id: str


class Timeline(BaseModel):
    items: list[Event]
    next_cursor: str | None
    counts_30d: dict[str, int]
    agents_30d: dict[str, int] = Field(
        description="저장 시각 기준 최근 30일 생성·수정 횟수. 출처가 있으면 우선하고, 없으면 agent가 unknown인 수정본 중 MCP 클라이언트 이름이 있으면 mcp, 없으면 unknown으로 집계"
    )


class Client(BaseModel):
    app_key: AppKey | None = None
    verified: bool = False
    created_at: datetime = Field(
        description="연결 권한 최초 발급 시각. 갱신 시 유지됩니다."
    )
    renewable: bool
    expires_at: datetime
    id: UUID
    name: str
    client_kind: str
    repository_id: UUID | None
    repository_scope: Literal["account", "repository", "selected"]
    repository_ids: list[UUID]
    quick_record_repository_id: UUID | None = None
    scopes: list[str]
    last_record_at: datetime | None
    last_read_at: datetime | None
    read_count: int


class Connections(BaseModel):
    mcp_server_url: str | None
    github_login: str | None
    clients: list[Client]
    guides: list[dict[str, str | None]]


class GithubCommit(BaseModel):
    repository_full_name: str
    commit_id: str
    short_id: str
    title: str
    date: datetime
    documents: list[Summary]


class GithubBinding(BaseModel):
    full_name: str
    branch: str
    synced_at: datetime


class GithubStatus(BaseModel):
    repositories: list[GithubBinding]
    commits: list[GithubCommit]


class GithubSync(BaseModel):
    synced_at: datetime


class SyncStatus(BaseModel):
    reason: Literal["discarded"] | None = None
    document_id: UUID
    state: Literal["missing", "deleted", "registered", "pending", "discarded"]
    head_id: UUID | None = None
    registered_head_id: UUID | None = None


class BundleReceipt(BaseModel):
    submission_id: UUID
    candidate_ids: dict[str, UUID]
    state: Literal["pending"]
