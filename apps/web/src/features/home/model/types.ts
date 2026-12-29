import type { Authorship } from "@/lib/authorship";
export type DocumentType = "problem" | "question" | "evidence" | "proposal" | "decision" | "result";

export type CommitRef = { shortId: string };

export type ReviewCandidate = {
  candidateId: string; version: number; type: DocumentType | null;
  probabilities: Partial<Record<DocumentType, number>> | null;
};

/** 에이전트가 한 번에 제출한 후보 묶음. */
export type ReviewSubmission = Authorship & {
  submissionId: string;
  repositoryId: string;
  repositoryName: string;
  title: string;
  commits: CommitRef[];
  submittedAt: string;
  candidateCount: number;
  candidates: ReviewCandidate[];
};

export type RecentDocument = Authorship & {
  documentId: string;
  repositoryName: string;
  shortId: string;
  title: string;
  type: DocumentType;
  linkCount: number;
  registeredAt: string;
};

export type Activity = {
  /** UTC 저장일(YYYY-MM-DD)별 정식 수정본 수. 최근 12개월. */
  daily: Record<string, number>;
  todayCreated: number;
  dailyMax: number;
  longestStreak: number;
  currentStreak: number;
};

export type Home = {
  repositoryCount: number;
  documents: { count: number; limit: number };
  storage: {
    usedBytes: number;
    limitBytes: number;
    recordEstimateBytes: number;
    breakdown: Record<"current" | "history" | "inbox" | "restorable", number>;
    deletedDocuments: number;
    deletedRepositories: number;
  };
  agentReads: { used: number; limit: number };
  submissions: ReviewSubmission[];
  recentDocuments: RecentDocument[];
  activity: Activity;
};
