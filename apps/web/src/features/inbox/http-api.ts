import { withCurrentAuthor } from "./model/submission-author";
import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { commitPatch, toCommit, type CommitDto } from "@/features/commits/model";
import type { AxiosResponse } from "axios";
import { browserClient } from "@/lib/http/client";
import type { InboxApi } from "./api";
import type { CandidateDetail, CandidateLink, DecisionStatus, DocumentType, InboxSubmission, Probabilities, ReviewStatus, Suggestion } from "./model/types";

type DecisionDto = {
  original_author?: AuthorDto | null;
  decision_status: DecisionStatus; probabilities: Probabilities | null;
  decision_choice: DocumentType | null; decision_warning: "low" | "tie" | null;
};
type ReviewItemDto = AuthorDto & DecisionDto & { type: DocumentType | null; candidate_id: string; title: string; status: string; version: number; is_revision: boolean; max_pending_links: number };
type SubmissionDto = AuthorDto & {
  submission_id: string; repository_id: string; repository_name: string; title: string; commits: CommitDto[];
  submitted_at: string; candidates: ReviewItemDto[]; candidate_count: number;
};
type LinkDto = {
  target_document_id: string; target_revision_id: string | null; title: string | null; type: DocumentType | null; short_id: string;
  kind: "registered" | "same_submission" | "missing"; revision_number: number | null; repository_name: string | null;
};
type CandidateDto = AuthorDto & DecisionDto & {
  candidate_id: string; title: string; markdown: string; type: DocumentType | null; links: LinkDto[] | null;
  commits: CommitDto[] | null; submission_id: string | null; is_revision: boolean; status: string;
};

function originalAuthor(dto: AuthorDto & DecisionDto) {
  return readAuthor(dto.original_author ? { ...dto.original_author, source: dto.source, origin_provider: dto.origin_provider } : dto);
}

const toStatus = (value: string): ReviewStatus => (value === "reviewing" ? "reviewing" : "waiting");
const toLink = (l: LinkDto): CandidateLink => ({
  targetDocumentId: l.target_document_id, targetRevisionId: l.target_revision_id, title: l.title, type: l.type, shortId: l.short_id,
  kind: l.kind, revisionNumber: l.revision_number, repositoryName: l.repository_name,
});
const toDecision = (dto: DecisionDto): { decisionStatus: DecisionStatus; probabilities: Probabilities | null; suggestion: Suggestion | null } => ({
  decisionStatus: dto.decision_status,
  probabilities: dto.decision_status === "done" ? dto.probabilities : null,
  suggestion: dto.decision_choice ? { type: dto.decision_choice, uncertain: !!dto.decision_warning } : null,
});
const ifMatch = (version: number) => ({ "If-Match": `"${version}"` });
// ETag(따옴표 포함)에서 후보 버전을 읽는다.
const versionOf = (response: AxiosResponse) => Number(String(response.headers.etag ?? "").replaceAll('"', ""));

function toSubmission(dto: SubmissionDto): InboxSubmission {
  return withCurrentAuthor({
    submissionId: dto.submission_id,
    repositoryId: dto.repository_id,
    repositoryName: dto.repository_name,
    title: dto.title,
    ...readAuthor(dto),
    commits: dto.commits.map(toCommit),
    submittedAt: dto.submitted_at,
    candidateCount: dto.candidate_count,
    candidates: dto.candidates.map((c) => ({ ...originalAuthor(c), candidateId: c.candidate_id, type: c.type ?? null, title: c.title, status: toStatus(c.status), version: c.version, ...toDecision(c), isRevision: c.is_revision, maxPendingLinks: c.max_pending_links })),
  });
}

function toCandidate(dto: CandidateDto, version: number): CandidateDetail {
  return {
    candidateId: dto.candidate_id,
    title: dto.title,
    markdown: dto.markdown,
    type: dto.type,
    ...toDecision(dto),
    links: (dto.links ?? []).map(toLink),
    commits: (dto.commits ?? []).map(toCommit),
    ...originalAuthor(dto),
    lastEditor: readAuthor({ ...dto, origin_provider: null }),
    submissionId: dto.submission_id,
    isRevision: dto.is_revision,
    status: toStatus(dto.status),
    version,
  };
}

export function createInboxApi(): InboxApi {
  return {
    async listSubmissions(repositoryId) {
      const { data } = await browserClient.get<{ items: SubmissionDto[] }>("/submissions", { params: repositoryId ? { repository_id: repositoryId } : undefined });
      return data.items.map(toSubmission);
    },
    async getSubmission(submissionId, signal) {
      const { data } = await browserClient.get<SubmissionDto>(`/submissions/${submissionId}`, { signal });
      return toSubmission(data);
    },
    async getCandidate(candidateId) {
      const response = await browserClient.get<CandidateDto>(`/candidates/${candidateId}`);
      return toCandidate(response.data, versionOf(response));
    },
    async saveCandidate(candidateId, version, edit) {
      const response = await browserClient.patch<CandidateDto>(
        `/candidates/${candidateId}`,
        {
          ...commitPatch(edit.commits),
          ...(edit.originProvider !== undefined && { origin_provider: edit.originProvider }),
          ...(edit.type && { type: edit.type }),
          ...(edit.title !== undefined ? { title: edit.title } : {}),
          ...(edit.markdown !== undefined ? { markdown: edit.markdown } : {}),
          ...(edit.links ? { links: edit.links.map((l) => ({ target_document_id: l.targetDocumentId, target_revision_id: l.targetRevisionId })) } : {}),
        },
        { headers: ifMatch(version) },
      );
      return toCandidate(response.data, versionOf(response));
    },
    async registerCandidate(candidateId, version) {
      const { data } = await browserClient.post<{ document_id: string; excluded_links: unknown[] }>(`/candidates/${candidateId}/register`, undefined, { headers: ifMatch(version) });
      return { documentId: data.document_id, excludedLinks: data.excluded_links?.length ?? 0 };
    },
    async discardCandidate(candidateId, version) {
      await browserClient.delete(`/candidates/${candidateId}`, { headers: ifMatch(version) });
    },
    async setReviewState(candidateId, version, status) {
      await browserClient.post(`/candidates/${candidateId}/review-state`, undefined, { params: { status }, headers: ifMatch(version) });
    },
    async registerBatch(scope, versions) {
      // Filtered reviews register each submission in a separate request.
      const confirmations = Object.entries(scope.confirmedLinkCounts ?? {}).filter(([id]) => Object.hasOwn(versions, id));
      const { data } = await browserClient.post<{
        registration_id: string; new_documents: number; revisions: number;
        repository_id: string | null; documents: { document_id: string; repository_id: string }[];
      }>("/registrations", {
        ...(scope.submissionId ? { submission_id: scope.submissionId } : {}),
        ...(scope.repositoryId ? { repository_id: scope.repositoryId } : {}),
        ...(confirmations.length > 0 && { confirmed_link_counts: Object.fromEntries(confirmations) }),
        versions,
      });
      return {
        registrationId: data.registration_id, newDocuments: data.new_documents, revisions: data.revisions,
        repositoryId: data.repository_id,
        documents: data.documents.map(d => ({ documentId: d.document_id, repositoryId: d.repository_id })),
      };
    },
  };
}
