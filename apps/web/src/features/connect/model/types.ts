import type { McpIdentity } from "@/lib/mcp-identity";
import type { Scope } from "./consent";
export type ConnectedApp = {
  id: string; name: string; identity?: McpIdentity; kind: string; repositoryId: string | null;
  repositoryScope: "account" | "repository" | "selected";
  repositoryIds: string[];
  quickRecordRepositoryId?: string | null;
  scopes: Scope[];
  renewable: boolean; createdAt: string; expiresAt: string;
  lastRecordAt: string | null; lastReadAt: string | null; readCount: number;
};
export type ConnectionsInfo = { mcpServerUrl: string | null; githubLogin: string | null; clients: ConnectedApp[] };

export type GithubRepoOption = { fullName: string; defaultBranch: string };
export type GithubLinkedRepo = { fullName: string; branch: string; syncedAt: string };
export type GithubCommitDoc = { documentId: string; title: string };
export type GithubCommit = { commitId: string; shortId: string; title: string; date: string; repositoryFullName: string; documents: GithubCommitDoc[] };
export type GithubStatus = { repositories: GithubLinkedRepo[]; commits: GithubCommit[] };
