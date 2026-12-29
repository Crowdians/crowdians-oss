import { createHomeApi } from "./http-api";
import type { Home } from "./model/types";

// 모든 호출은 같은 출처 BFF(/api/*)를 거친다.
export interface HomeApi {
  getHome(): Promise<Home>;
}

export const homeApi: HomeApi = createHomeApi();
