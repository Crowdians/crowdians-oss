import { GITHUB_LINK_ENABLED } from "@/constants/features";

const TABS = [{ slug: "cli", label: "CLI" }, { slug: "mcp", label: "MCP" }, { slug: "github", label: "GitHub" }] as const;
export type ConnectKind = (typeof TABS)[number]["slug"];
export const CONNECT_TABS = TABS.filter((t) => t.slug !== "github" || GITHUB_LINK_ENABLED);
export const isConnectKind = (value: string): value is ConnectKind => CONNECT_TABS.some((t) => t.slug === value);
