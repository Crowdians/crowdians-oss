#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import {
  existsSync,
  mkdtempSync,
  realpathSync,
  lstatSync,
  rmdirSync,
  writeFileSync,
  readFileSync,
  appendFileSync,
  unlinkSync,
} from "node:fs";
import { join, dirname, basename, relative, isAbsolute, resolve as resolvePath, sep } from "node:path";
import { homedir } from "node:os";
import {
  agentKind,
  api,
  checkContent,
  revision,
  submission,
  UserError,
  uuid,
} from "./api.mjs";
import {
  project,
  hash,
  ensureIgnore,
  validIgnore,
  GitDiscoveryError,
  activity,
  fingerprint,
  firstCommit,
  verifiedCommit,
  head,
  applyHooks,
  hookInstalled,
  skillStatus,
  worktreeHookStatus,
  writeJson,
} from "./project.mjs";

import {
  agentHookKey,
  codexHookStatus,
  initAgents,
  promptAgents,
  promptConnectAgent,
  promptRecordingMode,
  runningAgent,
  runsInAgent,
} from "./agents.mjs";
import { blockedWriteAdvice, setUpWriteAccess } from "./sandbox-access.mjs";
import { diagnoseAccount, resolveEndpoints, saveEndpoints } from "./credentials.mjs";
import { authenticated, authCommand } from "./login.mjs";
import { checkSwitch, confirmSwitch, initialRepository, listRepositories, reusableLogin, switchTarget, verifyTarget } from "./targets.mjs";
import {
  archiveBatch, checkSubmissionBase, cleanup, editHead, syncIds, synchronize, visibleItems, warnIfRemoteChanged,
} from "./sync.mjs";
import { attachCommit, checkpoint, checkpointOwner, setCommit } from "./checkpoint.mjs";
import { diagnoseDraftFiles, draftFiles, draftPath, localSearch, sameDraftContent } from "./draft-files.mjs";
import {
  canSeparate, deferred, draftSessionRecords, recordingStatus, reviewRecording, sessionReference, sessionTarget,
} from "./recording.mjs";
import { acquireLock } from "./lock.mjs";
import { prepareBundle, saveOptions, sendBundle } from "./bundle.mjs";
import { markRecorded, recordingContext, resetSessionContext, pauseScope, recordMode, recordModes, setRecordingPause, shouldReview } from "./progress.mjs";
import { confirmSubmission } from "./confirm.mjs";
import { confirm as confirmPrompt } from "./prompts.mjs";
import { clean, format, localId, quietAdvice } from "./output.mjs";

// Match credentials.mjs before commands change to the checkout root.
const accountHome = process.env.CROWDIANS_HOME && resolvePath(process.env.CROWDIANS_HOME);
const launchDir = process.cwd();
const args = process.argv.slice(2);
const separator = args.indexOf("--");
const flag = args.indexOf("--json");
const json = flag >= 0 && (separator < 0 || flag < separator);
let command = args[0];
const print = (data, context) => console.log(format(command, data, { json, ...context }));
const usage = `Usage  crowdians <command> [options]

Getting started
  doctor [--json]             Check local configuration without changing it
  doctor --check-codex        Check project hook approval with the local Codex CLI
  doctor --check-write        Test local index access with a temporary file
  init [--agent <name> ... | --no-agent]
                              Initialize local storage and set up agent hooks
  login [--repo <UUID>] [--reauthorize | --device-code | --no-browser]
                              Reuse verified access or sign in when needed
    --reauthorize             Switch accounts or change permissions in your browser
    --device-code             Enter the 8-character terminal code in your browser
    --no-browser              Show the code and URL without opening a browser
  whoami                      Show your account and permissions
  logout                      Sign out and revoke access
  link [<UUID> | --repo <UUID> | --show]
                              Link a repository or show the current link
  link --list [--json]        List accessible repositories
  agent [add <name> | remove <name>]
                              Choose or change automatic recording hooks
                              Use claude, codex, or antigravity
                              Use --agent all with init to enable all three
                              Enabling Claude Code installs Quiet across projects
                              unless removed with CLI 0.1.3 or later.
                              Removed it with 0.1.2? Run crowdians quiet remove
                              once before enabling Claude Code.
  quiet [status | install | remove]
                              Manage the Claude Code display plugin for this user
                              For less detail in one Antigravity session, start
                              agy --settings '{"verbosity":"low"}'
                              Commands and note titles may still appear.
  mode [auto | suggest | off] Show or change how hooks prompt for records
  mode auto --scope <essential | extended>
                              Opt in to personal learning notes with extended
  pause | resume              Suspend automatic recording for this session
                              (the whole project when no session is available)
  resume --all                Clear all recording pauses in this project

Personal notes (local only)
  notes [list]                List personal Markdown notes in this project
  notes find <keywords>       Search personal notes locally
  notes show <ID> [vN]        Read the current note or an earlier revision
  notes links <ID>            List referenced notes
  notes backlinks <ID>        List notes that reference this one
  notes history <ID>          Inspect authors and revisions
  notes save <title> [ID --expected-head <UUID> [--correct]] [--link <ID>]... < file.md
                              Create a note or append a supplement or correction
  notes open                  Open the personal Markdown folder
  notes delete <ID> --yes     Delete the note and its history permanently

Local drafts
  checkpoint --pending        List changed drafts in this session
  checkpoint <hash> <ID>@<head_id>...
                              Link one local commit to selected draft revisions
  save [--quiet] [--provider <name>] [--commit <hash>] <title> [ID --expected-head <UUID>] [--link <ID>]... < file.md
                              --provider only for a user-specified origin: claude, codex, chatgpt,
                              gemini, cursor, antigravity, human, unknown. Never infer it.
                              Save Markdown from stdin. --quiet checks for related drafts
                              and prints JSON only if unsaved. --distinct-from is for a reviewed match
  list [--unsent] [--sync]    List local drafts and submission history
  show <ID>                   Show local revisions
  find <query...>             Match all words in local titles and text
  find --for-update <query...>  Find unsent drafts as JSON, with body and links for a single match
  discard <ID> [--yes]        Discard an unsent draft
  cleanup <ID> [--confirm]    Remove local history for a deleted document

Submit & search
  submit (<ID>... | --all | --retry) [--yes] [--commit <hash>]
                              Submit drafts for review or retry a batch
  sync [ID]                   Refresh submission status
  search <query...>           Search repository documents
  read <document-UUID>        Read a registered document

Use a full UUID or its first 8 characters for local IDs.
Use the full revision UUID for --expected-head.
Submit 1 to 10 drafts per batch, up to 64 KiB total.
For non-interactive submissions, review the drafts and repository, then pass --yes.

--json     Print results as JSON. Piped output uses JSON automatically.
--version  Show the CLI version.`;
const interactive = !json && process.stdin.isTTY && process.stdout.isTTY && process.stderr.isTTY;

function takeRepository(options) {
  const index = options.findIndex(value => value === "--repo" || value.startsWith("--repo="));
  let repository;
  if (index !== -1) {
    const flag = options.splice(index, 1)[0];
    repository = uuid(flag === "--repo" ? options.splice(index, 1)[0] : flag.slice(7));
  }
  return repository;
}

