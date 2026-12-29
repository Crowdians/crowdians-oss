import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { connectApi } from "@/features/connect/api";
import { browserClient } from "@/lib/http/client";
import { toSubmission, type SubmissionDto } from "@/features/home/http-api";
import type { DocumentType } from "@/features/home/model/types";
import type { RepositorySummary, Visibility } from "@/features/repositories/model/types";
import type { RepositoryApi } from "./api";
import { readTimelineEvent, type TimelineEventDto } from "@/features/timeline/http-api";
import type { DocumentSummary, TimelineEvent } from "./model/types";

type SummaryDto = AuthorDto & {
  document_id: string; repository_id: string; repository_name: string; short_id: string; short_revision_id: string; revision_id: string;
  title: string; type: DocumentType; link_count: number; registered_at: string;
};
type RepositoryDto = {
  id: string; name: string; description: string | null; visibility: Visibility;
  document_count: number; pending_count: number; updated_at: string; start_document_id: string | null;
};

const toDocument = (dto: SummaryDto): DocumentSummary => ({
  documentId: dto.document_id,
  repositoryId: dto.repository_id,
  repositoryName: dto.repository_name,
  shortId: dto.short_id,
  shortRevisionId: dto.short_revision_id,
  title: dto.title,
  type: dto.type,
  ...readAuthor(dto),
  linkCount: dto.link_count,
  registeredAt: dto.registered_at,
});

export function createRepositoryApi(): RepositoryApi {
  return {
    async get(repositoryId) {
      const { data: dto } = await browserClient.get<RepositoryDto>(`/repositories/${repositoryId}`);
      const summary: RepositorySummary = {
        id: dto.id, name: dto.name, description: dto.description, visibility: dto.visibility,
        documentCount: dto.document_count, pendingCount: dto.pending_count, updatedAt: dto.updated_at, startDocumentId: dto.start_document_id,
      };
      return summary;
    },
    async getOverview(repositoryId) {
      const { data } = await browserClient.get<{ start_revision: SummaryDto | null; recent_documents: SummaryDto[]; submissions: SubmissionDto[] }>(`/repositories/${repositoryId}/overview`);
      const start = data.start_revision;
      return {
        startDocument: start ? { documentId: start.document_id, title: start.title, type: start.type } : null,
        recentDocuments: data.recent_documents.map(toDocument),
        submissions: data.submissions.map(toSubmission),
      };
    },
    async getTimeline(repositoryId, { limit }) {
      const { data } = await browserClient.get<{ items: (SummaryDto & TimelineEventDto)[] }>(`/repositories/${repositoryId}/timeline`, { params: { limit } });
      return data.items.map((item): TimelineEvent => ({ ...toDocument(item), ...readTimelineEvent(item) }));
    },
    async listDocuments(repositoryId, agent) {
      const { data } = await browserClient.get<{ items: (AuthorDto & { document_id: string; title: string; type: DocumentType })[] }>(`/repositories/${repositoryId}/documents`, { params: { agent: agent || undefined } });
      return data.items.map((d) => ({ ...readAuthor(d), documentId: d.document_id, title: d.title, type: d.type }));
    },
    async listConnectedClients() {
      return (await connectApi.getConnections()).clients;
    },
  };
}
