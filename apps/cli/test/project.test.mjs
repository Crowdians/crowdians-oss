import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, renameSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { hash } from "../project.mjs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));

function workspace(t) {
  const home = mkdtempSync(join(tmpdir(), "crowdians-project-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, "repo");
  mkdirSync(root);
  const env = { PATH: process.env.PATH, HOME: home, CROWDIANS_HOME: join(home, "auth") };
  const run = (cwd, ...args) => spawnSync(process.execPath, [cli, ...args],
    { cwd, env, input: "body", encoding: "utf8" });
  return { root, env, run, dir: join(root, ".crowdians") };
}

test("saved drafts survive event log failure and an identical retry, without merging different links", t => {
  const { root, dir, run, env } = workspace(t);
  assert.equal(run(root, "init").status, 0);
  const mock = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
    fs.appendFileSync = () => { throw new Error("log unavailable") };
    syncBuiltinESMExports();`;
  const result = spawnSync(process.execPath,
    ["--import", "data:text/javascript," + encodeURIComponent(mock), cli, "save", "A"],
    { cwd: root, env, input: "body", encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /draft was saved.*event log/);
  const saved = JSON.parse(result.stdout);
  assert.equal(readFileSync(saved.draft_path, "utf8"), "body");
  assert.deepEqual(JSON.parse(run(root, "save", "A").stdout), { ...saved, unchanged: true });
  const linked = JSON.parse(run(root, "save", "A", "--link", saved.id).stdout);
  assert.notEqual(linked.id, saved.id);
  assert.equal(JSON.parse(run(root, "save", "A", "--link", saved.id).stdout).id, linked.id);
  assert.equal(readdirSync(join(dir, "drafts")).length, 2);
});

test("doctor reports missing and unindexed files without changing either, list restores only known files", t => {
  const { root, dir, run } = workspace(t);
  run(root, "init");
  const saved = JSON.parse(run(root, "save", "A").stdout);
  const orphan = join(dir, "drafts", "manual.md");
  renameSync(saved.draft_path, orphan);
  const before = readFileSync(join(dir, "state.json"), "utf8");
  const { issues } = JSON.parse(run(root, "doctor", "--json").stdout);
  assert.ok(issues.some(i => i.code === "DRAFT_FILE_MISSING"));
  assert.ok(issues.some(i => i.code === "UNINDEXED_MARKDOWN"));
  assert.equal(existsSync(saved.draft_path), false);
  assert.equal(readFileSync(join(dir, "state.json"), "utf8"), before);
  assert.deepEqual(JSON.parse(run(root, "list").stdout).map(r => r.id), [saved.id]);
  assert.equal(readFileSync(orphan, "utf8"), "body");
  assert.equal(readFileSync(saved.draft_path, "utf8"), "body");
});

test("find matches all normalized terms across title and latest body in any order", t => {
  const { root, run } = workspace(t);
  run(root, "init");
  const saved = JSON.parse(run(root, "save", "배송비 표시").stdout);
  run(root, "save", "other");
  writeFileSync(saved.draft_path, "사용자가 결제 전에 표시하기로 결정했다. VAT 포함");
  const find = (...terms) => JSON.parse(run(root, "find", ...terms).stdout).map(r => r.id);
  assert.deepEqual(find("배송비 결정"), [saved.id]);
  assert.deepEqual(find("vat", "배송비".normalize("NFD")), [saved.id]);
  assert.deepEqual(find("배송비 body"), []);
  assert.equal(run(root, "find", "   ").status, 1);
});

test("init isolates local state from Git and nested saves use the same project", t => {
  const { root, env, run, dir } = workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
  git("init", "-q");
  const exclude = join(root, ".git/info/exclude");
  writeFileSync(exclude, "# unchanged\n");
  assert.equal(run(root, "init").status, 0);
  assert.equal(readFileSync(join(dir, ".gitignore"), "utf8"), "*\n");
  assert.equal(git("status", "--porcelain", "-uall"), "");
  const child = join(root, "child");
  mkdirSync(child);
  assert.equal(run(child, "save", "nested").status, 0);
  assert.equal(JSON.parse(run(root, "list").stdout).length, 1);
  assert.ok(existsSync(join(dir, "events.jsonl")));
  assert.ok(!existsSync(env.CROWDIANS_HOME));
  assert.ok(!existsSync(join(root, ".gitignore")));
  assert.equal(readFileSync(exclude, "utf8"), "# unchanged\n");
  git("add", ".");
  assert.equal(git("ls-files"), "");
});

test("init preserves a leading-space ignore rule and refuses to create state", t => {
  const { root, dir, run, env } = workspace(t);
  execFileSync("git", ["init", "-q"], { cwd: root, env });
  mkdirSync(dir);
  const ignore = join(dir, ".gitignore");
  writeFileSync(ignore, " *\n");
  const result = run(root, "init");
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes(ignore));
  assert.equal(readFileSync(ignore, "utf8"), " *\n");
  assert.ok(!existsSync(join(dir, "state.json")));
});

test("init accepts an existing wildcard with no newline, LF or CRLF", t => {
  const { root, dir, run, env } = workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
  git("init", "-q");
  mkdirSync(dir);
  const ignore = join(dir, ".gitignore");
  for (const rule of ["*", "*\n", "*\r\n"]) {
    writeFileSync(ignore, rule);
    const result = run(root, "init");
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(ignore, "utf8"), rule);
    assert.equal(git("status", "--porcelain", "-uall"), "");
  }
});

test("init rejects links including dangling local files", t => {
  const { root, dir, run } = workspace(t);
  for (const name of ["", "state.json", "events.jsonl", ".gitignore", "lock"]) {
    const path = join(dir, name);
    symlinkSync(join(root, "outside"), path);
    assert.match(run(root, "init").stderr, /links or an unexpected file type/);
    rmSync(path);
    if (!name) mkdirSync(dir);
  }
});

test("permission errors identify the cause and affected path", t => {
  const { root, env } = workspace(t);
  for (const code of ["EACCES", "EPERM"]) {
    const mock = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
      fs.mkdirSync = path => { throw Object.assign(new Error(), { code: "${code}", syscall: "mkdir", path }); };
      syncBuiltinESMExports();`;
    const result = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(mock), cli, "init"],
      { cwd: root, env, encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(code));
    assert.match(result.stderr, /Permission denied|not permitted/);
    assert.match(result.stderr, /repo[/\\]\.crowdians/);
  }
});