function connectionOptions(options) {
  const repository = takeRepository(options);
  if (command === "init") return { repository, agents: initAgents(options) };
  if (options.length && (repository || options.length > 1)) throw new UserError(usage);
  if (options[0] === "--list") return { list: true };
  if (options[0] === "--show") return { show: true };
  if (options.length) return { repository: uuid(options[0]) };
  if (!repository && (!interactive || runsInAgent()))
    throw new UserError("Non-interactive linking requires a repository UUID. Run crowdians link --list --json and crowdians link <UUID>.");
  return { repository };
}

const now = () => new Date().toISOString();

function accountContext() {
  let local;
  try {
    local = project(false, true, command === "init");
  } catch (error) {
    if (!(error instanceof GitDiscoveryError) || command === "init") throw error;
    console.error("Warning: %s Using account settings without a project binding.", error.message);
  }
  const root = local?.sharedRoot ?? (command === "init" ? process.cwd() : undefined);
  const repository = local ? JSON.parse(readFileSync(local.file, "utf8")).repository : undefined;
  const recover = command === "logout" || (command === "login" && !!process.env.CROWDIANS_API_URL);
  const endpoints = resolveEndpoints(root, { repository, recover });
  return { endpoints, repository: endpoints.changed ? undefined : repository };
}

function checkIndexWrite(dir) {
  const temp = mkdtempSync(join(dir, ".write-check-"));
  const path = join(temp, "probe");
  try {
    writeFileSync(path, "test", { flag: "wx", mode: 0o600 });
  } finally {
    try { if (existsSync(path)) unlinkSync(path); }
    finally { rmdirSync(temp); }
  }
}

function validIndex(state) {
  return !!state?.drafts && typeof state.drafts === "object" && !Array.isArray(state.drafts);
}

function personalLocation(sharedRoot, namespace) {
  const home = accountHome ?? join(homedir(), ".crowdians");
  const space = hash(sharedRoot + ":" + uuid(namespace));
  return { home, space, path: join(home, "projects", space) };
}

function codexWorktreeAdvice(sharedRoot) {
  return "Codex may load hooks from the main checkout. Run crowdians agent add codex there (" +
    clean(sharedRoot) + "), then check /hooks and run crowdians doctor --check-codex in this worktree.";
}

async function doctor(checkWrite, checkCodex) {
  let local, state;
  try {
    local = project(false, true);
    state = local ? JSON.parse(readFileSync(local.file, "utf8")) : {};
    if (local && !validIndex(state))
      throw new UserError("Invalid project state.");
  } catch (error) {
    const unknown = { linked: null, recordMode: null, unsent: null, ...(checkWrite && { indexWritable: false }) };
    if (error instanceof GitDiscoveryError)
      return printDiagnosis({ ...unknown,
        issues: [{ code: "GIT_UNAVAILABLE", action: error.message }] });
    return printDiagnosis({ ...unknown, issues: [{
      code: "PROJECT_STATE_UNREADABLE",
      action: "Check .crowdians/state.json permissions and JSON format. Back up the project data before making repairs.",
    }] });
  }
  const report = diagnoseAccount(local?.sharedRoot, state.repository);
  if (checkWrite) {
    report.indexWritable = false;
    if (!local) report.issues.push({ code: "INDEX_MISSING", action: "Run crowdians init first." });
    else if (!local.warning) {
      try {
        checkIndexWrite(local.dir);
        report.indexWritable = true;
      } catch (error) {
        report.issues.push({ code: "INDEX_WRITE_FAILED", action: failureMessage(error) });
      }
    }
  }
  if (local?.warning) report.issues.push({ code: "SEPARATE_INDEX", action: local.warning });
  if (local) report.issues.push(...diagnoseDraftFiles(local.dir, state));
  if (!state.repository) report.issues.push({ code: "NOT_LINKED", action: local ? "Run crowdians link." : "Run crowdians init." });
  const current = activity(state, local?.worktree);
  const status = worktreeHookStatus(local?.root, current.agents);
  const hooks = {};
  let hasOtherWorktreeHint = false;
  for (const agent of ["codex", "claude", "antigravity"]) {
    if (!current.agents?.[agent]) {
      // An explicit removal stores null. A new worktree has no entry at all.
      if (checkCodex && agent === "codex" && local && local.root !== local.sharedRoot && hookInstalled(local.sharedRoot, agent)) {
        hasOtherWorktreeHint = true;
        report.issues.push({ code: "HOOK_NOT_ENABLED",
          action: "Codex recording is off in this worktree. To enable it here, run crowdians agent add codex." });
      } else if (current.agents?.[agent] === undefined && [state, ...Object.values(state.worktrees ?? {})].some(tree => tree?.agents?.[agent])) {
        hasOtherWorktreeHint = true;
        report.issues.push({ code: "HOOK_NOT_ENABLED",
          action: `${agent} is enabled in another worktree only. To enable it here, run crowdians agent add ${agent}.` });
      }
      if (status.unregisteredInstalled.includes(agent)) {
        report.issues.push({
          code: "HOOK_NOT_REGISTERED",
          action: `${agent} hook files exist in this worktree but are not enabled in .crowdians/state.json. Run crowdians agent add ${agent} to enable automatic recording.`,
        });
      }
      continue;
    }
    hooks[agent] = hookInstalled(local.root, agent);
    const reinstall = `Check settings and run crowdians agent add ${agent} in this worktree.`;
    if (!hooks[agent]) report.issues.push({ code: "HOOK_MISSING", action: "Missing or outdated hooks. " + reinstall });
    const skill = skillStatus(local.root, agent);
    if (skill !== "current") report.issues.push({
      code: "SKILL_" + skill.toUpperCase(),
      action: skill === "custom" || skill === "unreadable"
        ? `Review the ${skill} crowdians-record skill for ${agent} before automatic recording.`
        : reinstall,
    });
  }
  const mode = recordMode(state);
  if (local && status.active.length === 0 && status.missing.length === 0 &&
      mode !== "off" && !status.declined && !hasOtherWorktreeHint) {
    report.issues.push({
      code: "NO_HOOKS_ENABLED",
      action: "No AI agent hooks are enabled in this worktree. Decisions will not be recorded automatically. Run crowdians agent add <claude|codex|antigravity>.",
    });
  }
  const currentAgent = agentHookKey(runningAgent());
  const currentAgentReady = currentAgent ? Boolean(hooks[currentAgent]) && mode !== "off" : null;
  const metrics = Object.fromEntries(["reviews", "recorded", "cooldown", "limit", "idle", "mismatch"].map(key =>
    [key, Number(current.reviewStats?.[key]) || 0]));
  const result = { ...report, indexPath: local?.file, linked: Boolean(state.repository), recordMode: mode, hooks,
    currentAgent, currentAgentReady, metrics,
    unsent: Object.keys(state.drafts ?? {}).filter(id => !state.deleted?.[id]).length };
  if (checkCodex) {
    const linked = local && local.root !== local.sharedRoot;
    result.codexHookTrust = local && (hooks.codex || linked) ? await codexHookStatus(local) : "not_installed";
    const action = {
      not_installed: "Run crowdians agent add codex in this project.",
      not_loaded: linked && !hookInstalled(local.sharedRoot, "codex")
        ? codexWorktreeAdvice(local.sharedRoot)
        : "Enable Hooks in Codex and check project trust. Reopen the project and inspect /hooks.",
      disabled: "Check disabled Crowdians hooks in Codex /hooks.",
      needs_review: "In Codex /hooks, review and trust the project's crowdians hook codex commands, then start a new session.",
      unknown: "Could not verify approval with the local Codex CLI. Check the project hooks in Codex /hooks.",
    }[result.codexHookTrust];
    if (action) report.issues.push({ code: "CODEX_HOOK_" + result.codexHookTrust.toUpperCase(), action });
  }
  if (state.record_scope) result.recordScope = state.record_scope;
  if (local && state.notes_namespace) result.notesPath = personalLocation(local.sharedRoot, state.notes_namespace).path;
  return printDiagnosis(result);
}

