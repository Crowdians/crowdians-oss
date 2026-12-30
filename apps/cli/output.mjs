import { stripVTControlCharacters } from "node:util";
import { UserError, uuid } from "./api.mjs";
import { recordModes } from "./progress.mjs";

const types = { problem: "Problem", question: "Question", evidence: "Evidence", proposal: "Proposal", decision: "Decision", result: "Result" };
const pendingHint = 'Pending items may already be registered on the web. Run "crowdians sync" to check status, then "crowdians read <document_id>" once registered.';
const states = { local: "Unsent", pending: "Pending", registered: "Registered", discarded: "Discarded", deleted: "Deleted" };
export const clean = value => stripVTControlCharacters(String(value)).replace(/[\p{Cc}\p{Bidi_Control}]/gu, " ");
const segments = new Intl.Segmenter("en", { granularity: "grapheme" });

export function localId(value, state) {
  if (!/^[a-f\d]{8}$/i.test(value)) return uuid(value);
  const ids = new Set([state.drafts, state.history, state.receipts, state.deleted].flatMap(Object.keys));
  const matches = [...ids].filter(id => id.startsWith(value.toLowerCase()));
  if (!matches.length) throw new UserError("No local record matches this short ID.");
  if (matches.length > 1) throw new UserError("This short ID is ambiguous. Run crowdians list --json to find the full UUID.");
  return matches[0];
}

export function cell(text, width) {
  let result = "";
  for (const { segment } of segments.segment(clean(text).normalize())) {
    const size = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Katakana}\p{Script=Hiragana}\p{Emoji_Presentation}\u3000-\u303f\uff01-\uff60]/u.test(segment) ? 2 : 1;
    if (width < size) return result + " ".repeat(width) + "…";
    width -= size;
    result += segment;
  }
  return result + " ".repeat(width + 1);
}

function relative(date) {
  const seconds = (Date.now() - Date.parse(date)) / 1000;
  if (!Number.isFinite(seconds)) return "-";
  for (const [unit, label] of [[86400, "d"], [3600, "h"], [60, "m"]]) {
    if (seconds >= unit) return Math.floor(seconds / unit) + label + " ago";
  }
  return "just now";
}

export const commitText = commit => clean(commit.commit_id) + (commit.title ? " " + clean(commit.title) : "");

function commitLabel(data) {
  const commits = data.commits ?? data.revisions?.at(-1)?.commits;
  if (commits?.length > 1)
    return commits.map(entry => "\n  Confirmed commit · " + commitText(entry)).join("");
  const commit = data.local_commit ?? data.suggestedCommit;
  if (!commit) return "";
  return "\n  " + (data.local_commit ? "Confirmed commit" : "Suggested commit") +
    " · " + commitText(commit);
}

function table(items, columns, bold) {
  if (!items.length) return "No items to display.";
  const row = (id, title, state, time) =>
    [id.padEnd(8), cell(title, Math.max(10, columns - 40)), cell(state, 10), time].join("  ");
  return [bold(row("ID", "Title", "Status", "Saved")), ...items.map(item =>
    row(item.id.slice(0, 8), item.title, states[item.state] ?? "-", relative(item.saved_at)) + commitLabel(item)
  )].join("\n");
}

function reviewLink(id, webUrl) {
  if (!webUrl) return "";
  try {
    return webUrl + "/review" + (id ? "?submission_id=" + uuid(id) : "");
  } catch {
    // A display setting must never turn a successful submission into a failure.
    return "";
  }
}

const agentNames = new Map([["claude", "Claude Code"], ["codex", "Codex"], ["antigravity", "Antigravity"]]);
export const agentLabel = name => agentNames.get(name) ?? clean(name);
export const draftCount = count => count + (count === 1 ? " draft" : " drafts");
const hooks = agents => "Automatic recording hooks · " + (agents.map(agentLabel).join(", ") || "None");

export function quietAdvice({ status, operation, autoInstall }) {
  if (operation === "remove")
    return "Run crowdians quiet remove to finish removal. Quiet will not be reinstalled automatically.";
  if (status === "interrupted" && operation === "install" && autoInstall === false)
    return "Run crowdians quiet install without sudo to finish reinstalling Quiet, or crowdians quiet remove to remove it.";
  if (autoInstall === false && status === "missing")
    return "Automatic installation is off. Run crowdians quiet install to turn it back on.";
  switch (status) {
    case "installed": return "";
    case "newer": return "A newer version of Quiet is present. Update the CLI to manage that version.";
    case "unverified": return "Could not compare Quiet versions. Kept the existing files. Check the plugin manifest.";
    case "custom": return "Existing files were preserved. Check the folder shown by crowdians quiet status.";
    case "interrupted": return "Run crowdians quiet install without sudo to finish updating Quiet.";
    case "missing":
    case "outdated": return "Run crowdians quiet install without sudo to install the bundled version.";
    default: return "Run crowdians quiet install without sudo in a regular terminal. Check crowdians quiet status for details.";
  }
}

