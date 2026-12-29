const names = {
  claude: "Claude", codex: "Codex", antigravity: "Antigravity",
  "grok-bot": "Grok Bot / Cursor", muse: "Muse", "muse-code": "Muse Code",
};

export type AppKey = keyof typeof names;
export type McpIdentity = { name: string; key: AppKey | null };
export type McpFields = {
  mcp_client_name?: string | null;
  mcp_verified?: boolean;
  mcp_app_key?: string | null;
};

export function mcpIdentity(name: string, verified?: boolean, key?: string | null): McpIdentity {
  if (verified === true && key && Object.hasOwn(names, key)) {
    const id = key as AppKey;
    return { name: names[id], key: id };
  }
  return { name: name.replace(/[\u202a-\u202e\u2066-\u2069]/g, "").trim(), key: null };
}

export function mcpAuthor(data: McpFields) {
  return data.mcp_client_name?.trim() || data.mcp_app_key
    ? mcpIdentity(data.mcp_client_name ?? "", data.mcp_verified, data.mcp_app_key)
    : null;
}
