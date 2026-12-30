import Image from "next/image";

import styles from "./AgentIcon.module.scss";

const ICONS: Record<string, string> = {
  "claude-code": "/assets/agents/claude-code.png",
  codex: "/assets/agents/codex-color.svg",
  antigravity: "/assets/agents/antigravity.svg",
  claude: "/assets/mcp/claude.svg",
  chatgpt: "/assets/agents/openai.svg",
  muse: "/assets/mcp/muse.svg",
  "muse-code": "/assets/mcp/muse.svg",
  pickle: "/assets/mcp/pickle.png",
};

export function brandForName(name: string) {
  const normalized = name.trim().toLowerCase();
  if (normalized === "chatgpt.com") return "chatgpt";
  if (normalized === "claude.ai") return "claude";
  if (["grok bot / cursor", "cursor", "cursor.com", "grok-bot"].includes(normalized)) return "grok-bot";
  if (normalized === "openai codex") return "codex";
  if (normalized === "google antigravity" || normalized === "antigravity.google") return "antigravity";
  if (normalized === "피클") return "pickle";
  if (normalized === "뮤즈") return "muse";
  const key = normalized.replaceAll(" ", "-");
  return Object.hasOwn(ICONS, key) ? key : null;
}

export function AgentIcon({ agent, size = 24, decorative = false }: { agent: string | null; size?: number; decorative?: boolean }) {
  if (agent === "grok-bot" || agent === "cursor") return (
    <span className={styles.mark}>
      <Image className={styles.light} src="/assets/mcp/cursor.svg" alt={decorative ? "" : "Cursor"} width={size} height={size} />
      <Image className={styles.dark} src="/assets/mcp/cursor-dark.svg" alt={decorative ? "" : "Cursor"} width={size} height={size} />
    </span>
  );
  if (agent === "gemini") return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden={decorative} aria-label={decorative ? undefined : "Gemini"}>
      <path fill="#4285f4" d="M12 0C12 6.63 6.63 12 0 12c6.63 0 12 5.37 12 12 0-6.63 5.37-12 12-12C17.37 12 12 6.63 12 0Z" />
    </svg>
  );
  if (agent === "mixed") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.8" strokeLinecap="round" style={{ flex: "none" }} aria-hidden="true">
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2 20v-1a7 5 0 0 1 14 0v1M16 5a3.5 3.5 0 0 1 0 6.5M18 15c2.5.6 4 2 4 4v1" />
      </svg>
    );
  }
  if (agent === "mcp") {
    return (
      <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor"
        strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" style={{ flex: "none" }}
        aria-hidden={decorative} aria-label={decorative ? undefined : "MCP"}>
        <path d="M10 3l2.3 6.7L19 12l-6.7 2.3L10 21l-2.3-6.7L1 12l6.7-2.3L10 3ZM19 2v6m-3-3h6" />
      </svg>
    );
  }
  if (agent === "human" || agent === "unknown") {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth={1.4} style={{ flex: "none" }} aria-hidden={decorative} aria-label={decorative ? undefined : agent}>
        {agent === "human" ? <path d="M5 5a3 3 0 1 0 6 0a3 3 0 1 0-6 0M2 14c0-6 12-6 12 0" /> :
          <path d="M1 8a7 7 0 1 0 14 0A7 7 0 1 0 1 8M6 6c0-3 4-3 4 0 0 2-2 1-2 3M8 11.5v.2" />}
      </svg>
    );
  }
  const src = agent && Object.hasOwn(ICONS, agent) ? ICONS[agent] : undefined;
  if (!src) return <span style={{ width: size, height: size, flex: "none" }} aria-hidden="true" />;
  return <Image className={agent === "chatgpt" ? styles.monochrome : styles.mark} src={src} alt={decorative ? "" : agent ?? ""} title={decorative ? undefined : agent ?? undefined} width={size} height={size} style={{ flex: "none" }} />;
}
