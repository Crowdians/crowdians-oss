import { createTimelineApi } from "./http-api";
import type { TimelineFilters, TimelinePage } from "./model/types";

export interface TimelineApi {
  list(repositoryId: string, filters: TimelineFilters, cursor?: string): Promise<TimelinePage>;
  /** 일괄 등록을 되돌려 후보를 검토함으로 돌려보낸다. 이후 수정이 있으면 409. */
  undoBatch(registrationId: string): Promise<void>;
}

export const timelineApi: TimelineApi = createTimelineApi();
