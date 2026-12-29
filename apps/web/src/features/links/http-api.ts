import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { browserClient } from "@/lib/http/client";
import type { LinksApi } from "./api";
import type { DocumentType } from "@/features/home/model/types";

type MatchDto = { document_id: string; title: string; type: DocumentType; short_id: string; repository_name: string; revision_id: string; revision_number: number };
type RevisionDto = AuthorDto & { revision_id: string; revision_number: number; registered_at: string };

export function createLinksApi(): LinksApi {
  return {
    async searchDocuments({ q }) {
      const { data } = await browserClient.get<{ items: MatchDto[] }>("/search", { params: { q } });
      return data.items.map((m) => ({ documentId: m.document_id, title: m.title, type: m.type, shortId: m.short_id, repositoryName: m.repository_name, revisionId: m.revision_id, revisionNumber: m.revision_number }));
    },
    async listRevisions(documentId) {
      const { data } = await browserClient.get<{ items: RevisionDto[] }>(`/documents/${documentId}/revisions`);
      return data.items.map((r) => ({ ...readAuthor(r), revisionId: r.revision_id, number: r.revision_number, registeredAt: r.registered_at }));
    },
  };
}
