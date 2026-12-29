import { createSearchApi } from "./http-api";
import type { SearchFilters, SearchResults } from "./model/types";

export interface SearchApi {
  /** 소유한 모든 저장소의 제목·본문을 한 번에 검색한다. */
  search(filters: SearchFilters): Promise<SearchResults>;
}

export const searchApi: SearchApi = createSearchApi();
