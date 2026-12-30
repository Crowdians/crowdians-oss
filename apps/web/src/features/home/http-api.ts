import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { browserClient } from "@/lib/http/client";
import type { DecisionStatus } from "@/features/inbox/model/types";
import type { HomeApi } from "./api";
import type { DocumentType, Home, ReviewSubmission } from "./model/types";

export type CommitDto = { short_id: string };
type SummaryDto = AuthorDto & { document_id: string; repository_name: string; short_id: string; title: string; type: DocumentType; link_count: number; registered_at: string };
export type SubmissionDto = AuthorDto & {
  submission_id: string; repository_id: string; repository_name: string; title: string; commits: CommitDto[]; submitted_at: string; candidate_count: number;
  candidates: { candidate_id: string; version: number; decision_status: DecisionStatus; type: DocumentType | null; probabilities: Partial<Record<DocumentType, number>> | null }[];
};
type HomeDto = {
  repository_count: number;
  documents?: Home["documents"];
  storage: { used_bytes: number; limit_bytes: number; record_estimate_bytes: number; breakdown: Home["storage"]["breakdown"]; deleted_documents: number; deleted_repositories: number };
  agent_reads: { used: number; limit: number };
  submissions: SubmissionDto[];
  recent_documents: SummaryDto[];
  activity: { daily: Record<string, number>; today_created: number; daily_max: number; longest_streak: number; current_streak: number };
};

export function toSubmission(s: SubmissionDto): ReviewSubmission {
  return {
    submissionId: s.submission_id,
    repositoryId: s.repository_id,
    repositoryName: s.repository_name,
    title: s.title,
    ...readAuthor(s),
    commits: s.commits.map((c) => ({ shortId: c.short_id })),
    submittedAt: s.submitted_at,
    candidateCount: s.candidate_count,
    candidates: s.candidates.map((c) => ({ candidateId: c.candidate_id, version: c.version, type: c.type, probabilities: c.decision_status === "done" ? c.probabilities : null })),
  };
}

export function toHome(dto: HomeDto): Home {
  return {
    repositoryCount: dto.repository_count,
    documents: dto.documents ?? { count: 0, limit: 300 },
    storage: {
      usedBytes: dto.storage.used_bytes,
      limitBytes: dto.storage.limit_bytes,
      recordEstimateBytes: dto.storage.record_estimate_bytes,
      breakdown: dto.storage.breakdown,
      deletedDocuments: dto.storage.deleted_documents,
      deletedRepositories: dto.storage.deleted_repositories,
    },
    agentReads: { used: dto.agent_reads.used, limit: dto.agent_reads.limit },
    submissions: dto.submissions.map(toSubmission),
    recentDocuments: dto.recent_documents.map((d) => ({
      ...readAuthor(d),
      documentId: d.document_id,
      repositoryName: d.repository_name,
      shortId: d.short_id,
      title: d.title,
      type: d.type,
      linkCount: d.link_count,
      registeredAt: d.registered_at,
    })),
    activity: {
      daily: dto.activity.daily,
      todayCreated: dto.activity.today_created,
      dailyMax: dto.activity.daily_max,
      longestStreak: dto.activity.longest_streak,
      currentStreak: dto.activity.current_streak,
    },
  };
}

export function createHomeApi(): HomeApi {
  return {
    async getHome() {
      const { data } = await browserClient.get<HomeDto>("/home");
      return toHome(data);
    },
  };
}
