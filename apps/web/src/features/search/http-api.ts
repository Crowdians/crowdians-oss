import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { browserClient } from "@/lib/http/client";
import type { DocumentType } from "@/features/home/model/types";
import type { SearchApi } from "./api";

type Dto = {
  items: (AuthorDto & { document_id: string; repository_name: string; short_id: string; revision_id: string; revision_number: number; title: string; type: DocumentType; link_count: number; registered_at: string; snippet: string; highlight: string })[];
  count: number;
};

export function createSearchApi(): SearchApi {
  return {
    async search({ agent, q, repositoryId, type, includeRevisions }) {
      const { data } = await browserClient.get<Dto>("/search", {
        params: { q, agent: agent || undefined, repository_id: repositoryId || undefined, type: type || undefined, include_revisions: includeRevisions || undefined },
      });
      return {
        count: data.count,
        items: data.items.map((i) => ({
          ...readAuthor(i), documentId: i.document_id, repositoryName: i.repository_name, shortId: i.short_id, revisionId: i.revision_id, revisionNumber: i.revision_number, title: i.title, type: i.type,
          linkCount: i.link_count, registeredAt: i.registered_at, snippet: i.snippet, highlight: i.highlight,
        })),
      };
    },
  };
}