function hookSetupNote(agents) {
  const codex = agents.includes("codex");
  const claude = agents.includes("claude");
  if (!codex && !claude) return "";
  const lines = [""];
  if (codex && claude) {
    lines.push(
      "Next (Codex & Claude Code):",
      "  1. Enable Hooks in Codex settings & trust this folder in both apps",
      "  2. Approve crowdians hook codex (UserPromptSubmit, Stop) in Codex /hooks, then start a new session",
      "  3. Check with: crowdians doctor --check-codex",
    );
  } else if (codex) {
    lines.push(
      "Next (Codex):",
      "  1. Enable Hooks in Codex settings & trust this folder",
      "  2. Approve crowdians hook codex (UserPromptSubmit, Stop) in /hooks, then start a new session",
      "  3. Check with: crowdians doctor --check-codex",
    );
  } else {
    lines.push("Next (Claude Code): Trust this folder when you first open it.");
  }
  return "\n" + lines.join("\n");
}

function repositoryLabel(id, name) {
  if (!id) return "No repository linked. Run crowdians link to connect one.";
  return "Repository · " + (name ? clean(name) + " (" + clean(id) + ")" : clean(id));
}

function pauseHint(scope) {
  if (scope === "unidentified")
    return " · session unknown. Resume in the paused session or run crowdians resume --all to clear every pause in this project.";
  if (scope === "project") return " · project. Run crowdians resume outside the agent to lift the project pause.";
  return scope ? " · " + scope : "";
}

