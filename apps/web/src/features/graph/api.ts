import { createGraphApi } from "./http-api";
import type { LinkGraph } from "./model/types";

export interface GraphApi {
  /** 저장소의 링크 그래프. type을 주면 그 유형의 문서만 포함한다. */
  get(repositoryId: string, type?: string): Promise<LinkGraph>;
}

export const graphApi: GraphApi = createGraphApi();
