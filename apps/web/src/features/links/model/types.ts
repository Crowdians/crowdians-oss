import type { Authorship } from "@/lib/authorship";
import type { DocumentType } from "@/features/home/model/types";

export type LinkTarget = {
  documentId: string; title: string; type: DocumentType; shortId: string; repositoryName: string;
  /** 검색 결과가 가리키는 최신 정식 수정본. */
  revisionId: string; revisionNumber: number;
};

export type RevisionOption = Authorship & { revisionId: string; number: number; registeredAt: string };
