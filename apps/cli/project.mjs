import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
  lstatSync,
  realpathSync,
  rmdirSync,
  unlinkSync,
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { UserError } from "./api.mjs";

export const hash = (value) => createHash("sha256").update(value).digest("hex");
export function localEntry(path, directory = false) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (stat && !(directory ? stat.isDirectory() : stat.isFile() && stat.nlink === 1))
    throw new UserError("Check this local path for links or an unexpected file type. " + path);
  return stat;
}

export function validIgnore(path) {
  return localEntry(path) && /^\*(?:\r?\n)?$/.test(readFileSync(path, "utf8"));
}

export function ensureIgnore(path) {
  try {
    writeFileSync(path, "*\n", { flag: "wx", mode: 0o600 });
  } catch (error) {
    if (error.code !== "EEXIST") throw error;
    if (!validIgnore(path))
      throw new UserError("To keep local records out of Git, leave only * in this file. " + path);
  }
}

export function canonicalRoot(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

function worktreeIdentity(gitDir) {
  const file = join(gitDir, "crowdians-worktree-id");
  if (localEntry(file)) {
    const id = readFileSync(file, "utf8");
    if (!/^[a-f0-9-]{36}$/.test(id)) throw new UserError("Invalid worktree identity: " + file);
    return hash(gitDir + ":" + id);
  }

  // Git keeps the administrative directory across moves. Its ctime changes
  // on commits, so use the stable commondir file for the creation timestamp.
  const dir = lstatSync(gitDir, { bigint: true });
  const marker = lstatSync(join(gitDir, "commondir"), { bigint: true });
  const created = marker.birthtimeNs || marker.ctimeNs;
  if (!marker.isFile() || !created || (!dir.ino && !marker.ino))
    throw new GitDiscoveryError("Cannot reliably identify this worktree. Check Git metadata.");
  return hash([gitDir, dir.ino, marker.ino, created].join(":"));
}

export class GitDiscoveryError extends UserError {}

function gitProject() {
  const top = git("rev-parse", "--show-toplevel");
  if (!top) {
    const bare = git("rev-parse", "--is-bare-repository") === "true";
    if (!bare && git("rev-parse", "--is-inside-git-dir") !== "true") return;
    const metadata = git("rev-parse", "--absolute-git-dir");
    if (!metadata) return;
    // Stop at the nearest Git boundary, including when invoked inside the metadata.
    for (let root = canonicalRoot(process.cwd()); ; root = dirname(root)) {
      if (lstatSync(join(root, ".git"), { throwIfNoEntry: false })) {
        const target = git("-C", root, "rev-parse", "--absolute-git-dir");
        if (target && canonicalRoot(target) === canonicalRoot(metadata)) {
          if (bare) return { root, sharedRoot: root, bareContainer: true };
          if (git("-C", root, "rev-parse", "--is-inside-work-tree") === "true")
            return { root, sharedRoot: root };
        }
        break;
      }
      if (root === dirname(root)) break;
    }
    return;
  }
  const root = canonicalRoot(top);
  const commonPath = git("rev-parse", "--git-common-dir");
  const gitPath = git("rev-parse", "--git-dir");
  if (!commonPath || !gitPath) throw new GitDiscoveryError("Cannot locate the Git directory.");
  const common = canonicalRoot(commonPath);
  const gitDir = canonicalRoot(gitPath);
  if (gitDir === common) return { root, sharedRoot: root };

  // Git hooks export checkout paths that take precedence over -C.
  const env = { ...process.env };
  for (const key of ["GIT_DIR", "GIT_WORK_TREE", "GIT_COMMON_DIR"]) delete env[key];
  // Git can strip a trailing /.git from the primary path of a bare repository.
  if (gitWithEnv(env, "--git-dir=" + common, "rev-parse", "--is-bare-repository") === "true") {
    const parent = dirname(common);
    const marker = join(parent, ".git");
    const legacyRoot = lstatSync(marker, { throwIfNoEntry: false }) &&
      gitWithEnv(env, "-C", parent, "rev-parse", "--absolute-git-dir");
    return { root, sharedRoot: root,
      bareParent: legacyRoot && canonicalRoot(legacyRoot) === common ? parent : undefined };
  }

  // The main checkout may be a submodule with its own core.worktree.
  const configured = git("--git-dir=" + common, "config", "--path", "core.worktree");
  const primary = git("worktree", "list", "--porcelain", "-z").split("\0", 1)[0]
    || git("worktree", "list", "--porcelain").split("\n", 1)[0];
  const sharedRoot = canonicalRoot(configured ? resolve(common, configured)
    : primary.startsWith("worktree ") ? primary.slice(9) : dirname(common));
  // Bare and separate-git-dir repositories can list only metadata as the primary.
  if (sharedRoot === common) return { root, sharedRoot: root };

  const probe = flag => gitWithEnv(env, "-C", sharedRoot, "rev-parse", flag);
  const main = probe("--git-dir");
  if (!main || canonicalRoot(resolve(sharedRoot, main)) !== common
      || probe("--is-inside-work-tree") !== "true")
    throw new GitDiscoveryError("The main Git worktree is unavailable. Check git worktree list.");
  return { root, sharedRoot, gitDir };
}

function hasIndex(root) {
  const dir = join(root, ".crowdians");
  return localEntry(dir, true) && localEntry(join(dir, "state.json"));
}

function separateIndex(repo) {
  for (let path = canonicalRoot(process.cwd()); path !== repo.sharedRoot; path = dirname(path)) {
    if (hasIndex(path)) return path;
    if (path === repo.root || path === dirname(path)) break;
  }
  if (repo.bareParent && !hasIndex(repo.root) && hasIndex(repo.bareParent)) return repo.bareParent;
}

function separateWarning(root, sharedRoot = "a linked worktree") {
  return "Found a separate Crowdians index at " + join(root, ".crowdians") +
    ". Inspect drafts with list and show. Verify a backup, then move the old directory aside. " +
    "Run init in " + sharedRoot + " if needed, then use save to restore missing drafts.";
}

export function activity(state, worktree) {
  if (!worktree) return state;
  state.worktrees ??= {};
  return state.worktrees[worktree] ??= { agents: {} };
}

export function project(initializing, optional = false, initPreview = false) {
  const repo = gitProject();
  const separate = repo && separateIndex(repo);
  const warning = repo?.bareContainer
    ? hasIndex(separate ?? repo.root)
      ? separateWarning(separate ?? repo.root)
      : "Bare repository container. Run init in a linked worktree."
    : separate && separateWarning(separate, repo.sharedRoot);
  if (warning && initializing) throw new UserError(warning);
  let root = separate ?? repo?.root ?? canonicalRoot(process.cwd());
  while (true) {
    const sharedRoot = separate ?? repo?.sharedRoot ?? root;
    if (!repo && lstatSync(join(root, ".git"), { throwIfNoEntry: false }))
      throw new GitDiscoveryError("Cannot inspect this Git checkout. Check Git access before using Crowdians.");
    const dir = join(sharedRoot, ".crowdians");
    const file = join(dir, "state.json");
    const present = localEntry(dir, true);
    const state = present && localEntry(file);
    if (initializing || state) {
      if (initializing && present && ["credentials", "endpoints"].some(name =>
        lstatSync(join(dir, name), { throwIfNoEntry: false })))
        throw new UserError("Initialize the project outside the credentials directory. " + dir);
      if (!present) mkdirSync(dir, { recursive: true, mode: 0o700 });
      localEntry(join(dir, "events.jsonl"));
      localEntry(join(dir, "lock"), true);
      if (initializing) ensureIgnore(join(dir, ".gitignore"));
      const worktree = repo?.gitDir && !warning ? worktreeIdentity(repo.gitDir) : undefined;
      return { root, sharedRoot, worktree, dir, file, warning };
    }
    if (repo || initPreview || dirname(root) === root) {
      if (optional) return null;
      throw new UserError("Run crowdians init in the project root first.");
    }
    root = dirname(root);
  }
}

function replaceText(file, text, mode, verify) {
  const temp = file + "." + randomUUID();
  try {
    writeFileSync(temp, text, { mode, flag: "wx" });
    verify?.();
    renameSync(temp, file);
  } catch (error) {
    if (error.code !== "EEXIST" || error.syscall !== "open") rmSync(temp, { force: true });
    throw error;
  }
}

export function writeJson(file, value) {
  replaceText(file, JSON.stringify(value, null, 2) + "\n", 0o600);
}

function git(...args) {
  return gitWithEnv(process.env, ...args);
}

function gitWithEnv(env, ...args) {
  try {
    return execFileSync("git", args, {
      env: { ...env, GIT_OPTIONAL_LOCKS: "0" },
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trimEnd();
  } catch {
    return "";
  }
}

export const head = () => git("rev-parse", "--verify", "HEAD");
export function fingerprint() {
  const files = git("status", "--porcelain=v1", "--no-renames", "-z")
    .split("\0")
    .filter(Boolean);
  const times = files.map((row) => {
    try {
      return lstatSync(row.slice(3)).mtimeMs;
    } catch {
      return 0;
    }
  });
  return hash(JSON.stringify([head(), files, times]));
}

export function firstCommit(start) {
  if (!start && !head()) return;
  const id = git(
    "rev-list",
    "--first-parent",
    "--reverse",
    start ? start + "..HEAD" : "HEAD",
  ).split("\n")[0];
  if (!id || (start && git("rev-parse", id + "^1") !== start)) return;
  return commitDetails(id);
}

export function verifiedCommit(value) {
  const id = /^[a-f0-9]{4,64}$/i.test(value ?? "") && git("rev-parse", "--verify", value);
  if (!id || !id.startsWith(value.toLowerCase()) || git("cat-file", "-t", id) !== "commit")
    throw new UserError("Provide an unambiguous local Git commit hash.");
  return commitDetails(id);
}

// Only the first line of the message. %s would fold in the rest of the first paragraph.
// Local settings and replace refs must not change what is read for this hash.
export function commitSubject(id) {
  return git("--no-replace-objects", "show", "-s", "--no-show-signature", "--encoding=UTF-8", "--format=%B", id)
    .split("\n")[0].trim();
}

function commitDetails(id) {
  const commit = { commit_id: id, title: commitSubject(id) };
  const remotes = git("remote").split("\n").filter(Boolean);
  if (remotes.length !== 1) return commit;
  const address = git("remote", "get-url", "--all", remotes[0]);
  const match =
    /^(?:https:\/\/github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)([\w-]+\/[\w.-]+?)(?:\.git)?$/.exec(
      address,
    );
  if (!match || ["..", "."].includes(match[1].split("/")[1]) || match[1].endsWith(".git")) return commit;
  return {
    ...commit,
    url: "https://github.com/" + match[1] + "/commit/" + id,
  };
}

// Only migrate unmodified copies of previously distributed skills.
const previousSkillHashes = new Set([
  "4d719e51642f00ebcb74aef14b64b2b447e1b111b712852f74ce4b777979548e",
  "e9f4ff48e9a0fe0a30fe686955903dd20e6b315710bfbfc7f03637162f8b1a49",
  "4e59a1c0f56d32ef08c410729278554c5d36e657df0edf4c4090aa3456b27c41",
  "5d613796e0c265cf4ca4b724371b7569ff9c5c1b213c3c6c5324a40fcea53172",
  "f9bef73ce95bfce2310621da9177ff837ab4c4d40a46978896173390de716aea",
  "376c22a38674231f6d128860f13a5c8e924a6d882737062a387ecc18525ce982",
  "c2fd9e81674acf8276050d6ea68b66f9aba0703dee911714afd94cf11720f621",
  "b25fdc9825ff9ff8bc48f931982f21a7aa9a5ac9f1c0f14c67e2afd3f5e56adb",
  "1399234bc68255ce80c22ce96254e7a4456e12a119038b28f2269cb697905006",
  "42f0d8bf6d53286863a22d67a4fac72e7b1b8fd334de6be6e85200ea17ec8d2f",
  "6b0f984faeddb19bef3f74cd26eb2ade2c04c6f854da695a0f47834d41b29d40",
  "b5d1a658e77e9f0c1d49ecaead5606bb1bfd95f125409da5b75f65f543aa2ab5",
  "073277a5c8bb36bee448ad133aed19d18be2f25e918431eb468d92bad62116a5",
  "b013d419ad8027970912a8081d21a9f76c2957e9bf42c4fb58483bcf3f52af13",
  "fbb5876672538dd37fb98f1c8002a9430926eb0650912dbc05b75e2742d69095",
  "0d9eb3882ca80ebe94cab3e5ada9aa6176b9198da5c74321338f0838211426e5",
  "7b2a2790eb0533dfee2d6d1f6f93dc513ce36461e9cdfd7fbe4cfdb252684ff3",
  "d91c78f59b3c8924d8a5d54e1af79cb202bd23e95955073a7fb2dc40cca9abfb",
  "f6fc8653ed8322737440df967da8a0e9f5fe3bcf852dd532d989faa0477e0680",
  "d6e495130195ccf3cfc53362c8684a59e1b40ca022444bb0e61a4023bbe37288",
  "e16ab4ab4daa824ece083aae0cfa58524bc065446f247316ffbf28d5db996112",
  "7f1598c95cc3e2ac779bdea163d64dfcc914d2ab349d7ee8d4c3ba2b461552f8",
  "63a5fe2c51e43625cabaf862f8fe8c734223fe7373842a5b5db18eaa5501c06c",
  "d05a5f9d5bbe1aba2667b980192df530c104ead1688e3d7a39c3cf15302c4f6e",
  "2d8dc5bb5a5619d2ce07d1abbf2dfa2aebd368285527f22e847ae4b386d8b227",
  "974770182a42fd131a99d90dd758c26081dbbadbcb2739f73697c8b1baddc4df",
  "c6a0ccb786e40414f63d758ada72d1e25a12acdd3195e9b11eca9bdd81417df0",
  "4db2dbef3539d507b43c5e9df7c4699d4ae295870d3921dc4c1ce90293e60063",
  "70eb3f68e64097d8e30f30cff80bd65a4bb6e83fd8764ff8e8dacc144bc01f39",
  "7da221e99bd97823d224334a01a72c790bc7d9c61996cbcb8f08ad93f0c6d48a",
  "5f9bde80c551f7ab7b3f32b0136a4852cf832a1661d7cf2cfcbd7580cfefd8c0",
  "16508d460f7b5e92bd47e16c8753f89cfbd59c99ce86bad4ea9d5323c7a1bd3a",
  "d2beb57a2a1617fad9be11ecc603b0e3d805efa339d6a26e8d01b85ffa96c82e",
  "eb3264ca76f020f6a824caef473678c45674ed4db45bdb664f9348d6e3ebfd21",
  "800250eab58ce5436f4e166f44e6f989e28b1e92285470925faf7d5bc5ac3cda",
]);

const hookEvents = agent => ["Stop", agent === "antigravity" ? "PreInvocation" : "UserPromptSubmit"];
const sessionFlag = " --session-context";

function readSkill(root, agent) {
  let folder = root;
  for (const part of [agent === "claude" ? ".claude" : ".agents", "skills", "crowdians-record"]) {
    folder = join(folder, part);
    localEntry(folder, true);
  }
  const file = join(folder, "SKILL.md");
  const source = readFileSync(new URL("./SKILL.md", import.meta.url), "utf8");
  if (!localEntry(file)) return { file, source, status: "missing", installed: null };
  const installed = readFileSync(file, "utf8");
  const status = installed === source ? "current" : previousSkillHashes.has(hash(installed)) ? "outdated" : "custom";
  return { file, source, status, installed };
}

export function skillStatus(root, agent) {
  try { return readSkill(root, agent).status; }
  catch { return "unreadable"; }
}

function planHook(agent, enabled) {
  if (!["codex", "claude", "antigravity"].includes(agent))
    throw new UserError("Choose claude, codex, or antigravity.");
  const google = agent === "antigravity";
  const folder = google ? ".agents" : "." + agent;
  const file = join(
    folder,
    agent === "claude" ? "settings.local.json" : "hooks.json",
  );
  localEntry(folder, true);
  const before = localEntry(file) ? readFileSync(file, "utf8") : null;
  if (!enabled && before === null) return;
  let config;
  try { config = before === null ? {} : JSON.parse(before); }
  catch { throw new UserError("Check the JSON in " + file + "."); }
  if (!config || typeof config !== "object" || Array.isArray(config))
    throw new UserError("Check the format of the existing settings.");
  const name = google ? "crowdians-record" : "hooks";
  const section = config[name] ?? {};
  if (typeof section !== "object" || Array.isArray(section))
    throw new UserError("Check the format of the existing hook settings.");
  const command = "crowdians hook " + agent;
  const reuse = process.env.CROWDIANS_EXPERIMENTAL_CONTEXT === "1";
  for (const event of [...hookEvents(agent), "SessionStart"]) {
    if (event === "SessionStart" && !Array.isArray(section[event]) && !(enabled && reuse)) continue;
    if (section[event] != null && !Array.isArray(section[event]))
      throw new UserError("Check the format of the existing hook settings.");
    const managed = hook => hook.command === command + sessionFlag ||
      (event !== "SessionStart" && hook.command === command);
    const hook = { type: "command", command: command + (reuse ? sessionFlag : "") };
    const groups = section[event] ?? [];
    // Codex keys approvals by file, event and position. Reinstalling an unchanged
    // hook must not move it past hooks the user has added since installation.
    if (agent === "codex" && enabled && (reuse || event !== "SessionStart") &&
        groups.some(group => !group.matcher && group.hooks?.some(item => item.type === "command" && item.command === hook.command)) &&
        groups.flatMap(group => group.hooks ?? []).filter(managed).length === 1) continue;
    const entries = groups.flatMap((group) => {
      if (google) return managed(group) ? [] : [group];
      if (!group.hooks?.some(managed)) return [group];
      const hooks = group.hooks.filter(hook => !managed(hook));
      return hooks.length ? [{ ...group, hooks }] : [];
    });
    if (enabled && (reuse || event !== "SessionStart")) entries.push(google ? hook : { hooks: [hook] });
    if (entries.length) section[event] = entries;
    else delete section[event];
  }
  if (Object.keys(section).length) config[name] = section;
  else delete config[name];
  return { file, before, after: JSON.stringify(config, null, 2) + "\n" };
}

// Codex and Antigravity share a single skill. Plan its final state once, even
// when one is being removed and the other enabled in the same selection.
function planSkill(owners, changes, agents) {
  if (!owners.some(name => changes.has(name))) return;
  const enabled = owners.some(name => changes.get(name));
  if (!enabled && owners.some(name => !changes.has(name) && agents[name])) return;
  let skill;
  try { skill = readSkill(".", owners[0]); }
  catch (error) {
    if (enabled) throw error;
    console.error("Warning: left the crowdians-record skill in place. Check its file permissions or links.");
    return;
  }
  const { file, source, status, installed } = skill;
  if (status === "custom") {
    if (!enabled) return;
    if (!owners.some(name => agents[name]))
      throw new UserError("A custom skill named crowdians-record already exists. Check " + file + ".");
    console.error("Warning: kept your custom crowdians-record skill. Check its automatic recording instructions.");
    return;
  }
  return { file, before: installed, after: enabled ? source : null };
}

function writeHookChange({ file, before, after, mode }) {
  const check = () => {
    if ((localEntry(file) ? readFileSync(file, "utf8") : null) !== before)
      throw new UserError("Settings changed during setup. Check " + file + ".");
  };
  if (after === null) {
    check();
    unlinkSync(file);
    return;
  }
  replaceText(file, after, mode, check);
}

export function applyHooks(changes, agents, commit) {
  const edits = [];
  const selected = new Map();
  for (const [agent, enabled] of changes) {
    const hook = planHook(agent, enabled);
    // A missing hook file still counts as opting out of the shared skill.
    selected.set(agent, enabled);
    if (hook) edits.push(hook);
  }
  for (const owners of [["claude"], ["codex", "antigravity"]]) {
    const skill = planSkill(owners, selected, agents);
    if (skill) edits.unshift(skill);
  }

  // All conflicts have been checked. If the filesystem or index write fails,
  // restore only our own changes, never a concurrent edit.
  const written = [];
  const created = new Set();
  try {
    for (const edit of edits) {
      if (edit.before === edit.after) continue;
      for (let dir = dirname(edit.file); dir !== "." && !localEntry(dir, true); dir = dirname(dir))
        created.add(dir);
      mkdirSync(dirname(edit.file), { recursive: true });
      edit.mode = (localEntry(edit.file)?.mode ?? 0o600) & 0o777;
      writeHookChange(edit);
      written.push(edit);
    }
    commit();
  } catch (error) {
    const changed = [];
    for (const edit of written.reverse()) {
      try { writeHookChange({ ...edit, before: edit.after, after: edit.before }); }
      catch { changed.push(edit.file); }
    }
    for (const dir of [...created].sort((a, b) => b.length - a.length)) {
      try { rmdirSync(dir); } catch { /* Preserve non-empty directories. */ }
    }
    if (changed.length) throw new UserError("Could not restore all hook settings. Check " + changed.join(", ") + ".");
    throw error;
  }
}

export function hookInstalled(root, agent, sessionOnly = false) {
  const google = agent === "antigravity";
  const folder = join(root, google ? ".agents" : "." + agent);
  const file = join(folder, agent === "claude" ? "settings.local.json" : "hooks.json");
  try {
    if (!lstatSync(folder).isDirectory() || !lstatSync(file).isFile()) return false;
    const settings = JSON.parse(readFileSync(file, "utf8"));
    const groups = settings[google ? "crowdians-record" : "hooks"];
    const has = (event, suffix) => groups[event]?.some(group => (google ? [group] : group.hooks ?? [])
      .some(hook => hook.command === "crowdians hook " + agent + suffix));
    return (!sessionOnly && hookEvents(agent).every(event => has(event, ""))) ||
      [...hookEvents(agent), "SessionStart"].every(event => has(event, sessionFlag));
  } catch { return false; }
}

export function worktreeHookStatus(root, currentAgents = {}) {
  const names = ["claude", "codex", "antigravity"];
  const registered = [];
  const active = [];
  const missing = [];
  const unregisteredInstalled = [];
  for (const agent of names) {
    const installed = root ? hookInstalled(root, agent) : false;
    if (currentAgents?.[agent]) {
      registered.push(agent);
      if (installed) active.push(agent);
      else missing.push(agent);
    } else if (installed) {
      unregisteredInstalled.push(agent);
    }
  }
  const entries = Object.keys(currentAgents ?? {});
  const unconfigured = entries.length === 0;
  const declined = !unconfigured && registered.length === 0 && entries.every(key => currentAgents[key] === null);
  return { registered, active, missing, unregisteredInstalled, unconfigured, declined };
}
