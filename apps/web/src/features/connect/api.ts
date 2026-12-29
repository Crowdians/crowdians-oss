import type { ClientRequest, Decision } from "./model/consent";
import { createConnectApi } from "./http-api";
import type { ConnectionsInfo, GithubRepoOption, GithubStatus } from "./model/types";

export type ClientSettings = {
  repository_scope?: "account" | "selected";
  repository_ids?: string[];
  quick_record_repository_id?: string | null;
};

export interface ConnectApi {
  updateClient(grantId: string, settings: ClientSettings): Promise<void>;
  lookupMcp(requestId: string): Promise<ClientRequest>;
  decideMcp(request: ClientRequest, decision: Decision): Promise<string>;
  lookupMcpDevice(code: string): Promise<ClientRequest>;
  decideMcpDevice(requestId: string, decision: Decision): Promise<void>;
  lookupLoopback(requestId: string): Promise<ClientRequest>;
  /** 결정을 저장하고 CLI가 기다리는 로컬 콜백 주소를 돌려준다. */
  decideLoopback(requestId: string, decision: Decision): Promise<string>;
  lookupDevice(code: string): Promise<ClientRequest>;
  decideDevice(requestId: string, decision: Decision): Promise<void>;
  getConnections(signal?: AbortSignal): Promise<ConnectionsInfo>;
  /** 에이전트 연결(grant)을 해제한다. 해제한 토큰은 바로 쓸 수 없다. */
  revokeClient(grantId: string): Promise<void>;
  /** 연결한 GitHub 계정의 저장소 목록(서버가 쿠키의 토큰으로 조회). 토큰이 없거나 만료면 AppError. */
  listGithubRepositories(): Promise<GithubRepoOption[]>;
  getGithubStatus(repositoryId: string): Promise<GithubStatus>;
  linkGithubRepository(repositoryId: string, input: { fullName: string; branch: string }): Promise<void>;
  unlinkGithubRepository(repositoryId: string, fullName: string): Promise<void>;
}

export const connectApi: ConnectApi = createConnectApi();
