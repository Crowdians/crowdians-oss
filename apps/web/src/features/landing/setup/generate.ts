import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";

function publicEndpoint(value: string | undefined, suffix: string) {
  if (!value || !URL.canParse(value)) return;
  const url = new URL(value);
  const host = url.hostname;
  if (url.protocol !== "https:" || !/^(?:[a-z0-9-]+\.)+[a-z]{2,}$/.test(host) ||
      /\.(localhost|internal|local|test|invalid|example|lan|home|arpa)$/.test(host)) return;
  const expected = url.origin + suffix;
  if (value === expected || value === expected + "/") return expected;
}

function localEndpoint(value: string | undefined, suffix: string) {
  if (!value || !URL.canParse(value)) return;
  const url = new URL(value);
  const host = url.hostname;
  const isLoopback = host === "localhost" || host === "127.0.0.1" || host === "[::1]";
  if ((url.protocol !== "http:" && url.protocol !== "https:") || !isLoopback || url.username || url.password) return;
  const expected = url.origin + suffix;
  if (value === expected || value === expected + "/") return expected;
}

export function generateSetup(root: string, env: NodeJS.ProcessEnv, options?: { allowLocal?: boolean }) {
  const allowLocal = options?.allowLocal === true;
  const manifest = path.resolve(root, "../cli/package.json");
  const published = allowLocal || (existsSync(manifest) && JSON.parse(readFileSync(manifest, "utf8")).private !== true);
  const web = publicEndpoint(env.AUTH_URL, "")
    ?? (allowLocal ? (localEndpoint(env.AUTH_URL, "") ?? "http://localhost:3000") : undefined);
  const api = publicEndpoint(env.NEXT_PUBLIC_API_BASE_URL, "/api/v1")
    ?? (allowLocal ? (localEndpoint(env.NEXT_PUBLIC_API_BASE_URL, "/api/v1") ?? "http://127.0.0.1:8000/api/v1") : undefined);
  const mcp = publicEndpoint(env.MCP_SERVER_URL, "/mcp")
    ?? (allowLocal ? (localEndpoint(env.MCP_SERVER_URL, "/mcp") ?? "http://127.0.0.1:3100/mcp") : undefined);

  for (const file of ["setup.md", "setup.ko.md"]) {
    const output = path.join(root, "public", file);
    if (!published || !web || !api || !mcp) {
      rmSync(output, { force: true });
      continue;
    }
    const template = readFileSync(path.join(root, "src/features/landing/setup", file), "utf8");
    const content = template.replaceAll("{{WEB_ORIGIN}}", web)
      .replaceAll("{{API_BASE_URL}}", api).replaceAll("{{MCP_URL}}", mcp);
    if (content.includes("{{")) throw new Error("Missing setup URL");
    writeFileSync(output, content);
  }
  return published && web && api && mcp ? web : "";
}
