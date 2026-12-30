import { spawn } from "node:child_process";
import { createInterface } from "node:readline";
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { hookInstalled } from "./project.mjs";
import { confirm, selectMany, selectOne } from "./prompts.mjs";
import { agentLabel } from "./output.mjs";
import { agentKind, UserError } from "./api.mjs";

const agents = ["claude", "codex", "antigravity"];
const modeChoices = [
  ["auto", "Auto — save decision drafts automatically (Recommended)"],
  ["suggest", "Suggest — ask before saving drafts"],
  ["off", "Off — manual crowdians save only"],
];

export function agentHookKey(agent) {
  if (agent === "claude-code" || agent === "claude") return "claude";
  if (agent === "codex" || agent === "antigravity") return agent;
  return null;
}

export function runningAgent(env = process.env) {
  const override = env.CROWDIANS_AGENT?.trim();
  return override ? agentKind(override) : detectedAgent(env);
}

// An author override must not hide the agent. This prevents mistakes, not a
// process that clears its own environment.
export function runsInAgent(env = process.env) {
  return !!env.CROWDIANS_AGENT?.trim() || detectedAgent(env) !== "unknown";
}

function detectedAgent(env) {
  if (env.CLAUDECODE || env.CLAUDE_CODE_ENTRYPOINT || env.CLAUDE_CODE_SESSION_ID || env.CLAUDE_SESSION_ID) return "claude-code";
  if (env.ANTIGRAVITY_CONVERSATION_ID) return "antigravity";
  // CODEX_HOME can be configured in an ordinary shell.
  if (env.CODEX_THREAD_ID || env.CODEX_SESSION_ID || env.CODEX_CI || env.CODEX_SANDBOX)
    return "codex";
  return "unknown";
}

export function initAgents(options) {
  if (!options.length) return undefined;
  if (options.length === 1 && ["--no-agent", "--no-hooks"].includes(options[0])) return [];
  const selected = new Set();
  for (let i = 0; i < options.length; i += 2) {
    if (options[i] !== "--agent" || !options[i + 1])
      throw new UserError("For init, repeat --agent <name> for each agent or use --no-agent alone.");
    for (const name of options[i + 1].split(",")) {
      if (name === "all") agents.forEach(agent => selected.add(agent));
      else if (agents.includes(name)) selected.add(name);
      else throw new UserError("Use --agent with claude, codex, antigravity, or all.");
    }
  }
  return [...selected];
}

function detected(agent) {
  if (agent !== "claude") return existsSync(join(homedir(), agent === "antigravity" ? ".agents" : ".codex"));
  const dir = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  // Installing Quiet by itself is not evidence that Claude Code is installed.
  try {
    const entries = readdirSync(dir);
    return !entries.length || entries.some(name => name !== "skills" && name !== ".crowdians-quiet") ||
      (entries.includes("skills") && readdirSync(join(dir, "skills")).some(name => name !== "crowdians-quiet"));
  } catch { return false; }
}

export async function promptConnectAgent(io) {
  return confirm("\nNo AI agent is connected in this folder yet.\nConnect an AI agent now?", true, io, { bold: true });
}

export async function promptAgents(current, io) {
  const configured = Object.keys(current).length > 0;
  const initial = agents.flatMap((agent, index) =>
    (configured ? current[agent] : detected(agent)) ? [index] : []);
  const labels = agents.map(agent =>
    agent === "claude" ? `${agentLabel(agent)} (also installs Quiet unless removed)` : agentLabel(agent));
  const selected = await selectMany(
    "Select AI agents for automatic recording in this folder",
    labels, initial, io);
  return agents.map((agent, index) => [agent, selected.has(index)]);
}

export async function promptRecordingMode(io) {
  const index = await selectOne(
    "\nSelect global recording mode (applies to all worktrees in this project)",
    modeChoices.map(([, label]) => label), io);
  return modeChoices[index][0];
}

function projectHookStatus(project, roots) {
  if (!Array.isArray(project?.hooks) || project.errors?.length) return "unknown";
  // Codex may resolve a linked checkout to the main project. Never combine
  // events from different files or accept hooks from user/global settings.
  const sources = roots.filter(root => project.hooks.some(hook =>
    hook.sourcePath === join(root, ".codex", "hooks.json") && hook.command?.startsWith("crowdians hook codex")));
  if (!sources.length) return "not_loaded";
  if (sources.length !== 1) return "unknown";
  const [root] = sources;
  const sessionContext = hookInstalled(root, "codex", true);
  const command = "crowdians hook codex" + (sessionContext ? " --session-context" : "");
  const events = ["userPromptSubmit", "stop"];
  if (sessionContext) events.push("sessionStart");
  const path = join(root, ".codex", "hooks.json");
  const hooks = events.map(event => project.hooks.find(hook =>
    hook.sourcePath === path && hook.command === command && hook.eventName === event));
  if (hooks.some(hook => !hook)) return "not_loaded";
  if (hooks.some(hook => hook.enabled === false)) return "disabled";
  if (hooks.every(hook => hook.enabled && hook.trustStatus === "trusted")) return "trusted";
  return hooks.some(hook => ["untrusted", "modified"].includes(hook.trustStatus)) ? "needs_review" : "unknown";
}

// Ask Codex to resolve its own trust rules. Never read or write the user's approvals.
export async function codexHookStatus({ root, sharedRoot }) {
  const roots = [...new Set([root, sharedRoot])].filter(path => hookInstalled(path, "codex"));
  if (!roots.length) return "not_installed";
  const child = spawn("codex", ["app-server"], { cwd: root, stdio: ["pipe", "pipe", "ignore"] });
  const lines = createInterface({ input: child.stdout });
  const close = () => lines.close();
  child.once("error", close);
  child.stdin.once("error", close);
  const timer = setTimeout(close, 5000);
  const send = (method, params, id) => child.stdin.write(JSON.stringify({ method, params, id }) + "\n");
  try {
    send("initialize", { clientInfo: { name: "crowdians", version: "1" }, capabilities: { experimentalApi: true } }, 1);
    for await (const line of lines) {
      const { id, result, error } = JSON.parse(line);
      if (error) return "unknown";
      if (id === 1) {
        send("initialized", {});
        send("hooks/list", { cwds: [root] }, 2);
      } else if (id === 2) {
        return projectHookStatus(result?.data?.[0], roots);
      }
    }
  } catch { /* Missing Codex or incompatible app-server protocol. */ }
  finally {
    clearTimeout(timer);
    child.kill();
  }
  return "unknown";
}
