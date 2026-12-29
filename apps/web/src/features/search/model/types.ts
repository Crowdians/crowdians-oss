import type { Authorship } from "@/lib/authorship";
import type { AuthorFilterValue } from "@/components/ui/Author/Author";
import type { DocumentType } from "@/features/home/model/types";

export type SearchFilters = { agent: AuthorFilterValue; q: string; repositoryId: string; type: DocumentType | ""; includeRevisions: boolean };
export type SearchHit = Authorship & {
  documentId: string; repositoryName: string; shortId: string; revisionId: string; revisionNumber: number; title: string; type: DocumentType;
  linkCount: number; registeredAt: string; snippet: string; highlight: string;
};
export type SearchResults = { items: SearchHit[]; count: number };
