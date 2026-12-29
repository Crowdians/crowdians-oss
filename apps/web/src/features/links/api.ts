import { createLinksApi } from "./http-api";
import type { LinkTarget, RevisionOption } from "./model/types";

// 링크 추가 대화상자가 쓰는 조회. 모든 호출은 같은 출처 BFF(/api/*)를 거친다.
export interface LinksApi {
  /** 소유한 모든 저장소의 문서를 제목·본문·짧은 ID로 찾는다. q가 비면 최근 문서. */
  searchDocuments(query: { q: string }): Promise<LinkTarget[]>;
  /** 문서의 정식 수정본 목록(최신 먼저). */
  listRevisions(documentId: string): Promise<RevisionOption[]>;
}

export const linksApi: LinksApi = createLinksApi();
