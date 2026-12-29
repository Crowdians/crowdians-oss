import { randomUUID } from "node:crypto";
import { lstatSync, mkdirSync, readFileSync, realpathSync, renameSync, statSync, unlinkSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve, sep } from "node:path";
import { runningAgent } from "./agents.mjs";
import { agentLabel } from "./output.mjs";

// Resolve relative overrides before commands change to the checkout root.
const files = {
  codex: join(resolve(process.env.CODEX_HOME || join(homedir(), ".codex")), "config.toml"),
  claude: join(resolve(process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude")), "settings.json"),
  antigravity: join(homedir(), ".gemini", "antigravity-cli", "settings.json"),
};
const display = file => file.startsWith(homedir() + sep) ? "~" + file.slice(homedir().length) : file;
const list = items => new Intl.ListFormat("en").format(items);

// Return the merged settings, the same text if the folder is already allowed,
// or null when only the user can tell how to merge it safely.
export function allowInClaude(text, dir) {
  let settings;
  try {
    settings = text.trim() ? JSON.parse(text) : {};
  } catch {
    return null;
  }
  // Rewriting drops duplicate keys and rounds large numbers. Leave such files to the user.
  const compact = text.replace(/("(?:[^"\\]|\\.)*")|\s+/g, (_, string) => string ? JSON.stringify(JSON.parse(string)) : "");
  if (compact && JSON.stringify(settings) !== compact) return null;
  const isObject = value => value && typeof value === "object" && !Array.isArray(value);
  if (!isObject(settings)) return null;
  const sandbox = settings.sandbox ??= {};
  if (!isObject(sandbox)) return null;
  const filesystem = sandbox.filesystem ??= {};
  if (!isObject(filesystem)) return null;
  const folders = filesystem.allowWrite ??= [];
  if (!Array.isArray(folders)) return null;
  if (folders.includes(dir)) return text;
  folders.push(dir);
  const indent = /^\s*\{\r?\n([ \t]+)/.exec(text)?.[1] ?? 2;
  return JSON.stringify(settings, null, indent) + "\n";
}

// JSON strings are valid in TOML except for a raw DEL character.
const tomlString = value => JSON.stringify(value).replaceAll("\x7f", "\\u007f");

// Read a TOML array of plain strings. Return null for anything else.
function stringArray(text) {
  const token = /\s*(?:("(?:[^"\\\n]|\\.)*")|'([^'\n]*)'|([,\]]))/y;
  const values = [];
  let ready = true;
  for (let match; (match = token.exec(text));) {
    const [, basic, literal, mark] = match;
    if (mark === "]") return values;
    // Values and commas must alternate. A trailing comma is allowed.
    if (ready === (mark === ",")) return null;
    ready = !ready;
    if (literal !== undefined) values.push(literal);
    if (basic) {
      try { values.push(JSON.parse(basic)); } catch { return null; }
    }
  }
  return null;
}

// Edit only layouts that are unambiguous without a TOML parser.
export function allowInCodex(text, dir) {
  const path = tomlString(dir);
  const lines = text.split("\n");
  // Drop comments, but keep # inside strings.
  const active = lines.map(line => line.replace(/("(?:[^"\\]|\\.)*"|'[^']*')|#.*/g, "$1"));
  const all = active.join("\n");
  const count = word => all.split(word).length - 1;
  // An escaped key can spell any name checked below.
  if (/^\s*(?:\[.*)?"[^"\n]*\\/m.test(all.replaceAll("\\\\", ""))) return null;
  // Permission profiles cannot be combined with this table. Other modes ignore it.
  if (/default_permissions|^\s*\[+\s*["']?permissions\b/m.test(all)) return null;
  if (/sandbox_mode["']?\s*=\s*["'](?!workspace-write["'])/.test(all)) return null;
  if (!count("sandbox_workspace_write"))
    return text + (text && !text.endsWith("\n") ? "\n" : "") + (text.trim() ? "\n" : "") +
      "[sandbox_workspace_write]\nwritable_roots = [" + path + "]\n";

  const header = active.findIndex(line => /^\s*\[sandbox_workspace_write\]\s*$/.test(line));
  if (header < 0 || count("sandbox_workspace_write") > 1 || /"""|'''/.test(all)) return null;
  const next = active.findIndex((line, index) => index > header && /^\s*\[/.test(line));
  const section = active.slice(header + 1, next < 0 ? undefined : next);
  if (!count("writable_roots")) {
    lines.splice(header + 1, 0, "writable_roots = [" + path + "]");
    return lines.join("\n");
  }
  const offset = section.findIndex(line => /^\s*writable_roots\s*=\s*\[/.test(line));
  if (offset < 0 || count("writable_roots") > 1) return null;
  // TOML 1.1 inline tables span lines, so the key may belong to an open one.
  const before = section.slice(0, offset).join("\n").replace(/"(?:[^"\\]|\\.)*"|'[^']*'/g, "");
  if (before.split("{").length !== before.split("}").length) return null;
  const values = stringArray(section.slice(offset).join("\n").replace(/^\s*writable_roots\s*=\s*\[/, ""));
  if (!values) return null;
  if (values.includes(dir)) return text;
  const index = header + 1 + offset;
  lines[index] = lines[index].replace(/^(\s*writable_roots\s*=\s*\[)(.*)$/s, (_, start, rest) =>
    start + path + (rest.trim().startsWith("]") ? "" : rest.trim() ? ", " : ",") + rest);
  return lines.join("\n");
}

// Antigravity keeps app and CLI permissions apart, so its users choose where to add this.
const merge = { codex: allowInCodex, claude: allowInClaude };

function read(file) {
  // Follow dotfile links. A dangling link must fail here instead of being replaced.
  const exists = !!lstatSync(file, { throwIfNoEntry: false });
  const target = exists ? realpathSync(file) : file;
  return { exists, target, text: exists ? readFileSync(target, "utf8") : "" };
}

function replace(file, before, text) {
  const { exists, target } = before;
  mkdirSync(dirname(target), { recursive: true });
  const temp = target + "." + randomUUID();
  try {
    writeFileSync(temp, text, { flag: "wx", mode: exists ? statSync(target).mode & 0o777 : 0o600 });
    // Another program may have saved its own change since the settings were read.
    const now = read(file);
    if (now.exists !== exists || now.target !== target || now.text !== before.text)
      throw new Error("Settings changed.");
    renameSync(temp, target);
  } catch (error) {
    try { unlinkSync(temp); } catch { /* Report the original failure. */ }
    throw error;
  }
}

function access(agent, dir) {
  if (!merge[agent]) return "manual";
  try {
    const { text } = read(files[agent]);
    const merged = merge[agent](text, dir);
    return merged === null ? "manual" : merged === text ? "allowed" : "missing";
  } catch {
    return "manual";
  }
}

function setting(agent, dir) {
  switch (agent) {
    case "codex":
      return display(files.codex) + " (if it sets default_permissions, add this folder to that profile instead)\n" +
        "[sandbox_workspace_write]\nwritable_roots = [" + tomlString(dir) + "]";
    case "claude":
      return display(files.claude) + `\n{ "sandbox": { "filesystem": { "allowWrite": [${JSON.stringify(dir)}] } } }`;
    case "antigravity":
      return display(files.antigravity) + " (in the app, use its permission settings)\n" +
        `{ "permissions": { "allow": [${JSON.stringify("write_file(" + dir + ")")}] } }`;
  }
}

export function blockedWriteAdvice(dir) {
  const kind = runningAgent();
  const agent = kind === "claude-code" ? "claude" : kind;
  const steps = !files[agent] ? "Check your agent’s sandbox settings. "
    : (merge[agent] ? "The user can run crowdians agent add " + agent +
        " in this folder, outside the agent session, and confirm. This also enables its recording hook. Or merge this into "
      : "The user can merge this into ") + setting(agent, dir) + "\n";
  return "If your agent runs in a sandbox, ask the user to allow writes only to " + dir + ". " + steps +
    "Restart the session if needed, then retry and run crowdians doctor --check-write.";
}

// Ask only the user. Without ask, show the settings instead of changing them.
export async function setUpWriteAccess(agents, dir, ask) {
  const states = new Map(agents.map(agent => [agent, access(agent, dir)]));
  const pending = agents.filter(agent => states.get(agent) !== "allowed");
  if (!pending.length) return;
  console.error("Records for this folder are saved outside it, in " + dir);

  const offered = ask ? pending.filter(agent => states.get(agent) === "missing") : [];
  const added = [];
  let declined = false;
  if (offered.length) {
    declined = !await ask(`Allow ${list(offered.map(agentLabel))} to write there from a sandbox?` +
      ` This adds only that folder to ${list(offered.map(agent => display(files[agent])))}.`);
    for (const agent of declined ? [] : offered) {
      try {
        // Merge again because the file may have changed while the question was open.
        const before = read(files[agent]);
        const merged = merge[agent](before.text, dir);
        if (merged === null) continue;
        if (merged !== before.text) replace(files[agent], before, merged);
        added.push(agent);
      } catch { /* Show the setting below instead. */ }
    }
    if (added.length) console.error("Added to " + list(added.map(agent => display(files[agent]))) + ".");
    const failed = declined ? [] : offered.filter(agent => !added.includes(agent));
    if (failed.length) console.error("Could not update " + list(failed.map(agent => display(files[agent]))) +
      ". Merge the setting below yourself.");
    if (declined) console.error("Settings unchanged. If a save is blocked later, the error shows what to add.");
  }

  const manual = pending.filter(agent => !added.includes(agent) && !(declined && offered.includes(agent)));
  if (manual.length) console.error(["If your agent runs in a sandbox, allow writes only to that folder.",
    ...manual.map(agent => agentLabel(agent) + " · Merge into " + setting(agent, dir))].join("\n"));
  if (added.length || manual.length)
    console.error("Restart open agent sessions, then run crowdians doctor --check-write there.");
}
