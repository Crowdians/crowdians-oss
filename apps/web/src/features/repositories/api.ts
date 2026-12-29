import { createRepositoriesApi } from "./http-api";
import type { Sort } from "./model/sort";
import type { NewRepository, RepositorySummary } from "./model/types";

// 모든 호출은 같은 출처 BFF(/api/repositories)를 거친다.
export interface RepositoriesApi {
  /** 이름 검색(q)과 정렬은 서버가 처리한다. */
  list(query: { q: string; sort: Sort }): Promise<RepositorySummary[]>;
  setStartDocument(repositoryId: string, documentId: string | null): Promise<void>;
  remove(repositoryId: string): Promise<void>;
  create(input: NewRepository): Promise<RepositorySummary>;
  update(repositoryId: string, input: NewRepository): Promise<RepositorySummary>;
}

export const repositoriesApi: RepositoriesApi = createRepositoriesApi();
