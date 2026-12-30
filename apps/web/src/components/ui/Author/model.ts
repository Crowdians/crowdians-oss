import type { Authorship } from "@/lib/authorship";
import type { McpIdentity } from "@/lib/mcp-identity";
import type { translator } from "@/i18n/messages";

const labels = {
  "claude-code": "Claude Code", codex: "Codex", antigravity: "Antigravity",
  claude: "Claude", chatgpt: "ChatGPT", gemini: "Gemini", cursor: "Cursor",
  mcp: "MCP 앱", human: "직접 작성", unknown: "알 수 없음",
};

export type AuthorKey = keyof typeof labels;
export type AuthorFilterValue = AuthorKey | "";
export const authorKeys = Object.keys(labels) as AuthorKey[];

export function authorFilter(value: string | null): AuthorFilterValue {
  return value && Object.hasOwn(labels, value) ? value as AuthorKey : "";
}

// API의 agent는 MCP 앱도 unknown으로 반환한다. 앱 이름은 번역하지 않는다.
export function authorKey(agent: string | null, client?: McpIdentity | null): AuthorKey | "mixed" {
  if (agent === "mixed" && !client?.name.trim()) return "mixed";
  return client?.name.trim() ? "mcp" : authorFilter(agent) || "unknown";
}

export function displayedAuthor(author: Authorship) {
  return author.originProvider ?? authorKey(author.agent, author.mcpClient);
}

export function authorName(agent: string | null, t: ReturnType<typeof translator>, source?: Authorship["source"]) {
  const key = authorKey(agent);
  if (key === "mixed") return t("여러 작성자");
  if (key === "human") return t(source ? "사용자" : labels.human);
  return key === "unknown" || key === "mcp" ? t(labels[key]) : labels[key];
}

export function authorLabel(agent: string | null, t: ReturnType<typeof translator>, client?: McpIdentity | null, source?: Authorship["source"]) {
  const name = client?.name.trim();
  if (name) return name + (client?.key ? " (MCP)" : " (MCP · " + t("미확인 앱") + ")");
  const label = authorName(agent, t, source);
  return source ? `${label} (${source.toUpperCase()})` : label;
}
