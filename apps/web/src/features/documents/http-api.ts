import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { commitPatch, toCommit, type CommitDto } from "@/features/commits/model";
import { AppError } from "@/lib/http/app-error";
import { browserClient } from "@/lib/http/client";
import type { DocumentsApi } from "./api";
import type { Backlink, DocumentType, LinkedDocument } from "./model/types";

type LinkDto = {
  target_document_id: string; target_revision_id: string | null; title: string | null; type: DocumentType | null; short_id: string;
  kind: "registered" | "same_submission" | "missing"; revision_number: number | null; repository_name: string | null;
};
type DetailDto = AuthorDto & {
  document_id: string; repository_id: string; repository_name: string; short_id: string; revision_id: string; revision_number: number;
  title: string; type: DocumentType; markdown: string; commits: CommitDto[]; saved_at: string; registered_at: string;
  first_registered_at?: string; latest_revision_number?: number;
  visibility: "private" | "public"; links: LinkDto[];
};
type ListDto = {
  items: (Pick<DetailDto, "document_id" | "repository_name" | "title" | "type" | keyof AuthorDto | "registered_at"> & { link_count: number })[];
  count: number;
  next_cursor: string | null;
};
type BacklinkDto = { document_id: string; title: string; type: DocumentType; short_id: string; snippet: string };

const toLink = (l: LinkDto): LinkedDocument => ({
  targetDocumentId: l.target_document_id, targetRevisionId: l.target_revision_id, title: l.title, type: l.type, shortId: l.short_id,
  kind: l.kind, revisionNumber: l.revision_number, repositoryName: l.repository_name,
});

const ifMatch = (version: string) => ({ headers: { "If-Match": `"${version}"` } });

export function createDocumentsApi(): DocumentsApi {
  return {
    async list({ repositoryId, sort, order, type, agent }, cursor) {
      const { data } = await browserClient.get<ListDto>("/documents", {
        params: { repository_id: repositoryId, sort, order, type: type || undefined, agent: agent || undefined, limit: 30, cursor },
      });
      return {
        count: data.count,
        nextCursor: data.next_cursor,
        items: data.items.map((item) => ({
          documentId: item.document_id, repositoryName: item.repository_name, title: item.title,
          type: item.type, ...readAuthor(item), registeredAt: item.registered_at, linkCount: item.link_count,
        })),
      };
    },
    async get(documentId, revisionId) {
      if (revisionId != null && !/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(revisionId)) {
        throw new AppError(404, "not_found", "Invalid revision ID");
      }
      const path = revisionId == null ? `/documents/${documentId}` : `/documents/${documentId}/revisions/${encodeURIComponent(revisionId)}`;
      const { data: d } = await browserClient.get<DetailDto>(path);
      return {
        documentId: d.document_id, repositoryId: d.repository_id, repositoryName: d.repository_name, shortId: d.short_id, revisionId: d.revision_id,
        revisionNumber: d.revision_number, title: d.title, type: d.type, markdown: d.markdown, ...readAuthor(d), commits: d.commits.map(toCommit),
        savedAt: d.saved_at, registeredAt: d.registered_at, firstRegisteredAt: d.first_registered_at,
        latestRevisionNumber: d.latest_revision_number, visibility: d.visibility, links: d.links.map(toLink),
      };
    },
    async backlinks(documentId) {
      const { data } = await browserClient.get<{ items: BacklinkDto[] }>(`/documents/${documentId}/backlinks`);
      return data.items.map((b): Backlink => ({ documentId: b.document_id, title: b.title, type: b.type, shortId: b.short_id, snippet: b.snippet }));
    },
    async create(repositoryId, input) {
      const { data } = await browserClient.post<{ document_id: string }>(`/repositories/${repositoryId}/documents`, {
        title: input.title, markdown: input.markdown, type: input.type, links: input.links.map((l) => ({ target_document_id: l.targetDocumentId, target_revision_id: l.targetRevisionId })),
      });
      return { documentId: data.document_id };
    },
    async update(documentId, headRevisionId, edit) {
      await browserClient.patch(
        `/documents/${documentId}`,
        {
          ...commitPatch(edit.commits),
          ...("title" in edit && {
            title: edit.title, markdown: edit.markdown, type: edit.type,
            ...(edit.links && { links: edit.links.map((l) => ({ target_document_id: l.targetDocumentId, target_revision_id: l.targetRevisionId })) }),
          }),
        },
        ifMatch(headRevisionId),
      );
    },
    async remove(documentId, headRevisionId) {
      await browserClient.delete(`/documents/${documentId}`, ifMatch(headRevisionId));
    },
    async deleted(repositoryId) {
      const { data } = await browserClient.get<{ document_id: string; title: string; deleted_at: string; expires_at: string }[]>(
        `/repositories/${repositoryId}/deleted-documents`,
      );
      return data.map(d => ({ documentId: d.document_id, title: d.title, deletedAt: d.deleted_at, expiresAt: d.expires_at }));
    },
    async restore(repositoryId, document) {
      await browserClient.post(`/repositories/${repositoryId}/deleted-documents/${document.documentId}/restore`, undefined, ifMatch(document.deletedAt));
    },
    async purge(repositoryId, document) {
      await browserClient.delete(`/repositories/${repositoryId}/deleted-documents/${document.documentId}`, ifMatch(document.deletedAt));
    },
    async previewPurgeAll() {
      const { data, headers } = await browserClient.get<{
        deleted_documents: number; deleted_repositories: number; restorable_bytes: number;
      }>("/users/me/deleted-content");
      const etag = headers.etag;
      if (typeof etag !== "string" || !/^"[^"]+"$/.test(etag)) {
        throw new AppError(502, "missing_purge_version", "Missing deletion preview version");
      }
      return {
        deletedDocuments: data.deleted_documents,
        deletedRepositories: data.deleted_repositories,
        restorableBytes: data.restorable_bytes,
        etag,
      };
    },
    async purgeAll(etag) {
      await browserClient.delete("/users/me/deleted-content", { headers: { "If-Match": etag } });
    },
  };
}
