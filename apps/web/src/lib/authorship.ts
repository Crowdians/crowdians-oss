import { mcpAuthor, type McpFields, type McpIdentity } from "./mcp-identity";

export type Authorship = {
  agent: string | null;
  source?: "cli" | "mcp" | null;
  mcpClient?: McpIdentity | null;
};

export type AuthorDto = Pick<Authorship, "agent" | "source"> & McpFields;

export function readAuthor(data: AuthorDto): Authorship {
  return { agent: data.agent, source: data.source, mcpClient: mcpAuthor(data) };
}