test("init preserves an existing credentials directory", t => {
  const { root, dir, run } = workspace(t);
  mkdirSync(dir);
  writeFileSync(join(dir, "credentials"), "{}", { mode: 0o600 });
  assert.match(run(root, "init").stderr, /credentials directory/);
  assert.ok(!existsSync(join(dir, "state.json")));
  assert.ok(!existsSync(join(dir, ".gitignore")));
});

function worktrees(t) {
  const context = workspace(t);
  const { root, env, run } = context;
  const git = (cwd, ...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" }).trim();
  const branch = join(root, "..", "linked");
  git(root, "init", "-q");
  git(root, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base");
  git(root, "worktree", "add", "--detach", "-q", branch);
  function read(cwd, ...args) {
    const result = run(cwd, ...args);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }
  return { ...context, branch, git, read };
}

test("doctor distinguishes a new worktree from an explicitly disabled agent", t => {
  const { root, branch, read } = worktrees(t);
  read(root, "init", "--agent", "codex");
  const missing = cwd => read(cwd, "doctor", "--json").issues.filter(i => i.code === "HOOK_NOT_ENABLED");
  assert.match(missing(branch)[0].action, /crowdians agent add codex/);
  read(branch, "agent", "add", "codex");
  assert.deepEqual(missing(branch), []);
  read(branch, "agent", "remove", "codex");
  assert.deepEqual(missing(branch), []);
  read(branch, "agent", "add", "claude");
  assert.match(missing(root)[0].action, /crowdians agent add claude/);
});

test("Codex approval follows the loaded checkout while recording stays worktree-local", t => {
  const { root, branch, env, run, read } = worktrees(t);
  const check = () => read(branch, "doctor", "--check-codex", "--json");
  const bin = join(env.HOME, "bin");
  mkdirSync(bin);
  env.PATH = bin + ":" + env.PATH;
  env.MAIN = realpathSync(root);
  env.LINKED = realpathSync(branch);
  writeFileSync(join(bin, "codex"), `#!/usr/bin/env node
require("node:readline").createInterface({ input: process.stdin }).on("line", line => {
  const { id, method, params } = JSON.parse(line);
  if (method === "initialize") console.log(JSON.stringify({ id, result: {} }));
  if (method !== "hooks/list") return;
  if (params.cwds[0] !== process.env.LINKED) process.exit(1);
  const main = process.env.MAIN + "/.codex/hooks.json";
  const linked = process.env.LINKED + "/.codex/hooks.json";
  const hooks = ["userPromptSubmit", "stop", "sessionStart"].map(eventName => ({
    sourcePath: process.env.SOURCE === "linked" || (process.env.SOURCE === "split" && eventName === "stop") ? linked : main,
    command: "crowdians hook codex" + (process.env.SOURCE === "linked" ? "" : " --session-context"),
    eventName, enabled: true, trustStatus: process.env.STATUS || "trusted"
  }));
  console.log(JSON.stringify({ id, result: { data: [{ hooks }] } }));
});`, { mode: 0o755 });
  const setup = run(branch, "init", "--agent", "codex");
  assert.match(setup.stderr, /main checkout.*crowdians agent add codex/);
  const missing = check();
  assert.equal(missing.codexHookTrust, "not_loaded");
  assert.ok(missing.issues.find(i => i.code === "CODEX_HOOK_NOT_LOADED").action.includes(env.MAIN));
  assert.equal(existsSync(join(root, ".codex/hooks.json")), false);
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  read(root, "agent", "add", "codex");
  delete env.CROWDIANS_EXPERIMENTAL_CONTEXT;
  assert.equal(check().codexHookTrust, "trusted");
  env.STATUS = "modified";
  assert.equal(check().codexHookTrust, "needs_review");
  delete env.STATUS;
  env.SOURCE = "linked";
  assert.equal(check().codexHookTrust, "trusted");
  env.SOURCE = "split";
  assert.equal(check().codexHookTrust, "unknown");
  delete env.SOURCE;
  read(branch, "agent", "remove", "codex");
  const mainOnly = check();
  assert.equal(mainOnly.codexHookTrust, "trusted");
  assert.deepEqual(mainOnly.hooks, {});
  assert.ok(mainOnly.issues.some(i => i.code === "HOOK_NOT_ENABLED" && i.action.includes("this worktree")));
});

test("linked worktrees share drafts, mode and history but isolate hooks and checkpoints", t => {
  const { root, branch, dir, env, read, run, git } = worktrees(t);
  env.CODEX_THREAD_ID = "same-conversation";
  read(branch, "init", "--agent", "codex");
  assert.equal(existsSync(join(branch, ".crowdians")), false);
  assert.ok(existsSync(join(dir, "state.json")));
  assert.deepEqual(read(root, "doctor", "--json").hooks, {});
  assert.deepEqual(read(branch, "doctor", "--json").hooks, { codex: true });
  read(root, "mode", "suggest");
  assert.equal(read(branch, "mode").mode, "suggest");
  const a = read(branch, "save", "Linked draft");
  const b = read(root, "save", "Main draft");
  assert.equal(read(branch, "list").length, 2);
  assert.equal(read(root, "find", "Linked")[0].id, a.id);
  assert.deepEqual(read(root, "checkpoint", "--pending").map(d => d.id), [b.id]);
  assert.deepEqual(read(branch, "checkpoint", "--pending").map(d => d.id), [a.id]);
  const commit = git(root, "rev-parse", "HEAD");
  assert.equal(run(root, "checkpoint", commit, a.id + "@" + a.head_id).status, 1);
  read(branch, "checkpoint", commit, a.id + "@" + a.head_id);
  writeFileSync(a.draft_path, "Edited in a local folder");
  const revised = read(root, "show", a.id).revisions;
  assert.equal(revised.length, 2);
  assert.equal(revised[1].parent_id, a.head_id);
  assert.equal(revised[1].markdown, "Edited in a local folder");
  assert.equal(revised[1].commits[0].commit_id, commit);
  assert.equal(read(branch, "checkpoint", "--pending")[0].head_id, revised[1].id);
  assert.match(run(branch, "save", "Old", a.id, "--expected-head", a.head_id).stderr, /Revision mismatch/);
  git(root, "worktree", "remove", "--force", branch);
  assert.equal(read(root, "show", a.id).head_id, revised[1].id);
  assert.equal(git(root, "status", "--porcelain"), "");
  read(root, "discard", a.id, "--yes");
  assert.equal(existsSync(a.draft_path), false);
});

test("nested clone never inherits the parent index and older linked state is not overwritten", t => {
  const { root, branch, git, read, run } = worktrees(t);
  read(root, "init");
  read(root, "save", "private");
  const clone = join(root, "clone");
  git(root, "clone", "-q", root, clone);
  assert.match(run(clone, "list").stderr, /init/);
  read(clone, "init");
  assert.deepEqual(read(clone, "list"), []);
  mkdirSync(join(branch, ".crowdians"));
  const file = join(branch, ".crowdians/state.json");
  writeFileSync(file, "{}");
  assert.match(run(branch, "init").stderr, /separate Crowdians index/);
  assert.equal(readFileSync(file, "utf8"), "{}");
});

test("editable Markdown is confined to local files and invalid edits cannot replace prior revisions", t => {
  const { root, dir, run } = workspace(t);
  run(root, "init");
  const { id, draft_path } = JSON.parse(run(root, "save", "A").stdout);
  const index = join(dir, "state.json");
  const before = readFileSync(index, "utf8");
  writeFileSync(draft_path, " ");
  assert.match(run(root, "show", id).stderr, /Markdown body/);
  assert.equal(readFileSync(index, "utf8"), before);
  rmSync(draft_path);
  symlinkSync(index, draft_path);
  assert.match(run(root, "list").stderr, /links or an unexpected/);
  assert.equal(readFileSync(index, "utf8"), before);
});

test("recovery: Git without worktree -z shares the main checkout and resets recreated identities", t => {
  const { root, branch, git, env, read } = worktrees(t);
  const shim = join(root, "..", "git");
  writeFileSync(shim, '#!/bin/sh\nif [ "$*" = "worktree list --porcelain -z" ]; then exit 129; fi\nPATH="$ORIGINAL_PATH" exec git "$@"\n', { mode: 0o755 });
  env.ORIGINAL_PATH = env.PATH;
  env.PATH = join(root, "..") + ":" + env.PATH;
  read(root, "init");
  read(branch, "agent", "add", "codex");
  const a = read(branch, "save", "Old");
  assert.equal(read(root, "list")[0].id, a.id);
  git(root, "worktree", "remove", "--force", branch);
  git(root, "worktree", "add", "--detach", "-q", branch);
  assert.deepEqual(read(branch, "doctor", "--json").hooks, {});
  assert.deepEqual(read(branch, "checkpoint", "--pending"), []);
});

test("recovery: separate Git metadata never becomes the main draft folder", t => {
  const { root, dir, env, run } = workspace(t);
  const metadata = join(root, "..", "metadata");
  execFileSync("git", ["init", "-q", "--separate-git-dir", metadata], { cwd: root, env });
  assert.equal(run(root, "init").status, 0);
  assert.ok(existsSync(join(dir, "state.json")));
  assert.ok(!existsSync(join(metadata, ".crowdians")));
});

test("recovery: nested and linked legacy indexes remain readable without migration", t => {
  const { root, branch, read, run, dir } = worktrees(t);
  const nested = join(root, "packages/a");
  mkdirSync(nested, { recursive: true });
  for (const cwd of [nested, branch]) {
    const local = join(cwd, ".crowdians");
    mkdirSync(local);
    const file = join(local, "state.json");
    const original = JSON.stringify({ drafts: {}, agents: {}, receipts: {} });
    writeFileSync(file, original);
    assert.ok(run(cwd, "init").stderr.includes(local));
    assert.deepEqual(read(cwd, "list"), []);
    assert.ok(read(cwd, "doctor", "--json").issues.some(i => i.code === "SEPARATE_INDEX"));
    assert.equal(readFileSync(file, "utf8"), original);
    assert.ok(!existsSync(dir));
  }
});

for (const layout of ["bare", "separate-git-dir"]) {
  test("Git checkout discovery: local index for " + layout + " linked checkout", t => {
    const { root, env, run } = workspace(t);
    const metadata = join(root, "..", "metadata");
    const linked = join(root, "..", "linked");
    const git = (cwd, ...args) => execFileSync("git", args, { cwd, env });
    git(root, "init", "-q", ...(layout === "bare" ? [] : ["--separate-git-dir", metadata]));
    git(root, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base");
    if (layout === "bare") git(root, "clone", "-q", "--bare", root, metadata);
    git(layout === "bare" ? metadata : root, "worktree", "add", "-q", "--detach", linked);
    const init = run(linked, "init", "--no-agent");
    assert.equal(init.status, 0, init.stderr);
    const saved = run(linked, "save", "Local");
    assert.equal(saved.status, 0, saved.stderr);
    assert.equal(JSON.parse(run(linked, "list").stdout)[0].id, JSON.parse(saved.stdout).id);
    assert.ok(existsSync(join(linked, ".crowdians/state.json")));
    assert.ok(!existsSync(join(metadata, ".crowdians")));
    assert.ok(!existsSync(join(root, ".crowdians")));
  });
}

test("Git checkout discovery: post-commit reads the shared index from a linked checkout", t => {
  const { root, branch, env, git, read } = worktrees(t);
  read(root, "init", "--no-agent");
  const draft = read(branch, "save", "Linked");
  env.CLI_NODE = process.execPath;
  env.CLI_PATH = cli;
  const hooks = join(root, ".git", "hooks");
  mkdirSync(hooks, { recursive: true });
  writeFileSync(join(hooks, "post-commit"),
    '#!/bin/sh\n"$CLI_NODE" "$CLI_PATH" checkpoint --pending > hook-result.json 2>&1\n', { mode: 0o755 });
  git(branch, "-c", "core.hooksPath=" + hooks, "-c", "user.name=Test",
    "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "trigger");
  const result = readFileSync(join(branch, "hook-result.json"), "utf8");
  assert.equal(JSON.parse(result)[0].id, draft.id);
  assert.ok(!existsSync(join(branch, ".crowdians")));
});

for (const name of [".git", ".bare"]) {
  test("bare recovery: " + name + " container and existing parent index", t => {
    const { root, dir, env, run } = workspace(t);
    const metadata = join(root, name);
    const linked = join(root, "main");
    const git = (...args) => execFileSync("git", args, { cwd: root, env });
    run(root, "init", "--no-agent");
    const old = JSON.parse(run(root, "save", "Legacy").stdout);
    const index = join(dir, "state.json");
    const original = readFileSync(index, "utf8");
    const source = join(root, "..", "source");
    git("init", "-q", source);
    git("-C", source, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base");
    git("clone", "-q", "--bare", source, metadata);
    if (name === ".bare") writeFileSync(join(root, ".git"), "gitdir: .bare\n");
    git("-C", metadata, "worktree", "add", "-q", "--detach", linked);
    for (const cwd of [root, linked]) {
      const list = run(cwd, "list");
      assert.equal(list.status, 0, list.stderr);
      assert.equal(JSON.parse(list.stdout)[0].id, old.id);
      assert.equal(JSON.parse(run(cwd, "doctor", "--json").stdout).indexPath, realpathSync(index));
      assert.equal(run(cwd, "init", "--no-agent").status, 1);
    }
    assert.equal(readFileSync(index, "utf8"), original);
    renameSync(dir, join(root, "backup"));
    env.GIT_WORK_TREE = linked;
    env.GIT_DIR = join(metadata, "worktrees", "main");
    const init = run(linked, "init", "--no-agent");
    assert.equal(init.status, 0, init.stderr);
    assert.equal(run(linked, "save", "New").status, 0);
    assert.ok(existsSync(join(linked, ".crowdians/state.json")));
    assert.ok(!existsSync(dir));
  });
}

test("bare subdirectories resolve the same read-only index in notes and Git metadata", t => {
  const { root, dir, env, run } = workspace(t);
  run(root, "init", "--no-agent");
  const old = JSON.parse(run(root, "save", "Legacy").stdout);
  const index = join(dir, "state.json");
  const original = readFileSync(index, "utf8");
  const notes = join(root, "notes", "nested");
  mkdirSync(notes, { recursive: true });
  for (const name of [".git", ".bare"]) {
    const metadata = join(root, name);
    execFileSync("git", ["init", "-q", "--bare", metadata], { cwd: root, env });
    if (name === ".bare") writeFileSync(join(root, ".git"), "gitdir: .bare\n");
    for (const cwd of [notes, metadata]) {
      const result = run(cwd, "show", old.id);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(JSON.parse(result.stdout).head_id, old.head_id);
      const report = JSON.parse(run(cwd, "doctor", "--json").stdout);
      assert.equal(report.indexPath, realpathSync(index));
      assert.ok(report.issues.some(issue => issue.code === "SEPARATE_INDEX"));
      assert.equal(run(cwd, "save", "Blocked").status, 1);
    }
    rmSync(metadata, { recursive: true });
  }
  assert.equal(readFileSync(index, "utf8"), original);
});

test("account discovery: ordinary Git metadata resolves the checkout and bare guidance includes backup", t => {
  const { root, env, run } = workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, env });
  git("init", "-q");
  run(root, "init", "--no-agent");
  const draft = JSON.parse(run(root, "save", "Existing").stdout);
  const cwd = join(root, ".git", "objects");
  assert.equal(JSON.parse(run(cwd, "list").stdout)[0].id, draft.id);
  git("config", "core.bare", "true");
  const result = run(root, "list");
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Verify a backup.*move the old directory aside.*Run init in a linked worktree.*save/);
});

test("sandbox identity: moves preserve ownership, recreation resets it without Git writes", t => {
  const { root, branch, git, read, dir } = worktrees(t);
  const metadata = git(branch, "rev-parse", "--absolute-git-dir");
  const files = readdirSync(metadata);
  read(branch, "init", "--no-agent");
  const draft = read(branch, "save", "Shared");
  const before = readdirSync(dir);
  assert.equal(read(branch, "doctor", "--check-write", "--json").indexWritable, true);
  assert.deepEqual(readdirSync(dir), before);
  assert.deepEqual(readdirSync(metadata), files);
  const moved = branch + "-moved";
  git(root, "worktree", "move", branch, moved);
  git(moved, "-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "after move");
  assert.equal(read(moved, "checkpoint", "--pending")[0].id, draft.id);
  git(root, "worktree", "remove", moved);
  git(root, "worktree", "add", "--detach", "-q", branch);
  assert.deepEqual(read(branch, "checkpoint", "--pending"), []);
  assert.equal(read(branch, "list")[0].id, draft.id);
  assert.ok(!existsSync(join(metadata, "crowdians-worktree-id")));
});

test("sandbox identity: reuse legacy UUID without replacing it", t => {
  const { branch, git, read, dir } = worktrees(t);
  const metadata = realpathSync(git(branch, "rev-parse", "--absolute-git-dir"));
  const file = join(metadata, "crowdians-worktree-id");
  const id = "73b31b31-42d2-4510-ab97-080b797dcf68";
  writeFileSync(file, id);
  read(branch, "init", "--no-agent");
  const draft = read(branch, "save", "Legacy");
  const state = JSON.parse(readFileSync(join(dir, "state.json"), "utf8"));
  assert.equal(state.drafts[draft.id].worktree, hash(metadata + ":" + id));
  assert.equal(readFileSync(file, "utf8"), id);
});

test("review: changed device number keeps ownership after remount", t => {
  const { branch, env, read } = worktrees(t);
  read(branch, "init", "--no-agent");
  const draft = read(branch, "save", "Stable");
  const mock = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
    const stat = fs.lstatSync;
    fs.lstatSync = (...args) => {
      const result = stat(...args);
      if (args[1]?.bigint) result.dev += 1n;
      return result;
    };
    syncBuiltinESMExports();`;
  const result = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(mock),
    cli, "checkpoint", "--pending"], { cwd: branch, env, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout)[0].id, draft.id);
});

test("review: write diagnosis covers unreadable indexes and protects nested credentials", t => {
  const { root, env, dir, run } = workspace(t);
  run(root, "init", "--no-agent");
  const mock = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
    fs.mkdtempSync = path => { throw Object.assign(new Error(), { code: "EPERM", syscall: "mkdtemp", path }); };
    syncBuiltinESMExports();`;
  for (const nested of [false, true]) {
    if (nested) env.CROWDIANS_HOME = join(realpathSync(dir), "acct");
    const result = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(mock),
      cli, "doctor", "--check-write", "--json"], { cwd: root, env: { ...env, CROWDIANS_AGENT: "codex" }, encoding: "utf8" });
    const report = JSON.parse(result.stdout);
    assert.equal(report.indexWritable, false);
    const issue = report.issues.find(i => i.code === "INDEX_WRITE_FAILED");
    assert.equal(issue.action.includes("writable_roots"), !nested);
  }
  writeFileSync(join(dir, "state.json"), "{");
  assert.equal(JSON.parse(run(root, "doctor", "--check-write", "--json").stdout).indexWritable, false);
});

test("blocked saves show a setting for the running agent with the shared path filled in", t => {
  const { branch, env, dir, read } = worktrees(t);
  read(branch, "init", "--no-agent");
  const index = realpathSync(dir);
  const mock = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
    fs.mkdirSync = path => { throw Object.assign(new Error(), { code: "EPERM", syscall: "mkdir", path }); };
    syncBuiltinESMExports();`;
  const blocked = agent => {
    const result = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(mock),
      cli, "save", "Blocked"], { cwd: branch, env: { ...env, CROWDIANS_AGENT: agent }, input: "sample", encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /ask the user to allow writes only to/);
    return result.stderr;
  };
  const json = output => JSON.parse(output.split("\n").find(line => line.startsWith("{")));
  const claude = blocked("claude-code");
  assert.match(claude, /~\/\.claude\/settings\.json/);
  assert.deepEqual(json(claude), { sandbox: { filesystem: { allowWrite: [index] } } });
  assert.deepEqual(json(blocked("antigravity")), { permissions: { allow: [`write_file(${index})`] } });
  const codex = blocked("codex");
  assert.match(codex, /~\/\.codex\/config\.toml/);
  assert.ok(codex.includes(`\n[sandbox_workspace_write]\nwritable_roots = [${JSON.stringify(index)}]\n`), codex);
  assert.match(codex, /crowdians agent add codex in this folder, outside the agent session/);
  assert.doesNotMatch(blocked("other"), /merge|agent add/);
});

test("worktree setup explains the shared folder only when an agent records there", t => {
  const { root, branch, dir, run } = worktrees(t);
  const notice = /Records for this folder are saved outside it/;
  assert.doesNotMatch(run(root, "init", "--agent", "codex").stderr, notice);
  assert.doesNotMatch(run(branch, "init", "--no-agent").stderr, notice);
  const init = run(branch, "init", "--agent", "codex");
  assert.deepEqual(JSON.parse(init.stdout).agents, ["codex"]);
  assert.match(init.stderr, notice);
  assert.ok(init.stderr.includes(`writable_roots = [${JSON.stringify(realpathSync(dir))}]`), init.stderr);
  assert.doesNotMatch(init.stderr, /allowWrite/);
  const add = run(branch, "agent", "add", "claude").stderr;
  assert.match(add, /Claude Code · Merge into ~\/\.claude\/settings\.json/);
  assert.doesNotMatch(add, /writable_roots/);
  assert.doesNotMatch(run(branch, "agent", "remove", "claude").stderr, notice);
});

test("write advice protects a missing account directory below a symlinked ancestor", t => {
  const { root, dir, env, run } = workspace(t);
  run(root, "init", "--no-agent");
  const alias = join(root, "alias");
  symlinkSync(dir, alias, "junction");
  env.CROWDIANS_HOME = join(alias, "missing", "account");
  const mock = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
    fs.mkdtempSync = path => { throw Object.assign(new Error(), { code: "EPERM", syscall: "mkdtemp", path }); };
    syncBuiltinESMExports();`;
  const result = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(mock),
    cli, "doctor", "--check-write", "--json"], { cwd: root, env: { ...env, CROWDIANS_AGENT: "codex" }, encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const issue = JSON.parse(result.stdout).issues.find(i => i.code === "INDEX_WRITE_FAILED");
  assert.match(issue.action, /regular terminal/);
  assert.doesNotMatch(issue.action, /writable_roots/);
  assert.equal(existsSync(join(dir, "missing")), false);
});

test("relative account home stays anchored to the launch folder after save changes directory", t => {
  const { root, env, run } = workspace(t);
  run(root, "init", "--no-agent");
  const cwd = join(root, "child");
  mkdirSync(cwd);
  const mock = `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
    fs.mkdirSync = path => { throw Object.assign(new Error(), { code: "EPERM", syscall: "mkdir", path }); };
    syncBuiltinESMExports();`;
  for (const [home, overlaps] of [["../.crowdians/account", true], ["./.crowdians/account", false]]) {
    const result = spawnSync(process.execPath, ["--import", "data:text/javascript," + encodeURIComponent(mock),
      cli, "save", "Blocked"], { cwd, env: { ...env, CROWDIANS_AGENT: "codex", CROWDIANS_HOME: home },
      input: "sample", encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.match(result.stderr, /EPERM/);
    assert.equal(result.stderr.includes("writable_roots"), !overlaps, result.stderr);
    assert.equal(result.stderr.includes("regular terminal"), overlaps, result.stderr);
  }
});

test("writes protect an existing index while inspection preserves broken or missing ignore rules", t => {
  const { root, dir, run, env } = workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
  git("init", "-q");
  assert.equal(run(root, "init").status, 0);
  const { id } = JSON.parse(run(root, "save", "existing").stdout);
  const ignore = join(dir, ".gitignore");
  const snapshot = () => ["state.json", "events.jsonl", "drafts/" + id + ".md"]
    .map(name => readFileSync(join(dir, name), "utf8"));
  const before = snapshot();
  writeFileSync(ignore, " *\n");
  for (const args of [["save", "blocked"], ["discard", id, "--yes"], ["list", "--sync"], ["checkpoint", "--pending"]]) {
    const result = run(root, ...args);
    assert.equal(result.status, 1);
    assert.ok(result.stderr.includes(ignore));
  }
  for (const args of [["doctor"], ["list"], ["show", id], ["mode"]]) {
    const result = run(root, ...args);
    assert.equal(result.status, 0, result.stderr);
    if (["list", "show"].includes(args[0])) {
      assert.ok(result.stderr.includes(ignore), result.stderr);
      assert.doesNotThrow(() => JSON.parse(result.stdout));
    }
  }
  assert.deepEqual(snapshot(), before);
  assert.equal(readFileSync(ignore, "utf8"), " *\n");

  // Symlink, directory, and unreadable .gitignore must still allow inspection.
  rmSync(ignore);
  const target = join(root, "outside-ignore");
  writeFileSync(target, "*\n");
  symlinkSync(target, ignore);
  for (const args of [["list"], ["show", id], ["mode"]]) {
    assert.equal(run(root, ...args).status, 0);
  }
  assert.equal(run(root, "save", "blocked-link").status, 1);
  rmSync(ignore);
  rmSync(target);

  mkdirSync(ignore);
  for (const args of [["list"], ["show", id], ["mode"]]) {
    assert.equal(run(root, ...args).status, 0);
  }
  assert.equal(run(root, "save", "blocked-dir").status, 1);
  rmSync(ignore, { recursive: true });

  writeFileSync(ignore, "*\n");
  chmodSync(ignore, 0o000);
  t.after(() => { try { chmodSync(ignore, 0o600); } catch {} });
  for (const args of [["list"], ["show", id], ["mode"]]) {
    assert.equal(run(root, ...args).status, 0);
  }
  assert.equal(run(root, "save", "blocked-unreadable").status, 1);
  chmodSync(ignore, 0o600);

  rmSync(ignore);
  assert.equal(run(root, "list").status, 0);
  assert.ok(!existsSync(ignore));
  assert.equal(run(root, "save", "protected").status, 0);
  assert.equal(readFileSync(ignore, "utf8"), "*\n");
  assert.equal(git("status", "--porcelain", "-uall"), "");
});