function printDiagnosis(result) {
  if (json) return console.log(JSON.stringify(result));
  console.log("Local diagnostics (server access not tested)");
  for (const [key, value] of Object.entries(result))
    if (key !== "issues") console.log(key + ": " + (typeof value === "object" ? JSON.stringify(value) : value));
  for (const issue of result.issues) console.log(issue.code + "  " + issue.action);
}

// Quiet is optional. Its diagnostics must never replace the command's JSON result.
async function maintainQuiet(action) {
  let result;
  try {
    const { manageQuiet } = await import("./quiet.mjs");
    result = await manageQuiet(action);
  } catch {
    if (action === "update") return;
    result = { status: "unavailable" };
  }
  if (result.changed && interactive && !runsInAgent())
    console.error("Quiet installed for all your Claude Code projects. Start a new session to use it. To opt out, run crowdians quiet remove.");
  if (result.restoredRemoval)
    console.error("Crowdians Quiet remains removed. Restored your preference for this Claude Code profile.");
  if (action === "setup" && result.status !== "installed" && !(result.status === "missing" && result.autoInstall === false))
    console.error("Crowdians Quiet · " + result.status + ". " + quietAdvice(result));
}

async function run() {
  const flags = args.slice(0, separator < 0 ? args.length : separator);
  if (flags.includes("--help") || flags.includes("-h")) return console.log(usage);
  let commitHash;
  if (separator >= 0) args.splice(separator, 1);
  if (json) {
    flags.splice(flag, 1);
    args.splice(flag, 1);
  }
  command = args[0];
  const quiet = command === "save" && flags[1] === "--quiet";
  const quietNote = command === "notes" && flags[1] === "save" && flags[2] === "--quiet";
  const forUpdate = command === "find" && flags[1] === "--for-update";
  if (quiet || forUpdate) {
    args.splice(1, 1);
    flags.splice(1, 1);
  }
  let provider;
  if (command === "save" && flags.includes("--provider")) {
    const index = flags.indexOf("--provider");
    provider = flags[index + 1];
    if (index !== flags.lastIndexOf("--provider") ||
        !["claude", "codex", "chatgpt", "gemini", "cursor", "antigravity", "human", "unknown"].includes(provider))
      throw new UserError("Invalid --provider. Specify one origin listed in crowdians save --help.");
    flags.splice(index, 2);
    args.splice(index, 2);
  }
  if (["save", "submit"].includes(command)) {
    const index = flags.findIndex(value => value === "--commit" || value.startsWith("--commit="));
    if (index >= 0) {
      const separate = flags[index] === "--commit";
      commitHash = separate ? flags[index + 1] ?? "" : flags[index].slice("--commit=".length);
      args.splice(index, separate ? 2 : 1);
    }
  }
  const [, arg, extra] = args;
  if (command === "quiet") {
    const action = arg ?? "status";
    if (args.length > 2 || !["status", "install", "remove"].includes(action)) throw new UserError(usage);
    const { manageQuiet } = await import("./quiet.mjs");
    const result = await manageQuiet(action);
    return print(result, { hint: action === "status" && quietAdvice(result) });
  }
  if (command === "doctor") {
    const checks = args.slice(1);
    if (new Set(checks).size !== checks.length || checks.some(check => !["--check-write", "--check-codex"].includes(check)))
      throw new UserError(usage);
    return doctor(checks.includes("--check-write"), checks.includes("--check-codex"));
  }
  if (command === "--version") {
    const pkg = JSON.parse(readFileSync(new URL("./package.json", import.meta.url), "utf8"));
    return console.log(pkg.version ?? "0.0.0-dev");
  }
  if (!command || ["help", "--help", "-h"].includes(command))
    return console.log(usage);
  if (["login", "logout", "whoami"].includes(command)) {
    const authArgs = args.slice(1);
    const options = {};
    if (command === "login") {
      options.target = takeRepository(authArgs);
      if (authArgs.length) {
        const mode = authArgs.shift();
        if (mode === "--no-browser") options.noBrowser = true;
        else if (mode === "--device-code") options.device = true;
        else if (mode === "--reauthorize") options.reauthorize = true;
        else if (!options.target && mode.startsWith("--code=")) options.code = mode.slice("--code=".length);
        else throw new UserError(usage);
      }
    }
    if (authArgs.length) throw new UserError(usage);
    const { endpoints, repository } = accountContext();
    if (command === "login" && !options.reauthorize && !options.device && !options.noBrowser && options.code === undefined) {
      const existing = await reusableLogin(endpoints.apiUrl, repository, options.target);
      if (existing) return print(existing);
    }
    return print(await authCommand(endpoints.apiUrl, command, repository, options));
  }
  const options = ["init", "link"].includes(command) ? connectionOptions(args.slice(1)) : {};
  if (command === "link" && options.list) {
    const { endpoints, repository } = accountContext();
    return print(await listRepositories(endpoints.apiUrl, process.env.CROWDIANS_CLI_TOKEN ? undefined : repository));
  }
  const wizard = interactive && !runsInAgent() && args.length === 1;
  const needsLink = ["submit", "sync", "search", "read"].includes(command) ||
    (command === "list" && args.includes("--sync"));
  const linkFirst = "Run crowdians link first.";
  const location = project(command === "init" || (command === "link" && !options.show), needsLink || command === "link");
  if (!location) {
    if (command === "link") return print({ repository: null });
    throw new UserError(linkFirst);
  }
  const { root, sharedRoot, worktree, dir, file } = location;
  if (location.warning) {
    if (!["list", "find", "show"].includes(command) || args.includes("--sync"))
      throw new UserError(location.warning);
    console.error(location.warning);
  }
  process.chdir(root);
  const commit = commitHash === undefined ? undefined : verifiedCommit(commitHash);
  const readState = () => JSON.parse(readFileSync(file, "utf8"));
  // Atomic index reads keep automatic recording independent of ongoing saves or submissions.
  let hookInput;
  if (command === "hook") {
    let snapshot;
    try { snapshot = readState(); }
    catch { /* Never relay private index contents or file errors to the model. */ }
    const sessionContext = extra === "--session-context" ? { dir, worktree } : undefined;
    if (snapshot?.record_mode === "off" && !sessionContext) return;
    hookInput = JSON.parse(readFileSync(0, "utf8"));
    const paused = pauseScope(snapshot ?? {}, arg, hookInput);
    if (sessionContext && (paused || !validIndex(snapshot) || recordMode(snapshot) !== "auto"))
      resetSessionContext(arg, hookInput, sessionContext);
    if (paused || snapshot?.record_mode === "off") return;
    if (!validIndex(snapshot)) {
      const context = recordingContext(arg, hookInput, { indexUnavailable: true });
      if (context) print(context);
      return;
    }
    const mode = recordMode(snapshot);
    if (!activity(snapshot, worktree).agents?.[arg]) return;
    if (mode === "auto") {
      const context = recordingContext(arg, hookInput, { extended: snapshot.record_scope === "extended", sessionContext });
      if (context) print(context);
      return;
    }
    if (hookInput.hook_event_name === "SessionStart") return;
    if (arg === "antigravity" && hookInput.hookEventName !== "Stop") return;
  }
  const inspect = ["find", "show", "search", "read"].includes(command)
    || (command === "list" && !needsLink) || (command === "mode" && !arg)
    || (command === "link" && options.show);
  const ignore = join(dir, ".gitignore");
  if (!inspect) ensureIgnore(ignore);
  const ignoreOk = () => {
    try { return validIgnore(ignore); } catch { return false; }
  };
  const invalidIgnore = inspect && !ignoreOk();
  // Inspection normally refreshes Markdown and saves inferred commits.
  const indexOnly = location.warning || invalidIgnore;
  const usesDrafts = ["save", "list", "find", "show", "checkpoint", "submit", "discard", "sync", "cleanup"].includes(command)
    || (command === "link" && !options.show);
  if (invalidIgnore && !location.warning && usesDrafts)
    console.error("Warning: Local Markdown edits are not reflected until %s contains only *.", ignore);
  const agentWizard = command === "agent" && wizard;
  let release = agentWizard ? null : await acquireLock(dir);
  try {
    let state = existsSync(file)
      ? readState()
      : { drafts: {}, receipts: {}, agents: {} };
    state.history ??= {};
    state.deleted ??= {};
    state.hidden ??= {};
    if ((quiet || quietNote) && (recordMode(state) !== "auto" ||
        pauseScope(state, runningAgent()) || (quietNote && state.record_scope !== "extended")))
      return print(deferred, { json: true });
    if (needsLink && !state.repository) throw new UserError(linkFirst);
    const linking = (command === "link" && !options.show) || (command === "init" && !!options.repository);
    const endpoints = needsLink || linking
      ? resolveEndpoints(sharedRoot, { repository: state.repository, linked: needsLink, recover: linking })
      : null;
    const switching = repository => state.repository && (endpoints.changed || state.repository !== repository);
    const resolve = value => localId(value, state);
    const frozen = id => state.bundle?.candidates.some(c => c.document_id === id);
    const files = usesDrafts && !indexOnly ? draftFiles(dir, state) : null;
    const persist = () => {
      if (indexOnly) return;
      writeJson(file, state);
      files?.removeInactive();
    };
    const save = () => {
      files?.sync();
      persist();
    };
    if (files?.refresh()) persist();
    if (command === "show" && arg) files?.check([resolve(arg)]);
    if (linking && files) files.check(Object.keys(state.drafts));
    function saveBinding() {
      const before = existsSync(file) ? readState() : null;
      save();
      try {
        saveEndpoints(sharedRoot, endpoints, state.repository);
      } catch (error) {
        // A failed endpoint write must not leave a new binding using the previous server.
        if (before) writeJson(file, before);
        else unlinkSync(file);
        throw error;
      }
    }
    const event = (action, id, revision_id) =>
      appendFileSync(
        join(dir, "events.jsonl"),
        JSON.stringify({ at: now(), action, id, revision_id }) + "\n",
        { mode: 0o600 },
      );
    async function confirm(drafts) {
      if (args.includes("--yes")) return;
      return promptUnlocked(() => confirmSubmission(targetLabel, drafts));
    }
    async function promptUnlocked(prompt, retry = "Review the submission again.") {
      // Keep staged choices in memory until final confirmation. Never overwrite concurrent edits.
      const activityKeys = ["agents", "turns", "reviewStats", "reviewTimes", "worktrees"];
      const content = snapshot => JSON.stringify(Object.fromEntries(
        Object.entries(snapshot).filter(([key]) => !activityKeys.includes(key))));
      const before = content(readState());
      release();
      release = null;
      const answer = await prompt();
      release = await acquireLock(dir);
      const latest = readState();
      if (content(latest) !== before)
        throw new UserError("Local data changed during confirmation. " + retry);
      for (const key of activityKeys) {
        if (Object.hasOwn(latest, key)) state[key] = latest[key];
        else delete state[key];
      }
      return answer;
    }
    let targetLabel;
    const remote = () => api(state.repository,
      authenticated(endpoints.apiUrl, state.repository, state.user_id), endpoints.apiUrl);
    const requireMutable = id => {
      if (frozen(id)) throw new UserError("Run crowdians submit --retry to resolve the pending batch first.");
    };
    const get = (id) => {
      const draft = state.drafts[uuid(id)];
      if (!draft) throw new UserError("Local draft not found.");
      return draft;
    };
    const localActivity = () => activity(state, worktree);
    function recordingSession(agent) {
      const owner = checkpointOwner(agent);
      const name = agent === "claude-code" ? "claude" : agent;
      if (owner && localActivity().agents?.[name] && hookInstalled(root, name, true))
        return hash(JSON.stringify([owner, worktree]));
    }
    async function chooseAgents() {
      // Init has already saved the binding. Let hooks and saves run during selection.
      release?.();
      release = null;
      const changes = await promptAgents(localActivity().agents);
      release = await acquireLock(dir);
      state = readState();
      return changes;
    }
    function applyAgents(changes, explicit = false) {
      const { agents } = localActivity();
      const requested = changes.filter(([agent, enabled]) => explicit || enabled || agents[agent]);
      try {
        applyHooks(requested, agents, () => {
          const baseline = changes.some(([, enabled]) => enabled) ? fingerprint() : null;
          for (const [agent, enabled] of changes) agents[agent] = enabled ? baseline : null;
          save();
        });
      } catch (error) {
        if (requested.length > 1)
          console.error("Agent setup failed. Run crowdians doctor --json to check the current hooks.");
        throw error;
      }
    }
    const enabledAgents = () => Object.keys(localActivity().agents).filter(name => localActivity().agents[name]);
    const currentHookStatus = () => worktreeHookStatus(root, localActivity().agents);
    const markAgentsDeclined = () => {
      const { agents } = localActivity();
      for (const name of ["claude", "codex", "antigravity"]) {
        if (agents[name] === undefined) agents[name] = null;
      }
      save();
    };
    const hookNotice = () => {
      const mode = recordMode(state);
      if (mode === "off") return undefined;
      const status = currentHookStatus();
      if (status.missing.length) {
        return `⚠ Recording hook missing or outdated for ${status.missing.join(", ")}. Run: crowdians agent add ${status.missing[0]}`;
      }
      if (status.active.length === 0 && !status.declined) {
        return mode === "suggest"
          ? "⚠ No AI agent connected in this folder — recording prompts are inactive. Run: crowdians agent add <claude|codex|antigravity>"
          : "⚠ No AI agent connected in this folder — decisions are not recorded automatically. Run: crowdians agent add <claude|codex|antigravity>";
      }
      return undefined;
    };
    async function unlockedPrompt(prompt) {
      release?.();
      release = null;
      const answer = await prompt();
      release = await acquireLock(dir);
      state = readState();
      return answer;
    }
    async function runAgentConnectFlow() {
      const alreadyActive = currentHookStatus().active.length > 0;
      if (!alreadyActive) {
        const connect = await unlockedPrompt(() => promptConnectAgent());
        if (!connect) {
          markAgentsDeclined();
          return [];
        }
      }
      const firstGlobalMode = state.record_mode === undefined;
      const changes = await chooseAgents();
      if (changes.length) applyAgents(changes);
      const selected = changes.filter(([, enabled]) => enabled).map(([agent]) => agent);
      if (selected.length && firstGlobalMode && state.record_mode === undefined) {
        try {
          const chosenMode = await unlockedPrompt(() => promptRecordingMode());
          if (state.record_mode === undefined) {
            state.record_mode = chosenMode;
            save();
          }
        } catch (error) {
          if (!(error instanceof UserError && error.message === "Selection canceled.")) throw error;
        }
      }
      return selected;
    }
    // Setup may run outside the agent's sandbox, so its own writes cannot reveal a later block.
    const printSetup = async (agents, data, context) => {
      print(data, context);
      release?.();
      release = null;
      if (agents.includes("codex") && root !== sharedRoot && !hookInstalled(sharedRoot, "codex"))
        console.error(codexWorktreeAdvice(sharedRoot));
      if (agents.includes("claude")) await maintainQuiet("setup");
      if (!agents.length || contains(realpathSync(launchDir), dir) || overlapsAccount(dir)) return;
      const canAsk = interactive && !runsInAgent();
      // Setup is already complete, so canceling only skips this step.
      await setUpWriteAccess(agents, dir, canAsk && (message => confirmPrompt(message).catch(() => false)));
    };
    if (command === "init") {
      if (options.repository) {
        if (!json) console.error("Note: crowdians init --repo is deprecated. Use crowdians init and crowdians link <UUID>.");
        if (switching(options.repository))
          throw new UserError("To switch repositories, run crowdians link in an interactive terminal.");
      }
      const binding = options.repository
        ? await initialRepository(endpoints.apiUrl, options.repository, state.user_id, false)
        : null;
      if (binding) {
        Object.assign(state, binding);
        saveBinding();
      } else save();
      let setupAgents = [];
      if (wizard) {
        setupAgents = await runAgentConnectFlow();
      } else if (options.agents?.length) {
        applyAgents(options.agents.map(agent => [agent, true]));
        setupAgents = options.agents;
      } else if (Array.isArray(options.agents) && options.agents.length === 0) {
        markAgentsDeclined();
      }
      const status = currentHookStatus();
      return await printSetup(setupAgents, {
        root,
        repository: state.repository ?? null,
        agents: status.active,
        ...(status.missing.length && { missing_hooks: status.missing }),
      }, {
        repositoryName: state.repository_name,
        setupAgents,
        activeAgents: status.active,
        missingHooks: status.missing,
        recordMode: recordMode(state),
        declined: status.declined,
      });
    }
    if (command === "link") {
      if (options.show) {
        const status = currentHookStatus();
        return print({
          root,
          repository: state.repository ?? null,
          repository_name: state.repository_name ?? null,
          agents: status.active,
          ...(status.missing.length && { missing_hooks: status.missing }),
        }, {
          activeAgents: status.active,
          missingHooks: status.missing,
          recordMode: recordMode(state),
          declined: status.declined,
          show: true,
        });
      }
      if (!existsSync(file)) save();
      if (switching(options.repository)) {
        if (arg?.startsWith("--repo"))
          throw new UserError("You cannot switch repositories with --repo. Run crowdians link <UUID> or crowdians link in an interactive terminal.");
        if (!interactive || runsInAgent())
          throw new UserError("To switch repositories, run crowdians link in an interactive terminal.");
        checkSwitch(state);
        // Never query the new server about submissions from the previous one.
        if (!endpoints.changed)
          for (const id of Object.keys(state.receipts)) await syncOne(id);
      }
      const owner = endpoints.changed ? undefined : state.user_id;
      const binding = await initialRepository(endpoints.apiUrl, options.repository, owner);
      if (switching(binding.repository)) {
        await confirmSwitch(state, binding, endpoints);
        switchTarget(state, binding, endpoints);
      } else Object.assign(state, binding);
      saveBinding();
      let setupAgents = [];
      if (interactive && !runsInAgent() && !json && recordMode(state) !== "off" && currentHookStatus().unconfigured) {
        try {
          setupAgents = await runAgentConnectFlow();
        } catch (error) {
          if (!(error instanceof UserError && error.message === "Selection canceled.")) {
            console.error(`Repository linked (${binding.repository_name || binding.repository}), but agent setup failed.`);
            throw error;
          }
        }
      }
      const status = currentHookStatus();
      const payload = {
        root,
        ...binding,
        agents: status.active,
        ...(status.missing.length && { missing_hooks: status.missing }),
      };
      const context = {
        repositoryName: binding.repository_name,
        setupAgents,
        activeAgents: status.active,
        missingHooks: status.missing,
        recordMode: recordMode(state),
        declined: status.declined,
      };
      return setupAgents.length ? await printSetup(setupAgents, payload, context) : print(payload, context);
    }
    if (agentWizard) {
      applyAgents(await chooseAgents());
      return await printSetup(enabledAgents(), { agents: enabledAgents() });
    }
    if (command === "hooks" || command === "agent") {
      const legacy = command === "hooks";
      if (args.length !== 3 || !(legacy ? ["on", "off"].includes(extra) : ["add", "remove"].includes(arg)))
        throw new UserError(usage);
      const agent = legacy ? arg : extra;
      const enabled = legacy ? extra === "on" : arg === "add";
      applyAgents([[agent, enabled]], true);
      return await printSetup(enabled ? [agent] : [], { agent, enabled });
    }
    async function notesRoot() {
      // Never use the remote repository ID as the personal store identity.
      state.notes_namespace ??= randomUUID();
      const { home, space } = personalLocation(sharedRoot, state.notes_namespace);
      const path = prospectivePath(home);
      if (!path || [root, sharedRoot].some(checkout => contains(checkout, path)))
        throw new UserError("Keep CROWDIANS_HOME outside the project to store personal notes.");
      const { prepareNotes } = await import("./notes-store.mjs");
      return prepareNotes(home, space);
    }
    if (command === "pause" || command === "resume") {
      const all = command === "resume" && args.length === 2 && arg === "--all";
      if (!all && args.length !== 1) throw new UserError(usage);
      const result = setRecordingPause(state, runningAgent(), command === "pause", all);
      save();
      return print(result);
    }
    if (command === "mode") {
      const scope = args[3];
      if (args.length > 2 && !(args.length === 4 && arg === "auto" && extra === "--scope" &&
          ["essential", "extended"].includes(scope))) throw new UserError(usage);
      if (arg !== undefined && !recordModes.includes(arg)) throw new UserError(usage);
      if (scope === "extended") await notesRoot();
      if (scope) state.record_scope = scope;
      if (arg) {
        state.record_mode = arg;
        save();
      }
      const pausedBy = pauseScope(state, runningAgent());
      return print({ mode: recordMode(state), ...(state.record_scope && { scope: state.record_scope }),
        ...(pausedBy && { paused: true, pausedBy }) });
    }
    if (command === "notes") {
      const first = !state.notes_namespace;
      const folder = await notesRoot();
      if (first) save();
      const { notesCommand, formatNotes } = await import("./notes.mjs");
      const agent = runningAgent();
      const session = quietNote ? recordingSession(agent) : undefined;
      const result = await notesCommand(folder, args.slice(1), { interactive, quiet: quietNote, agent, session, promptUnlocked });
      if (!result) return;
      if (quietNote || json || !process.stdout.isTTY) return print(result, { json: true });
      return console.log(formatNotes(result));
    }
    if (command === "hook") {
      if (!localActivity().agents[arg] || recordMode(state) !== "suggest") return;
      const requestReview = shouldReview(localActivity(), arg, hookInput, fingerprint);
      save();
      if (!requestReview) return;
      return print({
        // Antigravity requires a decision. Anything except "continue" lets the agent stop.
        ...(arg === "antigravity" && { decision: "stop" }),
        systemMessage: "Crowdians: 기록할 만한 결정이 있다면 '기록해줘'라고 요청하세요.",
      });
    }
    async function syncOne(id) {
      requireMutable(id);
      const wasDeleted = state.deleted[id];
      let status;
      try {
        status = await synchronize(state, id, { status: key => remote().status(key) });
      } catch (error) {
        if (error instanceof UserError) throw error;
        throw new UserError("Could not sync " + id + ". Submission paused until the status is verified.");
      }
      if (wasDeleted && !state.deleted[id] && state.drafts[id]) save();
      else persist();
      if (command === "submit") checkSubmissionBase(state, id, status);
      return status;
    }
    const listFlags = command === "list" ? args.slice(1) : [];
    if (listFlags.some(flag => !["--unsent", "--sync"].includes(flag))) throw new UserError(usage);
    if (command === "sync" || listFlags.includes("--sync")) {
      const ids = command === "sync" && arg ? [resolve(arg)] : syncIds(state);
      const result = {};
      for (const id of ids) {
        try { result[id] = await syncOne(id); }
        catch (error) {
          result[id] = error.message;
          if (command === "list") console.error(error.message);
          process.exitCode = 1;
        }
      }
      if (command === "sync") return print(result);
      for (const [id, status] of Object.entries(result)) {
        if (!state.receipts[id] && !state.drafts[id] && !state.history[id]?.length) continue;
        if (["discarded", "deleted"].includes(status))
          console.error(id.slice(0, 8), status === "discarded" ? "Discarded" : "Deleted");
      }
    }
    if (command === "cleanup") {
      const result = cleanup(state, resolve(arg), extra === "--confirm");
      save();
      return print(result);
    }
    if (command === "search") {
      const result = await remote().search(args.slice(1).join(" "));
      if (result.items?.length !== 0) return print(result);
      const unsent = Object.keys(state.drafts).filter(id => !state.deleted[id]).length;
      const pending = Object.entries(state.receipts).filter(([id, receipt]) =>
        !state.deleted[id] && !state.drafts[id] && receipt.state === "pending").length;
      if (!unsent && !pending) return print(result);
      const hint = `Local drafts (${unsent} unsent, ${pending} pending). Check crowdians list or crowdians find <keyword>.`;
      if (json || !process.stdout.isTTY) console.error(hint);
      return print(result, { hint });
    }
    if (command === "read") return print(await remote().read(arg));
    for (const [id, draft] of Object.entries(state.drafts)) {
      if (state.deleted[id] || frozen(id) || draft.batchSize || state.receipts[id]) continue;
      // Earlier clients stored inferred commits without a confirmation marker.
      if (draft.commit && !draft.commitConfirmed) {
        draft.suggestedCommit = draft.commit;
        for (const revision of draft.revisions)
          revision.commits = revision.commits.filter(entry => entry.commit_id !== draft.commit.commit_id);
        delete draft.commit;
      }
      if (draft.worktree === worktree && command !== "checkpoint" && !draft.checkpointOwner && !draft.commit) draft.suggestedCommit ??= firstCommit(draft.start);
    }
    if (command === "checkpoint") {
      const result = checkpoint(state, args.slice(1), runningAgent(), resolve, id => frozen(id) || files?.invalid(id), worktree);
      if (!Array.isArray(result)) save();
      return print(result);
    }
    async function selectCommit(id) {
      const draft = state.drafts[id];
      if (!draft || draft.batchSize) {
        if (commit && !draft?.revisions.at(-1)?.commits.some(entry => entry.commit_id === commit.commit_id))
          throw new UserError("The pending submission cannot change commits. Retry without --commit.");
        return;
      }
      if (commit) return setCommit(draft, commit);
      const candidate = draft.worktree === worktree && draft.suggestedCommit;
      if (candidate && interactive && !args.includes("--yes") &&
          await promptUnlocked(() => confirmPrompt(`Include commit for ${id.slice(0, 8)} · ${clean(candidate.commit_id)} ${clean(candidate.title ?? "")}?`, false)))
        setCommit(draft, candidate);
    }
    if (command === "save") {
      const markdown = readFileSync(0, "utf8");
      checkContent(arg, markdown, { automatic: quiet });
      const revise = extra === "--revise";
      const separate = extra === "--separate-from";
      if (revise && (!quiet || commit || args.length !== 3)) throw new UserError(usage);
      if (separate && (!quiet || commit || args.length !== 4 || !args[3].trim() || args[3].startsWith("--")))
        throw new UserError(usage);
      let editing = extra && !extra.startsWith("--");
      let id = editing ? resolve(extra) : randomUUID();
      const options = saveOptions(separate ? [] : args.slice(editing || revise ? 3 : 2), resolve, id, state.deleted);
      const { distinct, links } = options;
      let { expected } = options;
      if (distinct && (!quiet || editing || expected)) throw new UserError(usage);
      const agent = runningAgent();
      const owner = checkpointOwner(agent);
      const session = quiet ? recordingSession(agent) : undefined;
      // A retry must keep its own conversation's checkpoint and worktree.
      if (!editing && !revise && !separate && !expected && !distinct) {
        const existing = Object.keys(state.drafts).find(key => {
          const draft = state.drafts[key];
          return !state.deleted[key] && !state.receipts[key] && draft.worktree === worktree
            && draft.checkpointOwner === owner
            && (draft.revisions.at(-1).agent ?? draft.agent ?? "unknown") === agent
            && (!commit || (draft.commit?.commit_id === commit.commit_id && draft.checkpointHead === draft.revisions.at(-1).id))
            && sameDraftContent(draft.revisions.at(-1), arg, markdown, links);
        });
        if (existing) id = existing;
      }
      if (quiet) {
        const unsaved = result => console.log(JSON.stringify(result));
        if (!editing) {
          if (Object.keys(state.drafts).some(key => files.invalid(key))) return unsaved(deferred);
          const result = reviewRecording(state, worktree, { title: arg, markdown, links, distinct, commitId: commit?.commit_id, retry: state.drafts[id] && id });
          if (separate) {
            const source = sessionTarget(draftSessionRecords(state, worktree), args[3], session, arg);
            if (!canSeparate(result, source) || source.markdown.trim() === markdown.trim())
              return unsaved(result ?? deferred);
          } else if (revise) {
            if (result?.reason === "duplicate") return unsaved(result);
            const target = sessionTarget(draftSessionRecords(state, worktree), arg, session);
            if (!target) return unsaved(result ?? deferred);
            id = target.id;
            expected = target.head_id;
            editing = true;
          } else if (result) return unsaved(result);
        }
        if (editing) {
          if (!expected) throw new UserError(usage);
          if (state.deleted[id] || recordingStatus(state, id, worktree) !== "local") return unsaved(deferred);
          const previous = state.drafts[id].revisions.at(-1);
          if (uuid(expected) !== previous.id) return unsaved(deferred);
          for (const link of previous.links) {
            if (!links.some(other => link.target_document_id === other.target_document_id)) links.push(link);
          }
          if (links.length > 100 || links.some(link => state.deleted[link.target_document_id])) return unsaved(deferred);
        }
      }
      requireMutable(id);
      if (state.deleted[id]) throw new UserError("This document has been deleted.");
      files.check([id]);
      const draft = state.drafts[id] ?? { start: head(), revisions: [] };
      if (editing && !state.drafts[id] && !state.receipts[id])
        throw new UserError("Unknown draft.");
      const previous = draft.revisions.at(-1);
      const current = editHead(state, id);
      if (editing && !previous) {
        const changed = warnIfRemoteChanged(state, id, visibleItems(state, id).at(-1)?.id);
        if (changed && !expected)
          throw new UserError("Review the latest revision and pass its ID with --expected-head.");
      }
      if (expected || (editing && agent !== "unknown")) {
        if (!editing || !expected)
          throw new UserError(usage);
        if (uuid(expected) !== current)
          throw new UserError("Revision mismatch. Check the latest head_id with crowdians list --json and update --expected-head.");
      }
      const changedCommit = commit && (draft.commit?.commit_id !== commit.commit_id || draft.checkpointHead !== current);
      function finishSave(item, unchanged) {
        if (recordMode(state) === "suggest") markRecorded(localActivity(), agent);
        save();
        files.check([id]);
        const stored = readState().drafts[id]?.revisions.at(-1);
        if (stored?.id !== item.id || stored.markdown !== markdown)
          throw new UserError("Could not verify the saved draft. Check crowdians list before retrying.");
        if (!unchanged) {
          try { event("saved", id, item.id); }
          catch { console.error("Warning: the draft was saved, but the local event log could not be updated."); }
        }
        if (!quiet) {
          const unsent = Object.keys(state.drafts).filter(key => !state.deleted[key]).length;
          return print({ id, head_id: item.id, draft_path: draftPath(dir, id), unsent, ...(unchanged && { unchanged }) });
        }
      }
      const inheritedOrigin = previous?.origin_provider ?? visibleItems(state, id).at(-1)?.origin_provider;
      const origin = provider ?? inheritedOrigin;
      if (!changedCommit && origin === inheritedOrigin && previous && !(provider && previous.inheritedOrigin) && sameDraftContent(previous, arg, markdown, links))
        return finishSave(previous, true);
      const item = revision(
        arg,
        markdown,
        current,
        agent,
      );
      if (origin) item.origin_provider = origin;
      if (origin && !provider) item.inheritedOrigin = true;
      item.links = links;
      if (previous) {
        attachCommit(draft);
        item.commits = [...previous.commits];
        if (draft.commitConfirmed) draft.checkpointHead ??= previous.id;
      }
      if (draft.worktree !== worktree) {
        draft.start = head();
        delete draft.suggestedCommit;
      }
      draft.worktree = worktree;
      draft.checkpointOwner = owner;
      draft.sessionReference = sessionReference(session, id, item.id);
      if (draft.checkpointOwner) delete draft.suggestedCommit;
      draft.revisions.push(item);
      if (commit) setCommit(draft, commit);
      state.drafts[id] = draft;
      return finishSave(item, false);
    }
    if (command === "list" || command === "find") {
      const query = args.slice(1).join(" ").trim();
      if (command === "find" && !query) throw new UserError(usage);
      const matches = command === "find" ? localSearch(query) : null;
      if (forUpdate) {
        const results = [];
        for (const [id, draft] of Object.entries(state.drafts)) {
          if (state.deleted[id]) continue;
          const item = draft.revisions.at(-1);
          if (!matches(item)) continue;
          files?.check([id]);
          results.push({ id, title: item.title, head_id: item.id });
        }
        if (results.length === 1) {
          const [match] = results;
          const { markdown, links } = state.drafts[match.id].revisions.at(-1);
          Object.assign(match, { markdown, links });
        }
        save();
        return print(results, { json: true });
      }
      save();
      const ids = new Set([...Object.keys(state.drafts), ...Object.keys(state.history), ...Object.keys(state.receipts)]);
      return print(
        [...ids].flatMap(id => {
          if (state.deleted[id] || (listFlags.includes("--unsent") && !state.drafts[id])) return [];
          const draft = state.drafts[id] || {};
          const items = visibleItems(state, id);
          const item = items.at(-1);
          if (matches && (!item || !matches(item))) return [];
          if (!item && !state.receipts[id]) return [];
          return [{
            id,
            title: item?.title ?? "No local history",
            draft_path: state.drafts[id] ? draftPath(dir, id) : undefined,
            head_id: editHead(state, id) ?? item?.id,
            ...warnIfRemoteChanged(state, id, item?.id),
            agent: item?.agent ?? agentKind(draft.agent),
            origin_provider: item?.origin_provider,
            saved_at: item?.saved_at,
            revisions: items.length,
            state: state.drafts[id] ? "local" : state.receipts[id]?.state,
            commits: item?.commits,
            local_commit: draft.commit ?? item?.commits?.[0],
            suggestedCommit: draft.worktree === worktree ? draft.suggestedCommit : undefined,
          }];
        }),
        command === "list" ? { hookWarning: hookNotice() } : undefined,
      );
    }
    if (command === "show") {
      const id = resolve(arg);
      const revisions = visibleItems(state, id);
      const remoteChange = warnIfRemoteChanged(state, id, revisions.at(-1)?.id);
      if (!revisions.length) throw new UserError("No local history found.");
      const draft = structuredClone({ ...state.drafts[id], revisions });
      attachCommit(draft);
      save();
      return print({
        repository: state.repository,
        local_commit: draft.commit ?? revisions.at(-1).commits?.[0],
        suggestedCommit: draft.worktree === worktree ? draft.suggestedCommit : undefined,
        ...submission(id, draft.revisions, draft.agent, { local: true }),
        ...remoteChange,
      }, { pending: !state.drafts[id] && state.receipts[id]?.state === "pending" });
    }
    if (command === "discard") {
      const targets = args.slice(1).filter(value => !["--yes", "-y"].includes(value));
      if (targets.length !== 1) throw new UserError(usage);
      const [target] = targets;
      const id = resolve(target);
      if (state.deleted[id]) throw new UserError("This document was deleted. Use crowdians cleanup <ID>.");
      requireMutable(id);
      const { title } = get(id).revisions.at(-1);
      if (interactive && targets.length === args.length - 1 &&
          !await promptUnlocked(() => confirmPrompt(`Discard draft ${id.slice(0, 8)} "${clean(title)}"?`, false), "Review the draft again."))
        throw new UserError("Discard canceled.");
      if (!files.invalid(id)) files.check([id]);
      delete state.drafts[id];
      save();
      event("discarded", id);
      return print({ discarded: target.length === 8 ? id : target });
    }
    if (command === "submit") {
      if (!args.includes("--yes") && !interactive)
        throw new UserError("Review the drafts and repository, then pass --yes to submit non-interactively.");
      const targets = args.slice(1).filter(value => value !== "--yes");
      const retry = targets.length === 1 && targets[0] === "--retry";
      const all = targets.length === 1 && targets[0] === "--all";
      if (!targets.length || (retry && !state.bundle)) throw new UserError(usage);
      const ids = retry ? state.bundle.candidates.map(entry => entry.document_id)
        : all ? Object.keys(state.drafts).filter(id => !state.deleted[id]) : targets.map(resolve);
      if (!ids.length || ids.length > 10 || new Set(ids).size !== ids.length)
        throw new UserError("Select 1 to 10 distinct unsent drafts.");
      if (commit && (all || retry || ids.length !== 1))
        throw new UserError("Use --commit with one draft ID.");
      files.check(ids);
      const target = await verifyTarget(endpoints.apiUrl, state);
      if (!endpoints.previousApiUrl && process.env.CROWDIANS_API_URL) {
        try {
          saveEndpoints(sharedRoot, endpoints, state.repository);
        } catch (error) {
          console.error("Warning: could not save project API URL: " + (error instanceof UserError ? error.message : "check CROWDIANS_HOME permissions."));
        }
      }
      const submitted = (receipt, title, existing = false) =>
        print(receipt, { title, existing, webUrl: endpoints.webUrl, hookWarning: hookNotice() });
      targetLabel = target.label;
      if (!state.user_id) {
        state.user_id = target.user_id;
        save();
      }
      const [id] = ids;
      const linked = state.drafts[id]?.revisions.some(item => item.links.length);
      if (all || retry || ids.length > 1 || linked) {
        if (!retry && state.bundle) throw new UserError("Run crowdians submit --retry to resolve the pending batch first.");
        if (!retry) for (const key of ids) await syncOne(key);
        if (!retry) for (const key of ids) await selectCommit(key);
        const body = retry ? state.bundle : prepareBundle(state, ids, attachCommit);
        const client = remote();
        await confirm(body.candidates);
        files.check(ids);
        const receipt = await sendBundle(state, body, client, save, persist);
        markRecorded(localActivity(), runningAgent());
        persist();
        for (const entry of body.candidates) event("submitted", entry.document_id, entry.head_id);
        return submitted(receipt, body.candidates[0].revisions.at(-1).title);
      }
      const title = visibleItems(state, id).at(-1)?.title;
      const synced = await syncOne(id);
      if (!state.drafts[id] && state.receipts[id])
        return submitted(state.receipts[id], title, true);
      const draft = get(id);
      await selectCommit(id);
      attachCommit(draft);
      await confirm([draft]);
      const total = draft.revisions.length;
      while (draft.revisions.length) {
        files.check([id]);
        draft.batchSize ??= batchLength(draft.revisions);
        save();
        const body = submission(id, draft.revisions.slice(0, draft.batchSize), draft.agent);
        let receipt;
        try {
          receipt = await remote().submit(body);
        } catch (error) {
          // The server stored nothing from this batch, so the draft may still change, for example to join a linked batch.
          if (error.storageFull) {
            delete draft.batchSize;
            save();
            const sent = total - draft.revisions.length;
            if (sent) throw new UserError(`Storage limit reached. ${sent} of ${total} revisions were submitted. ` +
              "The rest stay in your local draft. Free up space on the web, then try again.");
          }
          // Older clients saved batches by count only, so one can exceed the proxy limit.
          if (error.status !== 413) throw error;
          // An earlier attempt may have been stored before its receipt was lost. The server rejects the same
          // head with a different body, so split only while its head is still the base of this batch. Discarding
          // a stored batch on the web also restores that base, so a discarded status cannot rule it out.
          if (synced === "discarded" || (state.receipts[id]?.head_id ?? null) !== body.base_head_id)
            throw new UserError("This batch is too large to resend and may already have reached the server. The local draft was kept. " +
              `Check the document and review queue on the web, copy anything you still need from crowdians show ${id}, then run crowdians discard ${id}.`);
          delete draft.batchSize;
          save();
          if (batchLength(draft.revisions) >= body.revisions.length) throw error;
          continue;
        }
        archiveBatch(state, id, draft.revisions.splice(0, draft.batchSize));
        delete draft.batchSize;
        state.receipts[id] = { ...receipt, registered_head_id: state.receipts[id]?.registered_head_id };
        if (!draft.revisions.length) {
          delete state.drafts[id];
          markRecorded(localActivity(), runningAgent());
        }
        persist();
        event("submitted", id, receipt.head_id);
      }
      return submitted(state.receipts[id], title);
    }
    throw new UserError(usage);
  } finally {
    release?.();
    release = null;
  }
}

