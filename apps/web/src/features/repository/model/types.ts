import type { Authorship } from "@/lib/authorship";
import type { ConnectedApp } from "@/features/connect/model/types";
import type { DocumentType, ReviewSubmission } from "@/features/home/model/types";
import type { TimelineEvent as EventDetails } from "@/features/timeline/model/types";

export type { DocumentType, ReviewSubmission };

/** 저장소 안의 정식 문서 한 건(최신 정식본 기준). */
export type DocumentSummary = Authorship & {
  documentId: string;
  repositoryId: string;
  repositoryName: string;
  shortId: string;
  shortRevisionId: string;
  title: string;
  type: DocumentType;
  linkCount: number;
  registeredAt: string;
};

export type Overview = {
  startDocument: Pick<DocumentSummary, "documentId" | "title" | "type"> | null;
  recentDocuments: DocumentSummary[];
  submissions: ReviewSubmission[];
};

export type TimelineEvent = DocumentSummary & EventDetails;

/** 왼쪽 문서 패널에 보이는 항목. */
export type PanelDocument = Authorship & { documentId: string; title: string; type: DocumentType };

export type ConnectedClient = ConnectedApp;
