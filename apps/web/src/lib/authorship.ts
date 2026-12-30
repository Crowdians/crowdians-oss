import { mcpAuthor, type McpFields, type McpIdentity } from "./mcp-identity";

export const originProviders = ["claude", "codex", "chatgpt", "gemini", "cursor", "antigravity", "human", "unknown"] as const;
export type OriginProvider = typeof originProviders[number];

export type Authorship = {
  originProvider?: OriginProvider | null;
  agent: string | null;
  source?: "cli" | "mcp" | null;
  mcpClient?: McpIdentity | null;
};

export type AuthorDto = Pick<Authorship, "agent" | "source"> & McpFields & { origin_provider?: OriginProvider | null };

export function readAuthor(data: AuthorDto): Authorship {
  return { agent: data.agent, originProvider: data.origin_provider, source: data.source, mcpClient: mcpAuthor(data) };
}
