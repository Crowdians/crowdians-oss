import { createRepositoryApi } from "./http-api";
import type { RepositorySummary } from "@/features/repositories/model/types";
import type { ConnectedClient, Overview, PanelDocument, TimelineEvent } from "./model/types";

// 모든 호출은 같은 출처 BFF(/api/*)를 거친다.
export interface RepositoryApi {
  get(repositoryId: string): Promise<RepositorySummary>;
  getOverview(repositoryId: string): Promise<Overview>;
  getTimeline(repositoryId: string, query: { limit: number }): Promise<TimelineEvent[]>;
  listDocuments(repositoryId: string, agent?: string): Promise<PanelDocument[]>;
  listConnectedClients(): Promise<ConnectedClient[]>;
}

export const repositoryApi: RepositoryApi = createRepositoryApi();