export function format(command, data, { json, hint, pending, title, existing, webUrl, repositoryName, setupAgents, activeAgents, missingHooks, recordMode, declined, show, hookWarning, tty = process.stdout.isTTY,
  columns = process.stdout.columns || 96, color = !("NO_COLOR" in process.env) } = {}) {
  const raw = () => JSON.stringify(data, null, 2);
  if (json || !tty || command === "hook") return raw();
  const bold = text => color ? "\x1b[1m" + text + "\x1b[0m" : text;
  const inactiveWarning = () => [
    bold("⚠ Automatic recording is OFF — without an AI agent connected, decisions will NOT be captured automatically."),
    "Manual crowdians save still works. Connect anytime with: crowdians agent add <claude|codex|antigravity>",
  ];
  const missingWarning = list => [
    bold(`⚠ Recording hook missing or outdated for ${list.map(agentLabel).join(", ")}. Run: crowdians agent add ${list[0]}`),
  ];
  switch (command) {
    case "init": {
      const agents = activeAgents ?? data.agents ?? [];
      const missing = missingHooks ?? data.missing_hooks ?? [];
      const hasAgents = agents.length > 0;
      const lines = [
        bold("Initialized") + " · " + clean(data.root),
        repositoryLabel(data.repository, repositoryName),
        hooks(agents),
      ];
      if (missing.length && recordMode !== "off") lines.push(...missingWarning(missing));
      if (hasAgents) {
        if (recordMode) {
          const others = recordModes.filter(mode => mode !== recordMode).join(" | ");
          lines.push(`Global recording mode · ${recordMode} (change: crowdians mode ${others})`);
        }
        const note = hookSetupNote(setupAgents ?? agents);
        if (note) lines.push(note.slice(1));
        lines.push(
          "",
          "Local drafts only — full chats are never uploaded.",
          "Existing project? Ask your agent to import past decisions.",
        );
      } else {
        lines.push(...inactiveWarning());
      }
      return lines.join("\n");
    }
    case "mode":
      return "Recording mode · " + data.mode + (data.scope ? " · " + data.scope : "") +
        (data.paused ? " · paused" + pauseHint(data.pausedBy) : "") + (data.scope === "extended"
          ? "\nPersonal notes stay on this device. Use crowdians notes to see them. AI recall may share excerpts with your model." : "");
    case "pause":
    case "resume":
      return "Automatic recording · " + (data.paused ? "paused" + pauseHint(data.scope) : "not paused · " + data.scope);
    case "quiet":
      return ["Crowdians Quiet · " + data.status, clean(data.path), hint].filter(Boolean).join("\n");
    case "link": {
      if (data.items) return data.items.map(item => clean(item.name) + " · " + clean(item.id)).join("\n")
        || "No repositories available. Create one on the web or check your access.";
      const agents = activeAgents ?? data.agents;
      const missing = missingHooks ?? data.missing_hooks ?? [];
      const lines = [repositoryLabel(data.repository, data.repository_name), ...(data.root ? ["Folder · " + clean(data.root)] : [])];
      if (Array.isArray(agents)) {
        lines.push(hooks(agents) + (agents.length && setupAgents?.length ? hookSetupNote(setupAgents) : ""));
        if (missing.length && recordMode !== "off") lines.push(...missingWarning(missing));
        if (agents.length === 0 && recordMode !== "off" && (!show || !declined)) lines.push(...inactiveWarning());
        else if (agents.length > 0 && recordMode) lines.push(`Global recording mode · ${recordMode}`);
      }
      return lines.join("\n");
    }
    case "agent":
    case "hooks":
      return data.agents ? hooks(data.agents) + hookSetupNote(data.agents) : agentLabel(data.agent) + " recording hook " + (data.enabled ? "enabled." + hookSetupNote([data.agent]) : "disabled.");
    case "checkpoint":
      if (Array.isArray(data))
        return data.map(item => item.id + "@" + item.head_id + " · " + clean(item.title)).join("\n") || "No pending drafts.";
      return "Linked " + data.commit_id + " · " + draftCount(data.ids.length);
    case "save":
      return (data.unchanged ? "Draft unchanged" : bold("Draft saved")) + " · " + clean(data.id) + "\nRevision · " + clean(data.head_id) +
        (data.draft_path ? "\n" + clean(data.draft_path) : "") +
        (data.unsent === undefined ? "" : "\n" + (data.unchanged ? "No local draft changes" : "Saved as a local draft") +
          ` (${data.unsent} unsent). Run crowdians submit or ask your agent to send drafts to the review queue.`);
    case "discard":
      return "Draft discarded · " + clean(data.discarded);
    case "logout":
      return "Signed out." + (data.api_url ? " " + clean(data.api_url) : "") +
        (data.connection ? " · Connection " + clean(data.connection) : "") + (data.message ? "\n" + clean(data.message) : "");
    case "whoami":
    case "login": {
      const scope = { account: "All repositories", selected: "Selected repositories only", repository: "Single repository" };
      const account = clean(data.display_name || data.user_id || "Run crowdians whoami to check your account");
      const access = scope[data.repository_scope] ?? "Unknown repository scope";
      const permissions = clean(data.scopes?.join(", ") || "No permissions");
      if (command === "login") return `${data.reused ? "Already signed in" : "Signed in"} · ${account} · ${access} · ${permissions}`;
      return [bold(account) + " · " + access, ...(data.repository_id ? [repositoryLabel(data.repository_id, data.repository_name)] : []),
        "Permissions · " + permissions, "Authentication · " + (data.source === "environment" ? "Environment variable" : "CLI sign-in")].join("\n");
    }
    case "list":
      return [
        table(data, columns, bold),
        ...(data.some(item => item.state === "pending") ? [pendingHint] : []),
        ...(hookWarning ? [bold(hookWarning)] : []),
      ].join("\n");
    case "find":
      return table(data, columns, bold);
    case "sync":
      return Object.entries(data).map(([id, state]) => id.slice(0, 8) + "  " + (states[state] ?? clean(state))).join("\n") || "Nothing to sync.";
    case "submit": {
      const label = clean(title || data.candidate_id);
      if (data.state === "registered") return "Already registered · " + label;
      const link = reviewLink(data.submission_id, webUrl);
      const count = data.candidate_ids ? Object.keys(data.candidate_ids).length : 1;
      return [
        bold(existing ? "Already submitted" : "Submitted") + " · " + label + " (" + draftCount(count) + ")",
        link ? "Review queue · " + link : "Open the review queue on the web. Set CROWDIANS_WEB_URL to show a link.",
        ...(hookWarning ? [bold(hookWarning)] : []),
      ].join("\n");
    }
    case "search":
      if (!data.items.length) return ["No results found.", hint].filter(Boolean).join("\n");
      return [...data.items.map(item =>
        bold(clean(item.title)) + " · " + (types[item.type] ?? "Unclassified") + "\n  " + clean(item.document_id)
      ), ...(data.next_cursor ? ["Next cursor · " + clean(data.next_cursor)] : [])].join("\n");
    case "show":
    case "read": {
      const revisions = command === "show" ? data.revisions : [data];
      return (command === "show" && pending ? pendingHint + "\n" : "") + revisions.map(item => [
        bold(clean(item.title)) + commitLabel(item === revisions.at(-1) ? data : {
          commits: item.commits, local_commit: item.commits?.[0],
        }),
        "Document " + clean(data.document_id) + " · Revision " + clean(item.id ?? item.revision_id),
        item.markdown.split("\n").map(clean).join("\n"),
      ].join("\n")).join("\n\n");
    }
    default:
      return raw();
  }
}
