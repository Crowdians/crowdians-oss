import { browserClient } from "@/lib/http/client";
import type { RepositoriesApi } from "./api";
import type { RepositorySummary, Visibility } from "./model/types";

type RepositoryDto = {
  id: string; name: string; description: string | null; visibility: Visibility;
  document_count: number; pending_count: number; updated_at: string; start_document_id: string | null;
};

const toSummary = (dto: RepositoryDto): RepositorySummary => ({
  id: dto.id,
  name: dto.name,
  description: dto.description,
  visibility: dto.visibility,
  documentCount: dto.document_count,
  pendingCount: dto.pending_count,
  updatedAt: dto.updated_at,
  startDocumentId: dto.start_document_id,
});

export function createRepositoriesApi(): RepositoriesApi {
  return {
    async list({ q, sort }) {
      // 정렬 기준 이름(name, documents, pending, updated)은 API의 sort 값과 같다.
      const { data } = await browserClient.get<{ items: RepositoryDto[] }>("/repositories", { params: { ...(q ? { q } : {}), sort: sort.key, order: sort.direction } });
      return data.items.map(toSummary);
    },
    async update(repositoryId, input) {
      const { data } = await browserClient.patch<RepositoryDto>(`/repositories/${repositoryId}`, {
        name: input.name, description: input.description || null,
      });
      return toSummary(data);
    },
    async setStartDocument(repositoryId, documentId) {
      await browserClient.put(`/repositories/${repositoryId}/start-document`, { document_id: documentId });
    },
    async remove(repositoryId) {
      await browserClient.delete(`/repositories/${repositoryId}`);
    },
    async create(input) {
      const { data } = await browserClient.post<RepositoryDto>("/repositories", {
        name: input.name,
        description: input.description.trim() === "" ? null : input.description,
        visibility: "private",
      });
      return toSummary(data);
    },
  };
}
