import { createInboxApi } from "./http-api";
import type { BatchResult, BatchScope, CandidateDetail, CandidateEdit, InboxSubmission, ReviewStatus } from "./model/types";

// 모든 호출은 같은 출처 BFF(/api/*)를 거친다. 후보 쓰기는 If-Match(후보 버전)가 필요하다.
export interface InboxApi {
  /** repositoryId를 생략하면 모든 저장소의 검토 대기 제출을 돌려준다. */
  listSubmissions(repositoryId?: string): Promise<InboxSubmission[]>;
  getSubmission(submissionId: string, signal?: AbortSignal): Promise<InboxSubmission>;
  getCandidate(candidateId: string): Promise<CandidateDetail>;
  saveCandidate(candidateId: string, version: number, edit: CandidateEdit): Promise<CandidateDetail>;
  registerCandidate(candidateId: string, version: number): Promise<{ documentId: string; excludedLinks: number }>;
  discardCandidate(candidateId: string, version: number): Promise<void>;
  setReviewState(candidateId: string, version: number, status: ReviewStatus): Promise<void>;
  /** 추천 유형·링크대로 여러 후보를 한 번에 등록한다. */
  registerBatch(scope: BatchScope, versions: Record<string, number>): Promise<BatchResult>;
}

export const inboxApi: InboxApi = createInboxApi();
