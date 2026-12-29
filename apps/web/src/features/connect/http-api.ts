import { mcpIdentity } from "@/lib/mcp-identity";
import { loopbackCallback, mcpCallback, type Decision, type ClientRequest, permissions, type Scope } from "./model/consent";
import { browserClient } from "@/lib/http/client";
import type { ConnectApi } from "./api";

type ConnectionsDto = {
  mcp_server_url: string | null; github_login: string | null;
  clients: { id: string; name: string; verified?: boolean; app_key?: string | null; client_kind: string; repository_id: string | null; repository_scope: "account" | "selected" | "repository"; repository_ids: string[]; quick_record_repository_id?: string | null; scopes: Scope[]; renewable: boolean; created_at: string; expires_at: string; last_record_at: string | null; last_read_at: string | null; read_count: number }[];
};
type StatusDto = {
  repositories: { full_name: string; branch: string; synced_at: string }[];
  commits: { commit_id: string; short_id: string; title: string; date: string; repository_full_name: string; documents: { document_id: string; title: string }[] }[];
};

type ConsentDto = {
  request_id: string; client_kind: string; client_name: string; client_id?: string; callback_host?: string; callback_uri?: string; verified?: boolean; app_key?: string | null;
  repository_scope: ClientRequest["repositoryScope"]; repository_id: string | null; target_repository_id?: string | null;
  scopes: Scope[]; default_scopes?: Scope[]; expires_at: string;
};

function consent(data: ConsentDto) {
  if (data.repository_scope !== "account" && data.repository_scope !== "repository") throw new Error("Invalid access");
  if (data.repository_scope === "account" && data.repository_id) throw new Error("Unexpected repository");
  return {
    requestId: data.request_id,
    client: {
      kind: data.client_kind, name: data.client_name, id: data.client_id, defaultScopes: data.default_scopes,
      callbackHost: data.callback_host, callbackUri: data.callback_uri,
      identity: data.client_kind === "mcp" ? mcpIdentity(data.client_name, data.verified, data.app_key) : undefined,
    },
    repositoryScope: data.repository_scope, repositoryId: data.repository_id,
    targetRepositoryId: data.target_repository_id ?? null, expiresAt: data.expires_at,
    scopes: data.scopes.filter((scope) => Object.hasOwn(permissions, scope)),
  };
}

function decisionBody(requestId: string, choice: Decision) {
  return { request_id: requestId, ...choice };
}

export function createConnectApi(): ConnectApi {
  return {
    async lookupMcp(requestId) {
      const { data } = await browserClient.post<ConsentDto>("/mcp/lookup", { request_id: requestId });
      if (data.client_kind !== "mcp" || data.request_id !== requestId || !data.callback_host) throw new Error("Invalid consent");
      return consent(data);
    },
    async decideMcp(request, choice) {
      const { data } = await browserClient.post<{ redirect_uri: string }>("/mcp/decision", decisionBody(request.requestId, choice));
      return mcpCallback(data.redirect_uri, request.client, choice.decision);
    },
    async lookupMcpDevice(code) {
      const { data } = await browserClient.post<ConsentDto>("/mcp/device/lookup", { user_code: code });
      if (data.client_kind !== "mcp" || data.callback_uri || data.callback_host || data.verified) throw new Error("Invalid device consent");
      return consent(data);
    },
    async decideMcpDevice(requestId, choice) {
      await browserClient.post("/mcp/device/decision", decisionBody(requestId, choice));
    },
    async lookupLoopback(requestId) {
      const { data } = await browserClient.post<ConsentDto>("/cli/loopback/lookup", { request_id: requestId });
      if (data.client_kind !== "cli" || data.request_id !== requestId) throw new Error("Invalid consent");
      return consent(data);
    },
    async decideLoopback(requestId, choice) {
      const { data } = await browserClient.post<{ redirect_uri: string }>("/cli/loopback/decision", decisionBody(requestId, choice));
      return loopbackCallback(data.redirect_uri, choice.decision);
    },
    async lookupDevice(code) {
      const { data } = await browserClient.post<ConsentDto>("/cli/device/lookup", { user_code: code });
      return consent(data);
    },
    async decideDevice(requestId, choice) {
      await browserClient.post("/cli/device/decision", decisionBody(requestId, choice));
    },
    async getConnections(signal) {
      const { data } = await browserClient.get<ConnectionsDto>("/connections", { signal });
      return {
        mcpServerUrl: data.mcp_server_url, githubLogin: data.github_login,
        clients: data.clients.map((c) => ({ id: c.id, name: c.name, identity: c.client_kind === "mcp" ? mcpIdentity(c.name, c.verified, c.app_key) : undefined, kind: c.client_kind, repositoryId: c.repository_id,
          repositoryScope: c.repository_scope, repositoryIds: c.repository_ids ?? [],
          quickRecordRepositoryId: c.quick_record_repository_id,
          scopes: c.scopes.filter(scope => Object.hasOwn(permissions, scope)), renewable: c.renewable, createdAt: c.created_at, expiresAt: c.expires_at, lastRecordAt: c.last_record_at, lastReadAt: c.last_read_at, readCount: c.read_count })),
      };
    },
    async updateClient(grantId, settings) {
      await browserClient.patch(`/connections/clients/${grantId}`, settings);
    },
    async revokeClient(grantId) {
      await browserClient.delete(`/connections/clients/${grantId}`);
    },
    async listGithubRepositories() {
      const { data } = await browserClient.get<{ full_name: string; default_branch: string }[]>("/connections/github/repositories");
      return data.map((r) => ({ fullName: r.full_name, defaultBranch: r.default_branch }));
    },
    async getGithubStatus(repositoryId) {
      const { data } = await browserClient.get<StatusDto>(`/connections/github/repositories/${repositoryId}`);
      return {
        repositories: data.repositories.map((r) => ({ fullName: r.full_name, branch: r.branch, syncedAt: r.synced_at })),
        commits: data.commits.map((c) => ({ commitId: c.commit_id, shortId: c.short_id, title: c.title, date: c.date, repositoryFullName: c.repository_full_name, documents: c.documents.map((d) => ({ documentId: d.document_id, title: d.title })) })),
      };
    },
    async linkGithubRepository(repositoryId, { fullName, branch }) {
      await browserClient.put(`/connections/github/repositories/${repositoryId}`, { full_name: fullName, branch });
    },
    async unlinkGithubRepository(repositoryId, fullName) {
      await browserClient.delete(`/connections/github/repositories/${repositoryId}`, { params: { full_name: fullName } });
    },
  };
}
