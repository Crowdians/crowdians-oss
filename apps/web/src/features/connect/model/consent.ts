import type { McpIdentity } from "@/lib/mcp-identity";

export const permissions = {
  "documents:read": { title: "문서 조회", help: "등록한 문서를 검색하고 읽어요." },
  "candidates:submit": { title: "후보 제출", help: "검토함에 후보를 보내요. 등록은 웹에서 직접 해요." },
  "repositories:create": { title: "저장소 만들기", help: "이름을 확인한 뒤 비공개 저장소를 만들 수 있어요." },
} as const;

export type Scope = keyof typeof permissions;
export type ClientRequest = {
  requestId: string;
  client: { kind: string; name: string; id?: string; identity?: McpIdentity; callbackHost?: string; callbackUri?: string; defaultScopes?: Scope[] };
  repositoryScope: "account" | "repository";
  repositoryId: string | null;
  /** CLI가 연결하려는 저장소. 접근 범위에 포함해야 승인할 수 있다. */
  targetRepositoryId: string | null;
  scopes: Scope[];
  expiresAt: string;
};
export type Access =
  | { repository_scope: "account" }
  | { repository_scope: "selected"; repository_ids: string[] }
  | { repository_scope: "repository"; repository_id: string };

export type Decision = { decision: "deny" } | ({
  decision: "approve";
  scopes: Scope[];
} & Access);

export function canApprove(access: Access, scopes: Scope[]) {
  if (!scopes.some(s => s === "documents:read" || s === "candidates:submit")) return false;
  if (access.repository_scope === "account") return true;
  if (scopes.includes("repositories:create")) return false;
  if (access.repository_scope === "repository") return Boolean(access.repository_id);
  const ids = access.repository_ids;
  return ids.length > 0 && new Set(ids).size === ids.length;
}

/** 특정 저장소를 연결하는 흐름에서 선택 범위가 그 저장소를 포함하는지 확인한다. 대상이 없으면 제한하지 않는다. */
export function coversRepository(access: Access, repositoryId?: string) {
  return !repositoryId || access.repository_scope !== "selected" || access.repository_ids.includes(repositoryId);
}

export function initialScopes({ scopes, client }: { scopes: Scope[]; client?: ClientRequest["client"] }) {
  const defaults = client?.defaultScopes ?? scopes;
  return scopes.filter(scope =>
    (scope === "documents:read" || scope === "candidates:submit") && defaults.includes(scope)
  );
}

const callbacks = {
  claude: ["crowdians-claude", "https://claude.ai/api/mcp/auth_callback"],
  antigravity: ["https://antigravity.google/oauth/client-metadata.json", "https://antigravity.google/oauth-callback"],
  "grok-bot": ["https://cursor.com/oauth/mcp-client.json", "https://www.cursor.com/agents/mcp/oauth/callback"],
  codex: ["https://chatgpt.com/oauth/codex/client.json", "http://127.0.0.1/callback"],
  muse: ["crowdians-muse", "https://muse.ai/api/hatch/oauth/callback", "https://agent.meta.ai/api/hatch/oauth/callback"],
  "muse-code": ["crowdians-muse-code", "http://127.0.0.1/callback"],
} as const;

// 서버가 반환한 원문을 대조한다. URL 정규화로 다른 경로가 허용되지 않도록 한다.
export function mcpCallback(uri: string, client: ClientRequest["client"], decision: Decision["decision"]) {
  const key = client.identity?.key;
  if (!client.identity || uri.includes("#") || /[\s\\]/.test(uri)) throw new Error("Invalid callback");
  const [id, ...targets] = key ? callbacks[key] : [client.id, client.callbackUri];
  const url = new URL(uri);
  const base = uri.slice(0, uri.indexOf("?"));
  if (!key) {
    const loopback = /^http:\/\/127\.0\.0\.1(?::[1-9][0-9]{0,4})?\//.test(base);
    const sameOrigin = url.protocol === "https:" && client.id && url.origin === new URL(client.id).origin;
    if (!client.id?.startsWith("https://") || !client.callbackUri || (!loopback && !sameOrigin) ||
        url.username || url.password || !/[^/]/.test(url.pathname) ||
        !base.endsWith(url.pathname) || /(?:^|\/)(?:\.|%2e){1,2}(?:\/|$)/i.test(base)) {
      throw new Error("Invalid CIMD callback");
    }
  }
  const matches = key === "codex" || key === "muse-code"
    ? /^http:\/\/127\.0\.0\.1(?::[1-9][0-9]{0,4})?\/callback$/.test(base)
    : targets.some(target => base === target) && (key !== "muse" || base === client.callbackUri);
  const params = url.searchParams;
  const outcome = decision === "approve" ? !!params.get("code") : params.get("error") === "access_denied";
  if (id !== client.id || client.callbackHost !== url.hostname || !matches ||
      params.size !== 3 || !params.get("state") || !params.get("iss") || !outcome) {
    throw new Error("Invalid callback");
  }
  return uri;
}

// CLI가 연 로컬 주소에만 결과를 전달한다. 서버가 반환한 원문을 그대로 대조한다.
export function loopbackCallback(uri: string, decision: Decision["decision"]) {
  const [, port, query] = /^http:\/\/127\.0\.0\.1:([1-9][0-9]{3,4})\/callback\?([^\s\\#]+)$/.exec(uri) ?? [];
  const params = new URLSearchParams(query);
  const outcome = decision === "approve" ? !!params.get("code") : params.get("error") === "access_denied";
  if (!port || Number(port) < 1024 || Number(port) > 65535 || params.size !== 2 || !params.get("state") || !outcome) {
    throw new Error("Invalid callback");
  }
  return uri;
}

export function normalizeCode(input: string) {
  const code = input.trim().toUpperCase().replaceAll("-", "");
  return /^[A-HJ-NP-Z2-9]{8}$/.test(code) ? code.slice(0, 4) + "-" + code.slice(4) : null;
}

export const MCP_DEVICE_STORAGE_KEY = "crowdians:mcp-device-code";
export type McpDeviceEntry = { kind: "mcp-device"; code?: string };

// Only a user code can resume this flow. A link cannot claim a successful result.
export function readMcpDeviceEntry(fragment: string, stored: string | null): McpDeviceEntry {
  const values = new URLSearchParams(fragment.slice(1)).getAll("user_code");
  const raw = fragment ? (values.length === 1 ? values[0] : null) : stored;
  return { kind: "mcp-device", code: normalizeCode(raw ?? "") ?? undefined };
}
