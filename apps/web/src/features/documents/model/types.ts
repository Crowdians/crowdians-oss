import type { Authorship } from "@/lib/authorship";
import type { CandidateLink, CommitView, DocumentType } from "@/features/inbox/model/types";

export type { CandidateLink as LinkedDocument, CommitView, DocumentType };

/** 문서의 정식 수정본. */
export type DocumentDetail = Authorship & {
  documentId: string;
  repositoryId: string;
  repositoryName: string;
  shortId: string;
  /** 조회한 수정본 ID. 최신본을 편집할 때만 If-Match로 쓴다. */
  revisionId: string;
  revisionNumber: number;
  title: string;
  type: DocumentType;
  markdown: string;
  commits: CommitView[];
  savedAt?: string;
  firstRegisteredAt?: string;
  latestRevisionNumber?: number;
  registeredAt: string;
  visibility: "private" | "public";
  links: CandidateLink[];
};

export type DeletedDocument = { documentId: string; title: string; deletedAt: string; expiresAt: string };

export type PurgePreview = {
  deletedDocuments: number;
  deletedRepositories: number;
  restorableBytes: number;
  etag: string;
};

export type DocumentFilters = {
  repositoryId?: string;
  sort: "title" | "updated";
  order: "asc" | "desc";
  type: DocumentType | "";
  agent: string;
};

export type DocumentPage = {
  items: (Pick<DocumentDetail, "documentId" | "repositoryName" | "title" | "type" | keyof Authorship | "registeredAt"> & { linkCount: number })[];
  count: number;
  nextCursor: string | null;
};

export type Backlink = { documentId: string; title: string; type: DocumentType; shortId: string; snippet: string };

export type DocumentEdit = { commits?: CommitView[]; title: string; markdown: string; type: DocumentType; links: { targetDocumentId: string; targetRevisionId: string | null }[] };
export type DocumentPatch = (Omit<DocumentEdit, "links"> & { links?: DocumentEdit["links"] }) | { commits: CommitView[] };
