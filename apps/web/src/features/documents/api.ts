import { createDocumentsApi } from "./http-api";
import type { Backlink, DeletedDocument, DocumentDetail, DocumentEdit, DocumentPatch, DocumentFilters, DocumentPage, PurgePreview } from "./model/types";

// 모든 호출은 같은 출처 BFF(/api/*)를 거친다. 수정·삭제는 head 수정본 ID를 If-Match로 보낸다.
export interface DocumentsApi {
  list(filters: DocumentFilters, cursor?: string): Promise<DocumentPage>;
  get(documentId: string, revisionId?: string | null): Promise<DocumentDetail>;
  backlinks(documentId: string): Promise<Backlink[]>;
  /** 새 문서를 만들어 첫 수정본으로 저장한다. 만들어진 문서 ID를 돌려준다. */
  create(repositoryId: string, input: DocumentEdit): Promise<{ documentId: string }>;
  /** 제목·본문·링크를 바꿔 새 수정본으로 저장한다. 바뀐 게 없으면 새 수정본을 만들지 않는다. */
  update(documentId: string, headRevisionId: string, edit: DocumentPatch): Promise<void>;
  /** 등록된 문서를 삭제한다. */
  remove(documentId: string, headRevisionId: string): Promise<void>;
  deleted(repositoryId: string): Promise<DeletedDocument[]>;
  restore(repositoryId: string, document: DeletedDocument): Promise<void>;
  /** 삭제된 문서를 모든 수정본과 함께 즉시 지운다. 되돌릴 수 없다. */
  purge(repositoryId: string, document: DeletedDocument): Promise<void>;
  previewPurgeAll(): Promise<PurgePreview>;
  /** 확인한 삭제 대상이 그대로일 때만 완전히 지운다. */
  purgeAll(etag: string): Promise<void>;
}

export const documentsApi: DocumentsApi = createDocumentsApi();
