import type { Authorship } from "@/lib/authorship";
import type { DocumentType } from "@/features/home/model/types";

export type { DocumentType };

export type DecisionStatus = "pending" | "done" | "failed" | "none";
/** 유형별 확률(0~1). 서비스 모델이 계산하지 않은 경우에는 비어 있다. */
export type Probabilities = Partial<Record<DocumentType, number>>;
/** 서버가 고른 추천 유형. uncertain이면 확률이 낮거나 비슷한 유형이 있어 등록하기 전에 확인이 필요하다. */
export type Suggestion = { type: DocumentType; uncertain: boolean };

import type { CommitView } from "@/features/commits/model";
export type { CommitView };

export type ReviewStatus = "reviewing" | "waiting";

export type InboxCandidate = Authorship & {
  /** 이전 대기 수정본까지 포함한 최대 링크 수. */
  maxPendingLinks?: number;
  type: DocumentType | null;
  candidateId: string;
  title: string;
  status: ReviewStatus;
  /** If-Match에 쓰는 낙관적 잠금 버전. */
  version: number;
  decisionStatus: DecisionStatus;
  probabilities: Probabilities | null;
  suggestion: Suggestion | null;
  /** true면 기존 문서의 새 수정본, false면 새 문서. */
  isRevision: boolean;
};

/** 에이전트가 한 번에 제출한 후보 묶음. */
export type InboxSubmission = Authorship & {
  submissionId: string;
  repositoryId: string;
  repositoryName: string;
  title: string;
  commits: CommitView[];
  submittedAt: string;
  candidateCount: number;
  candidates: InboxCandidate[];
};

/**
 * 후보가 참고한 문서 한 건(API LinkedDocument).
 * registered: 정식 문서, same_submission: 같은 제출의 후보, missing: 대상을 찾을 수 없음.
 */
export type LinkKind = "registered" | "same_submission" | "missing";

export type CandidateLink = {
  targetDocumentId: string;
  /** 참고한 수정본. null이면 "수정본 미확인". */
  targetRevisionId: string | null;
  title: string | null;
  type: DocumentType | null;
  shortId: string;
  kind: LinkKind;
  revisionNumber: number | null;
  repositoryName: string | null;
};

export type CandidateDetail = Authorship & {
  lastEditor?: Authorship;
  candidateId: string;
  title: string;
  markdown: string;
  /** 사용자가 선택한 유형. 아직 고르지 않았으면 null. */
  type: DocumentType | null;
  decisionStatus: DecisionStatus;
  probabilities: Probabilities | null;
  suggestion: Suggestion | null;
  links: CandidateLink[];
  commits: CommitView[];
  submissionId: string | null;
  isRevision: boolean;
  status: ReviewStatus;
  version: number;
};

export type CandidateEdit = { originProvider?: Authorship["originProvider"]; type?: DocumentType; commits?: CommitView[]; title?: string; markdown?: string; links?: CandidateLink[] };

export type BatchScope = { submissionId?: string; repositoryId?: string; confirmedLinkCounts?: Record<string, number> };
export type BatchResult = {
  registrationId: string;
  newDocuments: number;
  revisions: number;
  repositoryId: string | null;
  documents: { documentId: string; repositoryId: string }[];
};