// The production proxy rejects submissions over 16 MB. Leave room for the envelope.
function batchLength(revisions) {
  let bytes = 0;
  let count = 0;
  for (const item of revisions.slice(0, 100)) {
    bytes += Buffer.byteLength(JSON.stringify(item)) + 1;
    if (count && bytes > 15_000_000) break;
    count++;
  }
  return count;
}

// Resolve symlinks in the existing prefix even before the account folder exists.
function prospectivePath(path) {
  const full = resolvePath(path);
  for (let parent = full; ; parent = dirname(parent)) {
    try {
      if (lstatSync(parent, { throwIfNoEntry: false }))
        return join(realpathSync(parent), relative(parent, full));
    } catch {
      return null;
    }
    if (parent === dirname(parent)) return null;
  }
}

function contains(parent, child) {
  const path = relative(parent, child);
  return !isAbsolute(path) && path !== ".." && !path.startsWith(".." + sep);
}

function overlapsAccount(dir) {
  const target = prospectivePath(dir);
  if (!target) return true;
  return [join(homedir(), ".crowdians"), accountHome].some(home => {
    if (!home) return false;
    const account = prospectivePath(home);
    return !account || contains(dir, home) || contains(home, dir) ||
      contains(target, account) || contains(account, target);
  });
}

function failureMessage(error) {
  if (error instanceof UserError) return error.message;
  const causes = {
    EACCES: "Permission denied",
    EPERM: "File operation not permitted",
    EROFS: "Read-only file system",
    ENOSPC: "No space left on device",
    ENOENT: "File or directory not found",
    ENOTDIR: "Not a directory",
    EISDIR: "Expected a file but found a directory",
  };
  if (error.path && error.syscall && error.code) {
    const reason = causes[error.code] ?? "File operation failed";
    const path = error.dest ? error.path + " → " + error.dest : error.path;
    const message = `${reason} (${error.code}, ${error.syscall}) ${path}`;
    if (["EPERM", "EACCES", "EROFS"].includes(error.code)) {
      if (command === "notes" || (command === "mode" && args.includes("extended")))
        return message + " Set up the note directory in a regular terminal. Check crowdians doctor --json for notesPath. Never grant access to the entire credentials folder.";
      for (let dir = error.path; dir !== dirname(dir); dir = dirname(dir)) {
        if (basename(dir) !== ".crowdians") continue;
        if (overlapsAccount(dir)) return message + " Check account storage in a regular terminal. Do not grant sandbox access to credentials.";
        return message + "\n" + blockedWriteAdvice(dir);
      }
    }
    return message;
  }
  return "Operation failed. Check your files, settings, and API connection.";
}

// Only an ordinary, successful terminal command may refresh an existing managed plugin.
// Setup has its own consent path. Diagnostics, hooks and automation stay read-only here.
const refreshQuiet = interactive && !runsInAgent() && command &&
  !["quiet", "init", "agent", "hooks", "hook", "doctor", "help", "--version"].includes(command) &&
  !args.some(arg => ["--help", "-h", "--quiet", "--for-update"].includes(arg));
run().then(() => refreshQuiet && maintainQuiet("update")).catch((error) => {
  if (command === "hook") return;
  console.error(failureMessage(error));
  if (["submit", "login", "link", "whoami", "sync"].includes(command)) {
    console.error("Check local configuration with crowdians doctor.");
    if (command === "submit") console.error("Check crowdians list --unsent and crowdians sync before retrying.");
  }
  process.exitCode = 1;
});
