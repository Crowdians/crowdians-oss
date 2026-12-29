// These labels are the only tool referrals the guest landing chart accepts.
// Old Codex links have no language marker and must not be counted as English.
const tools = [
  { slug: "decision-log-template", content: null, source: "decision_log" },
  { slug: "claude-code-history-viewer", content: null, source: "claude_code" },
  { slug: "codex-history-viewer", content: "en", source: "codex_en" },
  { slug: "codex-history-viewer", content: "ja", source: "codex_ja" },
  { slug: "codex-history-viewer", content: null, source: "codex" },
] as const;

export function freeToolSource(search: string) {
  const params = new URLSearchParams(search);
  if (params.get("utm_campaign") !== "free_tools" || params.get("utm_medium") !== "referral") return;
  if (["utm_campaign", "utm_medium", "utm_source", "utm_content"].some(key => params.getAll(key).length > 1)) return;
  const slug = params.get("utm_source");
  const content = params.get("utm_content");
  return tools.find(tool => tool.slug === slug && tool.content === content)?.source;
}

export function isVisitSource(event: string, source: unknown) {
  if (source === "direct" || source === "internal" || source === "external") return true;
  return event === "landing_viewed" && tools.some(tool => tool.source === source);
}
