import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import {
  existsSync,
  linkSync,
  mkdtempSync,
  renameSync,
  rmSync,
  readdirSync,
  readFileSync,
  symlinkSync,
  writeFileSync,
  mkdirSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { terminal } from "./terminal.mjs";

function setup(t, initialize = true) {
  const cwd = mkdtempSync(join(tmpdir(), "crowdians-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { REPO: randomUUID(),
    PATH: process.env.PATH,
    CROWDIANS_CLI_TOKEN: randomUUID(),
    CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
    HOME: cwd,
    CROWDIANS_HOME: join(cwd, ".git", "queue"),
  };
  const git = (...args) => execFileSync("git", args, { cwd, env });
  git("init", "-q");
  const run = (args, input = "", success = true, from = cwd) => {
    const result = spawnSync(
      process.execPath,
      ["--import", fileURLToPath(new URL("./mock-targets.mjs", import.meta.url)), fileURLToPath(new URL("../cli.mjs", import.meta.url)), ...args],
      { cwd: from, input, env, encoding: "utf8" },
    );
    assert.equal(result.status, success ? 0 : 1, result.stderr);
    run.stderr = result.stderr;
    if (result.stdout) return JSON.parse(result.stdout);
  };
  if (initialize) {
    run(["init"]);
    run(["link", env.REPO]);
  }
  return { run, git, cwd, env };
}

const legacySkill = readFileSync(new URL("./fixtures/crowdians-record.ko.md", import.meta.url), "utf8");

function writeCodexSkill(cwd, content) {
  const dir = join(cwd, ".agents", "skills", "crowdians-record");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "SKILL.md");
  writeFileSync(file, content);
  return file;
}

test("doctor flags an earlier official skill and reinstall updates its recording and recall guidance", t => {
  const { run, cwd } = setup(t);
  run(["agent", "add", "codex"]);
  const previous = readFileSync(new URL("./fixtures/crowdians-record.previous.md", import.meta.url), "utf8");
  const file = writeCodexSkill(cwd, previous);
  assert.ok(run(["doctor", "--json"]).issues.some(issue => issue.code === "SKILL_OUTDATED"));
  run(["agent", "add", "codex"]);
  const upgraded = readFileSync(file, "utf8");
  assert.equal(upgraded, readFileSync(new URL("../SKILL.md", import.meta.url), "utf8"));
  assert.match(upgraded, /crowdians list --unsent --json.*local time zone/);
  assert.match(upgraded, /crowdians search.*crowdians read.*latest registered revision/);
  assert.match(upgraded, /crowdians find.*crowdians show.*only for unsent local drafts/);
});

test("hooks codex on upgrades the managed Korean skill to the current English skill", t => {
  const { run, cwd } = setup(t);
  const file = writeCodexSkill(cwd, legacySkill);
  const current = readFileSync(new URL("../SKILL.md", import.meta.url), "utf8");
  assert.notEqual(legacySkill, current);
  run(["hooks", "codex", "on"]);
  assert.equal(readFileSync(file, "utf8"), current);
});

test("hooks codex on refuses to overwrite a one-line customization of the Korean skill", t => {
  const { run, cwd } = setup(t);
  const custom = legacySkill + "Keep the project glossary in draft titles.\n";
  const file = writeCodexSkill(cwd, custom);
  run(["hooks", "codex", "on"], "", false);
  assert.equal(readFileSync(file, "utf8"), custom);
});

test("upgrading a Stop-only Antigravity installation keeps the user's edited skill", t => {
  const { run, cwd } = setup(t);
  run(["agent", "add", "antigravity"]);
  const file = join(cwd, ".agents", "hooks.json");
  const settings = JSON.parse(readFileSync(file));
  delete settings["crowdians-record"].PreInvocation;
  writeFileSync(file, JSON.stringify(settings));
  const skill = writeCodexSkill(cwd, "Use our project glossary.");
  const diagnosis = run(["doctor", "--json"]);
  assert.equal(diagnosis.hooks.antigravity, false);
  assert.ok(diagnosis.issues.some(issue => issue.code === "HOOK_MISSING" && issue.action.includes("agent add antigravity")));
  assert.ok(diagnosis.issues.some(issue => issue.code === "SKILL_CUSTOM"));
  run(["agent", "add", "antigravity"]);
  assert.match(run.stderr, /kept your custom/);
  assert.equal(readFileSync(skill, "utf8"), "Use our project glossary.");
  assert.equal(run(["doctor", "--json"]).hooks.antigravity, true);
});

for (const link of [symlinkSync, linkSync]) {
  test(`agent removal leaves a skill managed through ${link.name} untouched`, t => {
    const { run, cwd } = setup(t);
    run(["agent", "add", "codex"]);
    const skill = join(cwd, ".agents/skills/crowdians-record/SKILL.md");
    const original = join(cwd, "my-skill.md");
    renameSync(skill, original);
    link(original, skill);
    const before = readFileSync(original);
    run(["agent", "remove", "codex"]);
    assert.match(run.stderr, /left the crowdians-record skill in place/);
    assert.deepEqual(readFileSync(skill), before);
    assert.deepEqual(readFileSync(original), before);
    assert.doesNotMatch(readFileSync(join(cwd, ".codex/hooks.json"), "utf8"), /crowdians hook/);
    assert.equal(JSON.parse(readFileSync(join(cwd, ".crowdians/state.json"))).agents.codex, null);
  });
}

test("Antigravity injects at the first invocation and preserves other hooks and shared skills", (t) => {
  const { run, cwd } = setup(t);
  const file = join(cwd, ".agents", "hooks.json");
  const skill = join(cwd, ".agents", "skills", "crowdians-record", "SKILL.md");
  const config = { audit: { Stop: [{ type: "command", command: "other" }] } };
  run(["hooks", "codex", "on"]);
  writeFileSync(file, JSON.stringify(config));
  for (let i = 0; i < 2; i++) run(["hooks", "antigravity", "on"]);
  const managed = [{ type: "command", command: "crowdians hook antigravity" }];
  assert.deepEqual(JSON.parse(readFileSync(file))["crowdians-record"], { Stop: managed, PreInvocation: managed });
  // Antigravity CLI launches workspace hooks beside hooks.json, not from the project root.
  const stop = (overrides = {}) => run(["hook", "antigravity"], JSON.stringify({
    hookEventName: "Stop", fullyIdle: true, executionNum: 0,
    terminationReason: "NO_TOOL_CALL", ...overrides,
  }), true, join(cwd, ".agents"));
  assert.equal(stop(), undefined);
  writeFileSync(join(cwd, "work.md"), "change");
  for (const event of [
    { fullyIdle: false }, { continuationActive: true }, { executionNum: 1 },
    { terminationReason: "USER_CANCELED" }, { terminationReason: "ERROR" },
    { hookEventName: "SessionStart" },
  ]) assert.equal(stop(event), undefined);
  const first = { hookEventName: "PreInvocation", invocationNum: 0, conversationId: "main" };
  const result = stop(first);
  assert.equal(result.injectSteps.length, 1);
  const automatic = result.injectSteps[0].systemMessage.systemMessage;
  assert.match(automatic, /confirmed now.*earlier context.*crowdians save --quiet.*follow next once/s);
  assert.match(automatic, /Skip opt-outs.*ambiguity.*For saves: no skill.*separate AI/s);
  assert.match(automatic, /local note edits.*final answer unless asked/);
  assert.doesNotMatch(automatic, /Answer only the request/i);
  assert.doesNotMatch(automatic, /crowdians-record|crowdians submit|crowdians login/);
  assert.match(automatic, /checkpoint --pending --json.*checkpoint <hash> <ID>@<head_id>.*save --quiet --commit <hash>/);
  assert.ok(automatic.length <= 1160);
  for (const extra of [{ invocationNum: 1 }, { rootConversationId: "parent" }, { continuationActive: true }])
    assert.equal(stop({ ...first, ...extra }), undefined);
  const guidance = readFileSync(skill, "utf8");
  for (const phrase of [
    "what was actually said", "Do not add new analysis", "who said what",
    "Never present an AI suggestion as a user decision", "The user decided to show shipping costs",
    "one decision or finding", "do not create a draft",
    "crowdians find --for-update", "For explicit saves omit `--quiet`",
    "Keep draft contents out of chat", "Automatic recording is self-contained",
    "Never edit state.json", "Do not display a preview or ask for confirmation again",
  ])
    assert.ok(guidance.includes(phrase), phrase);
  assert.match(automatic, /before your final reply.*short paragraph.*stated reasons and conditions.*silent/s);
  assert.doesNotMatch(guidance, /Finish answering the user before|actual `draft_path` returned by save/);
  assert.match(guidance, /requests `submit` or `search`.*crowdians login.*crowdians link/);
  assert.match(guidance, /crowdians save "Title" --link/);
  assert.match(guidance, /crowdians submit --all.*only if the user asks to submit everything/);
  assert.match(guidance, /Submit only at the user's request/);
  assert.match(guidance, /explicitly requested non-interactive submission.*--yes/);
  assert.doesNotMatch(guidance, /Adopted|Unconfirmed by user/i);
  assert.match(guidance, /Do not use Problem, Question, Evidence, Proposal, Decision, or Result as headings, labels, or prefixes/);
  assert.match(guidance, /neutral headings.*Details.*Background.*Open items/);
  assert.match(guidance, /Jev.*bias.*inaccurate if the user changes the type/);
  assert.equal(stop(), undefined);
  run(["hooks", "antigravity", "off"]);
  assert.deepEqual(JSON.parse(readFileSync(file)), config);
  assert.ok(existsSync(skill));
  run(["hooks", "antigravity", "on"]);
  run(["hooks", "codex", "off"]);
  assert.ok(existsSync(skill));
  run(["hooks", "antigravity", "off"]);
  assert.equal(existsSync(skill), false);
});

test("quiet saves and a single update lookup preserve links and detect stale revisions", t => {
  const { run, env } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  const reference = run(["save", "reference"], "background");
  assert.equal(run(["save", "--quiet", "Delivery", "--link", reference.id], "before checkout"), undefined);
  assert.equal(run.stderr, "");
  const query = ["find", "--for-update", "Delivery"];
  const [first] = run(query);
  assert.equal(first.markdown, "before checkout");
  assert.deepEqual(first.links, [{ target_document_id: reference.id }]);
  const edit = ["save", "--quiet", "Delivery", first.id, "--expected-head", first.head_id];
  assert.equal(run(edit, "after address entry"), undefined);
  assert.deepEqual(run(edit, "late"), { saved: false, reason: "deferred" });
  const [latest] = run(query);
  assert.notEqual(latest.head_id, first.head_id);
  assert.equal(latest.markdown, "after address entry");
  assert.deepEqual(latest.links, first.links);
  run(["save", "Delivery zone"], "second match");
  const several = run(query);
  assert.equal(several.length, 2);
  assert.ok(several.every(m => !("markdown" in m) && !("links" in m)));
  assert.deepEqual(run(["find", "--for-update", "absent"]), []);
  assert.deepEqual(run(["find", "--", "--for-update"]), []);
  assert.equal(run(["save", "--", "--quiet"], "literal").id.length, 36);
});

test("identical saves deduplicate within a session and keep separate checkpoint ownership", t => {
  const { run, env } = setup(t);
  const a = randomUUID();
  env.CODEX_THREAD_ID = a;
  const save = () => run(["save", "Same"], "Same body");
  const pending = () => run(["checkpoint", "--pending"]).map(draft => draft.id);
  const first = save();
  env.CODEX_THREAD_ID = randomUUID();
  const second = save();
  assert.notEqual(first.id, second.id);
  assert.equal(save().head_id, second.head_id);
  assert.deepEqual(pending(), [second.id]);
  env.CODEX_THREAD_ID = a;
  assert.equal(save().head_id, first.head_id);
  assert.deepEqual(pending(), [first.id]);
});

test("inherited provider stays visible and participates in duplicate detection", t => {
  const { run } = setup(t);
  const { id, draft_path } = run(["save", "--provider", "chatgpt", "A"], "first");
  const edit = run(["save", "A", id], "second");
  assert.equal(run(["save", "A", id], "second").unchanged, true);
  writeFileSync(draft_path, "third");
  const revisions = run(["show", id]).revisions;
  assert.deepEqual(revisions.map(item => item.origin_provider), ["chatgpt", "chatgpt", "chatgpt"]);
  assert.equal(revisions[1].id, edit.head_id);
  assert.ok(revisions.every(item => !("inheritedOrigin" in item)));
  run(["save", "--provider", "gemini", "A", id], "third");
  assert.equal(run(["list"])[0].origin_provider, "gemini");
});

test("local revisions, validation, failure retention and discard", (t) => {
  const { run } = setup(t);
  const { id, head_id } = run(["save", "one"], "first");
  assert.equal(run(["save", "one", id], "first").unchanged, true);
  run(["save", "two", id], "second");
  run(["save", "bad"], '{"role":"assistant"}', false);
  run(["submit", id], "", false);
  assert.equal(run(["find", "SECOND"])[0].revisions, 2);
  assert.equal(run(["show", id]).revisions[1].parent_id, head_id);
  run(["discard", id]);
  assert.deepEqual(run(["list"]), []);
});

test("project hook preserves custom commands, skips repeat stops and tracks first commit", (t) => {
  const { run, git, cwd, env } = setup(t);
  mkdirSync(join(cwd, ".codex"));
  const file = join(cwd, ".codex", "hooks.json");
  const config = {
    hooks: { Stop: [{ hooks: [{ type: "command", command: "other" }] }] },
  };
  writeFileSync(file, JSON.stringify(config));
  run(["hooks", "codex", "on"]);
  const stop = (active) =>
    run(
      ["hook", "codex"],
      JSON.stringify({ hook_event_name: "Stop", stop_hook_active: active }),
    );
  assert.equal(stop(false), undefined);
  const { id } = run(["save", "test"], "decision");
  git("remote", "add", "origin", "git@github.com:sample/project.git");
  const commit = () =>
    git(
      "-c",
      "user.name=Test",
      "-c",
      "user.email=test@example.invalid",
      "commit",
      "--allow-empty",
      "-qm",
      "test",
    );
  commit();
  const first = git("rev-parse", "HEAD").toString().trim();
  commit();
  assert.equal(stop(true), undefined);
  assert.equal(stop(false), undefined);
  assert.equal(
    run(["show", id]).suggestedCommit.url,
    "https://github.com/sample/project/commit/" + first,
  );
  assert.equal(run(["list"])[0].suggestedCommit.title, "test");
  assert.deepEqual(run(["show", id]).revisions.at(-1).commits, []);
  run(["save", "--commit", "HEAD", "invalid"], "body", false);
  const saved = run(["save", "--commit", first.slice(0, 10), "explicit"], "body");
  const confirmed = run(["show", saved.id]);
  assert.equal(confirmed.local_commit.commit_id, first);
  assert.equal(confirmed.suggestedCommit, undefined);
  assert.deepEqual(confirmed.revisions.at(-1).commits,
    [{ commit_id: first, title: "test", github_repository_url: "https://github.com/sample/project" }]);
  const other = run(["save", "other"], "body");
  commit();
  env.EXPECT_COMMIT = "";
  run(["submit", id, "--yes"]);
  env.EXPECT_COMMIT = first;
  run(["submit", other.id, "--commit", first, "--yes"]);
  run(["hooks", "codex", "off"]);
  assert.deepEqual(JSON.parse(readFileSync(file)), config);
});

test("concurrent agents serialize saves and reject a stale expected head", async (t) => {
  const { run, cwd, env } = setup(t);
  const save = (agent, args = []) => new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [
      fileURLToPath(new URL("../cli.mjs", import.meta.url)), "save", agent, ...args,
    ], { cwd, env: { ...env, CROWDIANS_AGENT: agent } });
    let error = "";
    child.stderr.on("data", chunk => error += chunk);
    child.on("error", reject);
    child.on("close", code => resolve({code, error}));
    child.stdin.end(agent);
  });
  const agents = ["codex", "claude-code", "antigravity"];
  const created = await Promise.all(agents.map(agent => save(agent)));
  assert.ok(created.every(result => result.code === 0));
  const items = run(["list"]);
  assert.deepEqual(items.map(item => item.agent).sort(), agents.sort());
  const {id, head_id} = items.find(item => item.agent === "antigravity");
  const results = await Promise.all(["codex","claude-code"].map(
    agent => save(agent, [id, "--expected-head", head_id])
  ));
  assert.deepEqual(results.map(result => result.code).sort(), [0,1]);
  assert.match(results.find(result => result.code === 1).error, /Revision mismatch.*head_id.*--expected-head/);
  const shown = run(["show",id]);
  assert.equal(shown.revisions.length, 2);
  assert.equal(shown.revisions[1].parent_id, head_id);
  assert.equal(shown.agent, shown.revisions[1].agent);
  assert.equal(shown.revisions[0].agent, "antigravity");
});

test("recover an abandoned CLI lock after process exit", (t) => {
  const { run, cwd, env } = setup(t);
  const module = new URL("../lock.mjs", import.meta.url).href;
  const project = new URL("../project.mjs", import.meta.url).href;
  execFileSync(process.execPath, ["--input-type=module","-e",
    `import {acquireLock} from "${module}"; import {project} from "${project}";
     await acquireLock(project(false).dir);`], {cwd, env});
  assert.equal(run(["list"]).length, 0);
  run(["hooks","claude","on"]);
  writeFileSync(join(cwd, "change.md"), "changed");
  assert.equal(run(["hook","claude"], JSON.stringify({hook_event_name:"Stop"})), undefined);
  const hook = run(["hook","claude"], JSON.stringify({hook_event_name:"UserPromptSubmit"}));
  assert.match(hook.hookSpecificOutput.additionalContext, /crowdians save/);
  // A leading variable makes Claude Code ask for approval on every save.
  assert.doesNotMatch(hook.hookSpecificOutput.additionalContext, /CROWDIANS_AGENT/);
});

test("shared read limit exits 1 with the local reset date only for quota errors", (t) => {
  const { cwd, env } = setup(t);
  const mock = `globalThis.fetch = async () => Response.json({
    error: { code: process.env.ERROR_CODE, limit: 20, used: 20, reset_at: "2027-01-01T00:00:00Z" }
  }, { status: 429 });`;
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
  for (const [code, expected] of [
    ["shared_read_limit_exceeded", "Weekly limit reached for shared document views (20). Resets on 2026-12-31."],
    ["rate_limited", "API request failed (HTTP 429)"],
  ]) {
    const result = spawnSync(process.execPath,
      ["--import", "data:text/javascript," + encodeURIComponent(mock), cli, "search", "note"],
      { cwd, encoding: "utf8", env: {
        ...env, TZ: "America/Los_Angeles", ERROR_CODE: code, CROWDIANS_CLI_TOKEN: randomUUID(),
      } });
    assert.equal(result.status, 1);
    assert.equal(result.stderr.trim(), expected);
    assert.equal(result.stdout, "");
  }
});

function fullAccount(t) {
  const { run: local, cwd, env } = setup(t);
  const mock = `globalThis.fetch = async (url, options) => {
    if (url.includes("/sync/")) return Response.json({ document_id: url.split("/").at(-1), state: "missing" });
    const body = JSON.parse(options.body);
    if (process.env.FULL && !(body.revisions?.length > 1))
      return Response.json({ error: { code: process.env.FULL, message: "" } }, { status: 403 });
    return Response.json(url.endsWith("/cli-batch")
      ? { submission_id: body.submission_id, state: "pending", candidate_ids: Object.fromEntries(body.candidates.map(item => [item.document_id, item.document_id])) }
      : { candidate_id: body.document_id, head_id: body.head_id, state: "pending" });
  };`;
  const submit = (...args) => spawnSync(process.execPath, [
    "--import", "data:text/javascript," + encodeURIComponent(mock),
    "--import", fileURLToPath(new URL("./mock-targets.mjs", import.meta.url)),
    fileURLToPath(new URL("../cli.mjs", import.meta.url)), "submit", ...args, "--yes",
  ], { cwd, env, encoding: "utf8" });
  return { local, submit, cwd, env };
}

test("a full account keeps drafts unsent and submits them again after space is freed", t => {
  const { local, submit, env } = fullAccount(t);
  const ids = ["one", "two", "three"].map(title => local(["save", title], "body").id);
  for (const targets of [ids.slice(0, 1), ids.slice(1)]) {
    env.FULL = "storage_limit_exceeded";
    const full = submit(...targets);
    assert.equal(full.status, 1);
    assert.match(full.stderr, /^Storage limit reached\. Your draft was not submitted\./m);
    env.FULL = "insufficient_scope";
    assert.match(submit(...targets).stderr, /API request failed \(HTTP 403\)/);
    delete env.FULL;
  }
  assert.equal(local(["list", "--unsent"]).length, 3);
  for (const targets of [ids.slice(0, 1), ids.slice(1)]) {
    const sent = submit(...targets);
    assert.equal(sent.status, 0, sent.stderr);
  }
  assert.deepEqual(local(["list", "--unsent"]), []);
});

test("a draft rejected for storage can be linked and submitted in a batch", t => {
  const { local, submit, env } = fullAccount(t);
  const one = local(["save", "one"], "body");
  const two = local(["save", "two"], "body");
  env.FULL = "storage_limit_exceeded";
  assert.equal(submit(one.id).status, 1);
  delete env.FULL;
  local(["save", "one", one.id, "--expected-head", one.head_id, "--link", two.id], "linked");
  const sent = submit(one.id, two.id);
  assert.equal(sent.status, 0, sent.stderr);
  assert.deepEqual(local(["list", "--unsent"]), []);
});

test("a draft split by the storage limit reports what was submitted", t => {
  const { local, submit, cwd, env } = fullAccount(t);
  const { id } = local(["save", "long"], "body");
  const file = join(cwd, ".crowdians/state.json");
  const state = JSON.parse(readFileSync(file));
  const { revisions } = state.drafts[id];
  while (revisions.length < 101) revisions.push({ ...revisions[0], id: randomUUID(), parent_id: revisions.at(-1).id });
  writeFileSync(file, JSON.stringify(state));
  env.FULL = "storage_limit_exceeded";
  assert.match(submit(id).stderr, /^Storage limit reached\. 100 of 101 revisions were submitted\. The rest stay in your local draft\./m);
  const { drafts, history } = JSON.parse(readFileSync(file));
  assert.equal(history[id].length, 100);
  assert.deepEqual(drafts[id].revisions.map(item => item.id), [revisions.at(-1).id]);
});

test("list --json preserves head IDs and local commands accept eight characters", t => {
  const { run } = setup(t);
  const saved = run(["save", "배송비"], "내용");
  const short = saved.id.slice(0, 8);
  assert.deepEqual(run(["list", "--json"]), run(["list"]));
  const shown = run(["--json", "show", short]);
  assert.equal(shown.head_id, saved.head_id);
  assert.equal(shown.revisions[0].title, "배송비");
  assert.equal(shown.revisions[0].markdown, "내용");
  assert.equal(run(["discard", short]).discarded, saved.id);
});

test("init, save and list work offline and online commands require link", t => {
  const cwd=mkdtempSync(join(tmpdir(),"crowdians-offline-"));
  t.after(()=>rmSync(cwd,{recursive:true,force:true}));
  const run=(...args)=>spawnSync(process.execPath,[fileURLToPath(new URL("../cli.mjs",import.meta.url)),...args],{
    cwd,input:"text",encoding:"utf8",env:{HOME:cwd,PATH:process.env.PATH,CROWDIANS_API_URL:"invalid"},
  });
  assert.equal(run("init").status,0);
  assert.equal(run("save","local").status,0);
  assert.equal(JSON.parse(run("list").stdout).length,1);
  assert.equal(JSON.parse(run("link","--show").stdout).repository,null);
  for (const cmd of ["search","submit","sync","read"]) assert.match(run(cmd).stderr,/crowdians link/);
});

test("init combines flags, keeps the binding and supports individual changes", t => {
  const { run, cwd, env } = setup(t);
  const state = () => JSON.parse(readFileSync(join(cwd, ".crowdians/state.json"), "utf8"));
  const result = run(["init", "--agent", "claude,codex", "--agent", "codex"]);
  assert.equal(result.repository, env.REPO);
  assert.deepEqual(result.agents, ["claude", "codex"]);
  assert.equal(state().agents.claude, state().agents.codex);
  run(["init", "--agent", "antigravity,unknown"], "", false);
  assert.equal(state().agents.antigravity, undefined);
  run(["init", "--no-agent", "--agent", "all"], "", false);
  run(["init", "--agent", "all"]);
  run(["agent", "remove", "codex"]);
  for (const flags of [[], ["--no-agent"], ["--no-hooks"]]) run(["init", ...flags]);
  assert.equal(state().agents.codex, null);
  assert.ok(state().agents.antigravity);
  assert.ok(existsSync(join(cwd, ".agents/skills/crowdians-record/SKILL.md")));
  run(["agent", "add", "codex"]);
  assert.ok(state().agents.codex);
});

test("multi-agent setup checks every skill and config before enabling any hooks", t => {
  const { cwd, run } = setup(t, false);
  const skill = writeCodexSkill(cwd, "personal instructions");
  const state = () => JSON.parse(readFileSync(join(cwd, ".crowdians/state.json"))).agents;
  run(["init", "--agent", "claude,codex", "--json"], "", false);
  assert.match(run.stderr, /custom skill.*crowdians-record/);
  assert.equal(readFileSync(skill, "utf8"), "personal instructions");
  assert.deepEqual(state(), {});
  assert.ok(!existsSync(join(cwd, ".claude")));
  assert.ok(!existsSync(join(cwd, ".codex")));
  rmSync(skill);
  const config = join(cwd, ".agents/hooks.json");
  writeFileSync(config, '{"crowdians-record":{"Stop":false}}');
  run(["init", "--agent", "all"], "", false);
  assert.match(run.stderr, /existing hook settings/);
  assert.deepEqual(state(), {});
  assert.ok(!existsSync(join(cwd, ".claude")));
  assert.ok(!existsSync(join(cwd, ".codex")));
  assert.ok(!existsSync(skill));
  assert.equal(readFileSync(config, "utf8"), '{"crowdians-record":{"Stop":false}}');
  rmSync(config);
  assert.deepEqual(run(["init", "--agent", "all"]).agents, ["claude", "codex", "antigravity"]);
});

test("multi-agent setup rolls back a later write failure and preserves concurrent edits", t => {
  const { cwd, env, run } = setup(t, false);
  const claude = join(cwd, ".claude");
  mkdirSync(claude);
  const config = join(claude, "settings.local.json");
  const original = '{"model":"user-choice"}\n';
  writeFileSync(config, original);
  const skill = writeCodexSkill(cwd, legacySkill);
  const inject = join(cwd, "fail.cjs");
  writeFileSync(inject, `
    const fs = require("node:fs");
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (to === require("node:path").join(".codex", "hooks.json")) {
        if (process.env.EDIT) fs.writeFileSync(process.env.EDIT, '{"edited":true}');
        throw Object.assign(new Error("blocked"), { code: "EACCES", path: to, syscall: "rename" });
      }
      rename(from, to);
    };
    require("node:module").syncBuiltinESMExports();
  `);
  env.NODE_OPTIONS = '--require "' + inject + '"';
  for (const edit of [false, true]) {
    if (edit) env.EDIT = config;
    run(["init", "--agent", "claude,codex"], "", false);
    assert.match(run.stderr, edit ? /Could not restore.*settings.local.json/ : /EACCES/);
    assert.equal(readFileSync(config, "utf8"), edit ? '{"edited":true}' : original);
    assert.equal(readFileSync(skill, "utf8"), legacySkill);
    assert.ok(!existsSync(join(claude, "skills")));
    assert.ok(!existsSync(join(cwd, ".codex")));
    assert.deepEqual(JSON.parse(readFileSync(join(cwd, ".crowdians/state.json"))).agents, {});
  }
});

test("a failed agent index write restores the previous settings and removes staged files", t => {
  const { cwd, env, run } = setup(t, false);
  run(["init", "--no-agent"]);
  const index = join(cwd, ".crowdians");
  const state = readFileSync(join(index, "state.json"));
  const files = readdirSync(index);
  const inject = join(cwd, "fail-index.cjs");
  writeFileSync(inject, `
    const fs = require("node:fs");
    const rename = fs.renameSync;
    fs.renameSync = (from, to) => {
      if (require("node:path").basename(to) === "state.json")
        throw Object.assign(new Error("full"), { code: "ENOSPC", path: to, syscall: "rename" });
      rename(from, to);
    };
    require("node:module").syncBuiltinESMExports();
  `);
  env.NODE_OPTIONS = '--require "' + inject + '"';
  run(["agent", "add", "claude"], "", false);
  assert.match(run.stderr, /ENOSPC/);
  assert.deepEqual(readFileSync(join(index, "state.json")), state);
  assert.deepEqual(readdirSync(index), files);
  assert.ok(!existsSync(join(cwd, ".claude")));
});

test("agent menu toggles several selections and remembers an empty choice", async () => {
  const { promptAgents } = await import("../agents.mjs");
  const choices = await promptAgents({ claude: "enabled" }, terminal("1,3", ""));
  assert.deepEqual(choices, [["claude", false], ["codex", false], ["antigravity", true]]);
  const empty = await promptAgents({ codex: null }, terminal(""));
  assert.ok(empty.every(([, enabled]) => !enabled));
});

test("save detects the runtime unless the caller supplies an agent", (t) => {
  const { run, env } = setup(t);
  env.CODEX_HOME = env.HOME;
  for (const [i, [vars, expected]] of [
    [{}, "unknown"],
    [{ CODEX_THREAD_ID: "thread" }, "codex"],
    [{ CLAUDECODE: "1", CROWDIANS_AGENT: "" }, "claude-code"],
    [{ CLAUDE_CODE_ENTRYPOINT: "cli" }, "claude-code"],
    [{ ANTIGRAVITY_CONVERSATION_ID: "session" }, "antigravity"],
    [{ CODEX_CI: "1", CROWDIANS_AGENT: "antigravity" }, "antigravity"],
  ].entries()) {
    Object.assign(env, vars);
    const { id } = run(["save", "decision " + i], "body");
    assert.equal(run(["show", id]).revisions[0].agent, expected);
    for (const key of Object.keys(vars)) delete env[key];
  }
});

test("suggest reminders are independent per session after three turns without edits", (t) => {
  const { run, cwd, env } = setup(t);
  // HOME is the worktree, so keep Quiet's user files out of the Git fingerprint.
  env.CLAUDE_CONFIG_DIR = join(cwd, ".git", "claude");
  run(["init", "--agent", "all"]);
  run(["mode", "suggest"]);
  const conversation = agent => {
    let result;
    for (const turn_id of ["a", "b", "c"]) {
      const emit = hook_event_name => run(["hook", agent], JSON.stringify({
        hook_event_name, session_id: agent, turn_id, stop_hook_active: false,
      }));
      assert.equal(emit("UserPromptSubmit"), undefined);
      result = emit("Stop");
      if (turn_id !== "c") assert.equal(result, undefined);
    }
    return result;
  };
  assert.match(conversation("claude").systemMessage, /기록해줘/);
  assert.match(conversation("codex").systemMessage, /기록해줘/);
  assert.equal(conversation("codex"), undefined);
});

test("session context hooks opt in per agent, preserve custom groups and revert cleanly", t => {
  const { cwd, env, run } = setup(t, false);
  const file = join(cwd, ".codex/hooks.json");
  const custom = { matcher: "startup", hooks: [{ type: "command", command: "custom" }] };
  mkdirSync(dirname(file));
  writeFileSync(file, JSON.stringify({ hooks: { SessionStart: [custom] } }));
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  run(["init", "--agent", "all"]);
  const read = () => JSON.parse(readFileSync(file, "utf8")).hooks;
  const hooks = read();
  assert.equal(hooks.SessionStart.length, 2);
  assert.deepEqual(hooks.SessionStart[0], custom);
  for (const event of ["SessionStart", "UserPromptSubmit", "Stop"])
    assert.equal(hooks[event].at(-1).hooks[0].command, "crowdians hook codex --session-context");
  const report = () => run(["doctor", "--json"]).hooks;
  for (const agent of ["claude", "codex", "antigravity"]) assert.equal(report()[agent], true);
  hooks.SessionStart.pop();
  writeFileSync(file, JSON.stringify({ hooks }));
  assert.equal(report().codex, false);
  run(["agent", "add", "codex"]);
  delete env.CROWDIANS_EXPERIMENTAL_CONTEXT;
  run(["agent", "add", "codex"]);
  assert.deepEqual(read().SessionStart, [custom]);
  assert.equal(read().UserPromptSubmit[0].hooks[0].command, "crowdians hook codex");
  assert.equal(report().codex, true);
  run(["agent", "remove", "antigravity"]);
  assert.doesNotMatch(readFileSync(join(cwd, ".agents/hooks.json"), "utf8"), /--session-context/);
});

test("session context skips inactive turns, refreshes after pause and never changes the project index", t => {
  const { cwd, env, run } = setup(t, false);
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  env.CODEX_THREAD_ID = "example-session";
  run(["init", "--agent", "codex"]);
  const emit = (hook_event_name = "UserPromptSubmit") => run(["hook", "codex", "--session-context"],
    JSON.stringify({ hook_event_name, session_id: env.CODEX_THREAD_ID }))?.hookSpecificOutput.additionalContext;
  const file = join(cwd, ".crowdians/state.json");
  const initial = readFileSync(file, "utf8");
  assert.match(emit("SessionStart"), /--revise/);
  assert.ok(emit().length < 120);
  assert.equal(emit("Stop"), undefined);
  assert.equal(readFileSync(file, "utf8"), initial);
  run(["pause"]);
  assert.equal(emit("SessionStart"), undefined);
  assert.equal(emit(), undefined);
  run(["resume"]);
  assert.match(emit(), /--revise/);
  assert.ok(emit().length < 120);
  for (const mode of ["off", "suggest"]) {
    run(["mode", mode]);
    const before = readFileSync(file, "utf8");
    assert.equal(emit("SessionStart"), undefined);
    assert.equal(readFileSync(file, "utf8"), before);
    run(["mode", "auto"]);
    assert.match(emit(), /--revise/);
  }
  writeFileSync(file, "{");
  assert.equal(emit("SessionStart"), undefined);
  assert.match(emit(), /crowdians doctor/);
});

test("session revisions require intent, one exact title, the same owner and an untouched draft", t => {
  const { cwd, env, run } = setup(t, false);
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  env.CODEX_THREAD_ID = "first-session";
  run(["init", "--agent", "codex"]);
  const draft = ["save", "--quiet", "일반 멤버 초대 링크"];
  const update = [...draft, "--revise"];
  const body = "일반 멤버 초대 링크는 시차 때문에 48시간 유지한다.";
  assert.equal(run(update, body).reason, "deferred");
  assert.equal(run(draft, "일반 멤버 초대 링크는 24시간 유지한다."), undefined);
  const { candidates: [first] } = run(draft, body);
  assert.equal(run(["save", "--quiet", "일반 멤버 초대 링크 기간", "--revise"], body).reason, "candidates");
  env.CODEX_THREAD_ID = "other";
  assert.equal(run(update, body).reason, "candidates");
  env.CODEX_THREAD_ID = "first-session";
  assert.equal(run(update, body), undefined);
  assert.equal(run(update, body).reason, "duplicate");
  const current = () => JSON.parse(readFileSync(join(cwd, ".crowdians/state.json"))).drafts[first.id];
  assert.equal(current().revisions.length, 2);
  assert.equal(current().revisions.at(-1).parent_id, first.head_id);
  assert.equal(current().revisions.at(-1).markdown, body);
  assert.doesNotMatch(JSON.stringify(current().revisions), /sessionReference|first-session/);
  const head = current().revisions.at(-1).id;
  env.CODEX_THREAD_ID = "other";
  run([...draft, first.id, "--expected-head", head], "일반 멤버 초대 링크는 12시간 유지한다.");
  env.CODEX_THREAD_ID = "first-session";
  assert.equal(run(update, body).reason, "candidates");
  writeFileSync(join(cwd, ".crowdians/drafts", first.id + ".md"), "사용자 직접 편집");
  assert.equal(run(update, body).candidates[0].state, "protected");
  assert.equal(current().revisions.at(-1).markdown, "사용자 직접 편집");
});

test("session revisions select an exact title among related drafts and separate new decisions", t => {
  const { env, run } = setup(t, false);
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  env.CODEX_THREAD_ID = "example-session";
  run(["init", "--agent", "codex"]);
  const title = "일반 멤버 초대 링크 유효기간";
  run(["save", "--quiet", title], "초대 링크 유효기간은 24시간이다.");
  const guest = "게스트 초대 링크 유효기간";
  const separate = ["save", "--quiet", guest, "--separate-from", title];
  const body = "게스트 초대 링크 유효기간은 6시간이다.";
  assert.equal(run(separate, body), undefined);
  assert.equal(run(separate, body).reason, "duplicate");
  const revise = ["save", "--quiet", title, "--revise"];
  const changed = "일반 멤버 초대 링크 유효기간은 48시간이다.";
  assert.equal(run(revise, changed), undefined);
  const list = run(["list", "--json"]);
  assert.equal(list.length, 2);
  for (const row of list) {
    assert.equal(row.revisions, row.title === title ? 2 : 1);
    assert.equal(readFileSync(row.draft_path, "utf8"), row.title === title ? changed : body);
  }
  const third = ["save", "--quiet", "관리자 초대 링크 유효기간", "--separate-from", title];
  assert.equal(run(third, "관리자 초대 링크 유효기간은 2시간이다.").reason, "candidates");
  assert.equal(run(["list", "--json"]).length, 2);
});

test("session revisions reject ambiguous titles across all heads, stale references and mixed flags", t => {
  const { env, run } = setup(t, false);
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  env.CODEX_THREAD_ID = "first";
  run(["init", "--agent", "codex"]);
  const title = "Client timeout";
  const separate = ["save", "--quiet", "Server timeout", "--separate-from", title];
  const revise = ["save", "--quiet", title, "--revise"];
  assert.equal(run(separate, "Wait 10 seconds.").reason, "deferred");
  run(["save", "--quiet", title], "Client timeout is 20 seconds.");
  env.CODEX_THREAD_ID = "second";
  assert.equal(run(separate, "Server timeout is 10 seconds.").reason, "candidates");
  env.CODEX_THREAD_ID = "first";
  run([...separate, "--revise"], "bad", false);
  run(["save", "Other", "--separate-from", title], "bad", false);
  assert.equal(run(["save", "--quiet", title, "--separate-from", title], "New").reason, "candidates");
  for (const value of [30, 40, 50, 60]) run(["save", title], "Client timeout is " + value + " seconds.");
  assert.equal(run(revise, "Client timeout is 90 seconds.").reason, "candidates");
  const rows = run(["list", "--json"]);
  assert.equal(rows.length, 5);
  assert.ok(rows.every(row => row.revisions === 1));
});

test("a broken index gives private recovery guidance on user input only", t => {
  const { run, cwd } = setup(t);
  run(["init", "--agent", "all"]);
  const file = join(cwd, ".crowdians/state.json");
  const broken = '{"sensitive":"not-for-context",';
  writeFileSync(file, broken);
  const emit = (agent, data) => run(["hook", agent], JSON.stringify(data));
  const prompt = { hook_event_name: "UserPromptSubmit", prompt: "private-prompt" };
  for (const agent of ["codex", "claude"]) {
    const result = emit(agent, prompt);
    assert.deepEqual(Object.keys(result), ["hookSpecificOutput"]);
    assert.match(result.hookSpecificOutput.additionalContext, /once in this conversation.*crowdians doctor/);
    assert.doesNotMatch(JSON.stringify(result), /private-prompt|not-for-context|crowdians save/);
    assert.equal(emit(agent, { ...prompt, agent_id: "child" }), undefined);
    assert.equal(emit(agent, { hook_event_name: "Stop" }), undefined);
  }
  const agy = invocationNum => emit("antigravity", { hookEventName: "PreInvocation", invocationNum });
  assert.match(agy(0).injectSteps[0].systemMessage.systemMessage, /crowdians doctor/);
  assert.equal(agy(1), undefined);
  assert.equal(readFileSync(file, "utf8"), broken);
  assert.equal(run(["doctor", "--json"]).issues[0].code, "PROJECT_STATE_UNREADABLE");
  writeFileSync(file, '{"record_mode":"off","drafts":null}');
  assert.equal(emit("codex", prompt), undefined);
});

test("auto passes only the internal prompt while locked and stays silent through Stop", t => {
  const { run, cwd } = setup(t);
  run(["init", "--agent", "all"]);
  const file = join(cwd, ".crowdians", "state.json");
  const before = readFileSync(file, "utf8");
  const lock = join(cwd, ".crowdians", "lock");
  mkdirSync(lock);
  writeFileSync(join(lock, process.pid + "-" + randomUUID()), "");
  for (const agent of ["codex", "claude"]) {
    const emit = (hook_event_name, extra) => run(["hook", agent], JSON.stringify({ hook_event_name, ...extra }));
    const start = performance.now();
    const result = emit("UserPromptSubmit", { prompt: "ignored-input" });
    assert.ok(performance.now() - start < 1500);
    assert.deepEqual(Object.keys(result), ["hookSpecificOutput"]);
    assert.equal(result.hookSpecificOutput.hookEventName, "UserPromptSubmit");
    assert.match(result.hookSpecificOutput.additionalContext, /before your final reply.*crowdians save --quiet.*silent.*explicit request/s);
    assert.match(result.hookSpecificOutput.additionalContext,
      /automatic saves and local note edits in commentary and the final answer unless asked/);
    assert.match(result.hookSpecificOutput.additionalContext, /Report persistent blockers once/);
    assert.doesNotMatch(result.hookSpecificOutput.additionalContext, /Answer only the request/i);
    assert.doesNotMatch(JSON.stringify(result), /ignored-input/);
    assert.equal(emit("UserPromptSubmit", { agent_id: "child" }), undefined);
    assert.equal(emit("Stop"), undefined);
  }
  assert.equal(readFileSync(file, "utf8"), before);
});

test("Codex saves suppress one suggestion only, and doctor detects missing hooks", t => {
  const { run, env, cwd } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  run(["hooks", "codex", "on"]);
  run(["mode", "suggest"]);
  const hook = hook_event_name => run(["hook", "codex"], JSON.stringify({
    session_id: env.CODEX_THREAD_ID, hook_event_name,
  }));
  hook("UserPromptSubmit");
  run(["save", "Decision"], "Approved");
  writeFileSync(join(cwd, "work"), "first");
  assert.equal(hook("Stop"), undefined);
  const report = run(["doctor", "--json"]);
  assert.equal(report.metrics.recorded, 1);
  assert.equal(report.hooks.codex, true);
  writeFileSync(join(cwd, "new-work"), "second");
  assert.match(hook("Stop").systemMessage, /기록해줘/);
  rmSync(join(cwd, ".codex", "hooks.json"));
  assert.equal(run(["doctor", "--json"]).hooks.codex, false);
});

test("Claude Code save skips its own Stop and doctor counts late Stops", t => {
  const { run, env, cwd } = setup(t);
  env.CLAUDE_CODE_SESSION_ID = randomUUID();
  run(["hooks", "claude", "on"]);
  run(["mode", "suggest"]);
  const hook = (hook_event_name, turn_id) => run(["hook", "claude"], JSON.stringify({
    session_id: env.CLAUDE_CODE_SESSION_ID, hook_event_name, turn_id,
  }));
  hook("UserPromptSubmit", "current");
  run(["save", "Decision"], "Approved");
  writeFileSync(join(cwd, "work"), "changed");
  assert.equal(hook("Stop", "late"), undefined);
  assert.equal(hook("Stop", "current"), undefined);
  const { metrics } = run(["doctor", "--json"]);
  assert.equal(metrics.mismatch, 1);
  assert.equal(metrics.recorded, 1);
  assert.equal(metrics.reviews, 0);
});

test("help exits before setup and respects literal arguments", t => {
  const { run, cwd, env } = setup(t);
  const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
  const help = execFileSync(process.execPath, [cli, "quiet", "--help"], { cwd, env, encoding: "utf8" });
  assert.ok(help.includes(`agy --settings '{"verbosity":"low"}'`));
  assert.match(help, /one Antigravity session/);
  assert.match(help, /Commands and note titles may still appear/);
  for (const command of ["save", "search", "find", "show", "discard", "init", "link", "cleanup", "mode"]) {
    for (const flag of ["-h", "--help"])
      assert.match(execFileSync(process.execPath, [cli, command, flag], { cwd, env, encoding: "utf8" }), /^Usage/);
  }
  assert.deepEqual(run(["list"]), []);
  run(["save", "--", "--help"], "literal");
  assert.equal(run(["list"])[0].title, "--help");
  assert.equal(run(["search", "foo", "bar"]).query, "foo bar");
  assert.equal(run(["search", "--", "--help"]).query, "--help");
});

test("recording mode defaults to auto and persists valid changes", t => {
  const { run, cwd } = setup(t);
  const state = () => JSON.parse(readFileSync(join(cwd, ".crowdians/state.json"), "utf8"));
  assert.equal(state().record_mode, undefined);
  assert.deepEqual(run(["mode", "--json"]), { mode: "auto" });
  assert.equal(run(["doctor", "--json"]).recordMode, "auto");
  assert.equal(state().record_mode, undefined);
  assert.deepEqual(run(["mode", "suggest"]), { mode: "suggest" });
  run(["mode", "invalid"], "", false);
  run(["mode", "off", "extra"], "", false);
  assert.deepEqual(run(["mode"]), { mode: "suggest" });
  assert.equal(run(["doctor", "--json"]).recordMode, "suggest");
  run(["init"]);
  assert.equal(state().record_mode, "suggest");
});

test("private mode refuses in-checkout storage and reports only the current project's folder", t => {
  const { run, cwd, env } = setup(t, false);
  run(["init", "--no-agent"]);
  const enable = ["mode", "auto", "--scope", "extended"];
  run(enable, "", false);
  assert.match(run.stderr, /outside the project/);
  assert.deepEqual(run(["mode"]), { mode: "auto" });
  const home = mkdtempSync(join(tmpdir(), "crowdians-personal-home-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  env.CROWDIANS_HOME = home;
  run(enable);
  const diagnosis = run(["doctor", "--json"]);
  assert.equal(diagnosis.recordScope, "extended");
  assert.equal(dirname(diagnosis.notesPath), join(home, "projects"));
  assert.equal(existsSync(join(diagnosis.notesPath, "notes")), true);
  assert.equal(existsSync(join(cwd, ".crowdians", "notes")), false);
});

test("suggest notifies only the user within the cooldown and off leaves the state untouched", t => {
  const { run, cwd } = setup(t);
  run(["init", "--agent", "all"]);
  const stop = agent => run(["hook", agent], JSON.stringify(agent === "antigravity"
    ? { hookEventName: "Stop", fullyIdle: true, executionNum: 0, terminationReason: "NO_TOOL_CALL" }
    : { hook_event_name: "Stop" }));
  const read = () => readFileSync(join(cwd, ".crowdians/state.json"), "utf8");
  writeFileSync(join(cwd, "work"), "changed");
  run(["mode", "off"]);
  const before = read();
  for (const agent of ["claude", "codex", "antigravity"]) assert.equal(stop(agent), undefined);
  assert.equal(run(["hook", "codex"], JSON.stringify({ hook_event_name: "UserPromptSubmit" })), undefined);
  assert.equal(run(["hook", "antigravity"], JSON.stringify({ hookEventName: "PreInvocation", invocationNum: 0 })), undefined);
  assert.equal(read(), before);
  // A lock held by a live process must not delay the hook.
  const lock = join(cwd, ".crowdians", "lock");
  mkdirSync(lock);
  writeFileSync(join(lock, process.pid + "-" + randomUUID()), "");
  const started = performance.now();
  assert.equal(stop("claude"), undefined);
  assert.ok(performance.now() - started < 1500);
  rmSync(lock, { recursive: true });
  assert.ok(run(["save", "Requested while off"], "Manual").id);
  run(["mode", "suggest"]);
  const systemMessage = "Crowdians: 기록할 만한 결정이 있다면 '기록해줘'라고 요청하세요.";
  assert.deepEqual(stop("claude"), { systemMessage });
  assert.deepEqual(stop("codex"), { systemMessage });
  assert.deepEqual(stop("antigravity"), { decision: "stop", systemMessage });
  writeFileSync(join(cwd, "more-work"), "changed");
  assert.equal(stop("claude"), undefined);
  const { metrics } = run(["doctor", "--json"]);
  assert.equal(metrics.reviews, 3);
  assert.equal(metrics.limit + metrics.cooldown, 1);
  assert.ok(run(["save", "Manual"], "Requested by the user").id);
});

test("non-interactive discard needs no confirmation and accepts --yes", t => {
  const { run } = setup(t);
  for (const flags of [[], ["--yes"], ["-y"]]) {
    const { id } = run(["save", "Draft"], "body");
    run(["discard", id, "extra"], "", false);
    assert.equal(run(["discard", ...flags, id]).discarded, id);
  }
  assert.deepEqual(run(["list"]), []);
});

function commitForCheckpoint(git, title) {
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", title);
  return git("rev-parse", "HEAD").toString().trim();
}

test("checkpoint links many drafts and commits, preserving revision history through submission", t => {
  const { run, env, git, cwd } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  const a = run(["save", "A"], "first");
  const b = run(["save", "B"], "second");
  const pair = item => item.id + "@" + item.head_id;
  const pending = () => run(["checkpoint", "--pending", "--json"]);
  assert.deepEqual(pending(), [{ id: a.id, head_id: a.head_id, title: "A" }, { id: b.id, head_id: b.head_id, title: "B" }]);
  const first = commitForCheckpoint(git, "first");
  const second = commitForCheckpoint(git, "second");
  run(["checkpoint", first.slice(0, 8), pair(a), pair(b)]);
  assert.deepEqual(pending(), []);
  run(["checkpoint", second, pair(a)]);
  run(["checkpoint", second, pair(a)]);
  const next = run(["save", "A", a.id, "--expected-head", a.head_id], "updated");
  assert.deepEqual(pending(), [{ id: next.id, head_id: next.head_id, title: "A" }]);
  const third = commitForCheckpoint(git, "third");
  run(["checkpoint", third, pair(b), pair(a)], "", false);
  assert.deepEqual(run(["show", b.id]).revisions[0].commits, [{ commit_id: first, title: "first" }]);
  run(["checkpoint", third, pair(next)]);
  assert.deepEqual(pending(), []);
  const hashes = run(["show", a.id]).revisions.map(r => r.commits.map(c => c.commit_id));
  assert.deepEqual(hashes, [[first, second], [first, second, third]]);
  assert.ok(!readFileSync(join(cwd, ".crowdians/state.json"), "utf8").includes(env.CODEX_THREAD_ID));
  env.EXPECT_COMMIT = [first, second, third].join(",");
  env.EXPECT_TITLES = "first,second,third";
  run(["submit", a.id, "--yes"]);
  run(["checkpoint", third, pair(next)], "", false);
});

test("linked commits carry a bounded first line and leave out sensitive ones", t => {
  const { run, git, cwd } = setup(t);
  const { id } = run(["save", "A"], "body");
  const long = commitForCheckpoint(git, "😀".repeat(600));
  const secret = commitForCheckpoint(git, "set token=" + "x".repeat(12));
  const folded = commitForCheckpoint(git, "subject\nprivate detail\n\nbody");
  git("replace", folded, long);
  // User settings must not change the encoding or put signature details before the message.
  git("config", "i18n.logOutputEncoding", "EUC-KR");
  git("config", "log.showSignature", "true");
  const raw = git("cat-file", "commit", commitForCheckpoint(git, "한글 제목")).toString();
  const object = join(cwd, "signed-commit");
  writeFileSync(object, raw.replace("\n\n", "\ngpgsig -----BEGIN SSH SIGNATURE-----\n AAAA\n -----END SSH SIGNATURE-----\n\n"));
  const signed = git("hash-object", "-t", "commit", "-w", object).toString().trim();
  writeFileSync(object, raw.replace("\n\n", "\n\n\n"));
  const blank = git("hash-object", "-t", "commit", "-w", object).toString().trim();
  for (const hash of [long, secret, folded, signed, blank]) run(["checkpoint", hash, id]);
  assert.deepEqual(run(["show", id]).revisions[0].commits,
    [{ commit_id: long, title: "😀".repeat(500) }, { commit_id: secret }, { commit_id: folded, title: "subject" }, { commit_id: signed, title: "한글 제목" }, { commit_id: blank }]);
});

test("commits stored by earlier clients are linked with their first line only", t => {
  const { run, git, cwd } = setup(t);
  const { id } = run(["save", "A"], "body");
  const commit_id = commitForCheckpoint(git, "subject\nprivate detail");
  const file = join(cwd, ".crowdians/state.json");
  const state = JSON.parse(readFileSync(file));
  Object.assign(state.drafts[id], { commit: { commit_id, title: "subject private detail" }, commitConfirmed: true });
  writeFileSync(file, JSON.stringify(state));
  assert.deepEqual(run(["show", id]).revisions[0].commits, [{ commit_id, title: "subject" }]);
});

test("checkpoint isolates sessions, rejects invalid hashes and never advances a frozen draft", t => {
  const { run, env, git, cwd } = setup(t);
  env.CROWDIANS_AGENT = "claude-code";
  const session = env.CROWDIANS_SESSION_ID = randomUUID();
  const a = run(["save", "A"], "body");
  const pair = a.id + "@" + a.head_id;
  const first = commitForCheckpoint(git, "first");
  const link = ["checkpoint", first, pair];
  const pending = () => run(["checkpoint", "--pending"]);
  env.CROWDIANS_SESSION_ID = randomUUID();
  assert.deepEqual(pending(), []);
  run(link, "", false);
  delete env.CROWDIANS_SESSION_ID;
  run(link, "", false);
  env.CROWDIANS_SESSION_ID = session;
  run(["checkpoint", first, a.id], "", false);
  run(["checkpoint", "HEAD", pair], "", false);
  assert.deepEqual(pending(), [{ id: a.id, head_id: a.head_id, title: "A" }]);
  const file = join(cwd, ".crowdians/state.json");
  const state = JSON.parse(readFileSync(file));
  for (const blocked of [{bundle: {candidates: [{ document_id: a.id }]}}, {deleted: {[a.id]: "deleted"}}]) {
    writeFileSync(file, JSON.stringify({ ...state, ...blocked }));
    assert.deepEqual(pending(), []);
    run(link, "", false);
  }
  state.drafts[a.id].batchSize = 1;
  writeFileSync(file, JSON.stringify(state));
  assert.deepEqual(pending(), []);
  run(link, "", false);
});

test("checkpoint accepts manual IDs and combines explicit links up to the API limit", t => {
  const { run, git, cwd } = setup(t);
  const first = commitForCheckpoint(git, "first");
  const a = run(["save", "--commit", first, "manual"], "body");
  assert.deepEqual(run(["checkpoint", "--pending"]), []);
  const second = commitForCheckpoint(git, "second");
  run(["checkpoint", second, a.id.slice(0, 8)]);
  const file = join(cwd, ".crowdians/state.json");
  const state = JSON.parse(readFileSync(file));
  const commits = state.drafts[a.id].revisions[0].commits;
  assert.deepEqual(commits.map(c => c.commit_id), [first, second]);
  for (let i = 0; i < 18; i++) commits.push({ commit_id: i.toString(16).padStart(40, "0") });
  writeFileSync(file, JSON.stringify(state));
  run(["checkpoint", commitForCheckpoint(git, "overflow"), a.id], "", false);
  assert.deepEqual(JSON.parse(readFileSync(file)), state);
});

test("link --list works before initialization without creating project files", t => {
  const { run, cwd, env } = setup(t, false);
  assert.deepEqual(run(["link", "--list", "--json"]), { items: [{ id: env.REPO, name: "project" }] });
  run(["link", "--list", "--show"], "", false);
  delete env.CROWDIANS_CLI_TOKEN;
  run(["link", "--list"], "", false);
  assert.match(run.stderr, /crowdians login/);
  assert.equal(existsSync(join(cwd, ".crowdians")), false);
  assert.equal(existsSync(join(cwd, ".gitignore")), false);
});

test("empty search keeps stdout intact and reports unsent and pending counts on stderr", t => {
  const { run, env } = setup(t);
  const empty = { items: [], next_cursor: null };
  assert.deepEqual(run(["search", "empty"]), empty);
  assert.doesNotMatch(run.stderr, /Local drafts/);
  const { id } = run(["save", "pending"], "body");
  env.EXPECT_COMMIT = "";
  run(["submit", id, "--yes"]);
  run(["save", "local"], "body");
  for (const flags of [[], ["--json"]]) {
    assert.deepEqual(run(["search", "empty", ...flags]), empty);
    assert.match(run.stderr, /1 unsent, 1 pending.*crowdians list.*crowdians find/);
  }
});

test("link --list follows the environment token even when linked elsewhere", t => {
  const { run, env } = setup(t);
  const linked = env.REPO;
  env.REPO = randomUUID();
  assert.deepEqual(run(["link", "--list"]).items, [{ id: env.REPO, name: "project" }]);
  assert.equal(run(["link", "--show"]).repository, linked);
});

test("link --list collects all pages and rejects repository arguments", t => {
  const { run, env } = setup(t, false);
  env.SECOND_REPO = randomUUID();
  assert.deepEqual(run(["link", "--list"]).items, [
    { id: env.REPO, name: "first" }, { id: env.SECOND_REPO, name: "second" },
  ]);
  run(["link", "--list", "--repo", env.REPO], "", false);
  run(["link", "--list", env.REPO], "", false);
});

test("empty search excludes deleted drafts and inactive receipts", t => {
  const { run, cwd } = setup(t);
  const { id } = run(["save", "deleted"], "body");
  const file = join(cwd, ".crowdians/state.json");
  const state = JSON.parse(readFileSync(file, "utf8"));
  state.deleted[id] = true;
  for (const status of ["discarded", "registered", "deleted"])
    state.receipts[randomUUID()] = { state: status };
  writeFileSync(file, JSON.stringify(state));
  assert.deepEqual(run(["search", "empty"]), { items: [], next_cursor: null });
  assert.doesNotMatch(run.stderr, /Local drafts/);
});

test("quiet saves search before writing across sessions and only update a reviewed head", t => {
  const { run, env } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  const original = ["save", "--quiet", "팀 초대 링크 만료 시간"];
  const body = "초대 링크의 유효기간은 24시간이다.";
  assert.equal(run(original, body), undefined);
  assert.equal(run(original, body), undefined);
  const [first] = run(["list"]);
  env.CODEX_THREAD_ID = randomUUID();
  assert.deepEqual(run(original, body), { saved: false, reason: "duplicate" });
  assert.deepEqual(run(["checkpoint", "--pending"]), []);
  const revised = ["save", "--quiet", "초대링크 유효기간 48시간"];
  const change = "초대 링크를 24시간에서 48시간으로 연장한다.";
  const review = run(revised, change);
  assert.equal(review.saved, false);
  assert.equal(review.reason, "candidates");
  assert.deepEqual(review.candidates, [{ id: first.id, head_id: first.head_id, state: "local", saved_at: first.saved_at,
    title: first.title, text: body }]);
  assert.equal(run(["list"]).length, 1);
  const stamp = review.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  assert.equal(run([...revised, "--distinct-from", stamp], change + " 추가").reason, "deferred");
  assert.equal(run([...revised, first.id, "--expected-head", first.head_id], change), undefined);
  assert.equal(run([...revised, "--distinct-from", stamp], change).reason, "duplicate");
  const records = run(["list"]);
  assert.equal(records.length, 1);
  assert.equal(records[0].revisions, 2);
  assert.equal(run(["show", first.id]).revisions[1].parent_id, first.head_id);
});

test("Claude can use the quiet update example verbatim with a revised title and stdin", t => {
  const { run, env } = setup(t);
  env.CLAUDE_CODE_SESSION_ID = randomUUID();
  const original = run(["save", "초대 링크 유효기간 24시간"], "유출 위험 때문에 24시간 후 만료한다.");
  env.CLAUDE_CODE_SESSION_ID = randomUUID();
  const title = "초대 링크 유효기간 48시간";
  const body = "유출 위험 때문에 24시간으로 정했지만 시차를 고려해 48시간으로 늘린다.";
  const review = run(["save", "--quiet", title], body);
  const line = review.next.split("\n").find(s => s.startsWith("crowdians save "));
  assert.equal(line, `crowdians save --quiet "Revised title" ${original.id} --expected-head ${original.head_id}`);
  assert.doesNotMatch(review.next, /append ID/i);
  assert.match(review.next, /Never retry an error/);
  // The two malformed argument shapes seen in Claude must never create a draft.
  const args = line.split('"Revised title" ')[1].split(" ");
  for (const extra of ["--append", "append"]) {
    run(["save", "--quiet", title, extra, ...args], body, false);
    assert.match(run.stderr, extra.startsWith("--") ? /Check the options/ : /Enter the full UUID/);
  }
  assert.equal(run(["save", "--quiet", title, ...args], body), undefined);
  const records = run(["list"]);
  assert.equal(records.length, 1);
  assert.equal(records[0].id, original.id);
  const revisions = run(["show", original.id]).revisions;
  assert.equal(revisions.length, 2);
  assert.equal(revisions[1].parent_id, original.head_id);
  assert.equal(revisions[1].markdown, body);
});

test("commit review retains the verified hash for both edit and distinct retries", t => {
  const { run, git, env } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  const { id, head_id } = run(["save", "Email invite expiration"], "Expire in 24 hours");
  const hash = commitForCheckpoint(git, "Implement reminder");
  const args = ["save", "--quiet", "--commit", hash.slice(0, 10), "Email invite expiration reminder"];
  const text = "Send an alert to admins";
  const { next } = run(args, text);
  assert.ok(next.includes(`save --quiet --commit ${hash} "Revised title" ${id} --expected-head ${head_id}`));
  const retry = next.match(/--commit ([a-f0-9]+) --distinct-from ([a-f0-9]+)/);
  assert.equal(retry[1], hash);
  assert.equal(run(["save", "--quiet", "--commit", retry[1], args.at(-1), "--distinct-from", retry[2]], text), undefined);
  const [saved] = run(["find", "--for-update", "reminder"]);
  assert.equal(run(["show", saved.id]).revisions[0].commits[0].commit_id, hash);
  assert.equal(run(["show", id]).revisions[0].commits.length, 0);
});

test("a reviewed distinction expires when a new candidate appears or a matched head changes", t => {
  const { run, env } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  const { id, head_id } = run(["save", "Email invite expiration"], "Expire in 24 hours");
  const args = ["save", "--quiet", "Email invite expiration reminder"];
  const text = "Send an alert to admins";
  const stamp = () => run(args, text).next.match(/--distinct-from ([a-f0-9]+)/)[1];
  const before = stamp();
  run(["save", "Email invite expiration", id, "--expected-head", head_id], "Expire in 48 hours");
  assert.equal(run([...args, "--distinct-from", before], text).reason, "deferred");
  const second = stamp();
  run(["save", "Email invite expiration logging"], "Log expired links");
  assert.equal(run([...args, "--distinct-from", second], text).reason, "deferred");
  const current = stamp();
  assert.equal(run([...args, "--distinct-from", current, "--link", id], text), undefined);
  const [saved] = run(["find", "--for-update", "reminder"]);
  assert.deepEqual(saved.links, [{ target_document_id: id }]);
  run(["save", "manual", "--distinct-from", current], text, false);
  assert.equal(run(["list"]).length, 3);
});

test("quiet edits preserve manual Markdown, even after the agent learns its new head", t => {
  const { run, env } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  const { id, draft_path } = run(["save", "초대 링크 기간"], "기한은 하루다.");
  const manual = "사용자 직접 수정 내용";
  writeFileSync(draft_path, manual);
  const result = run(["save", "--quiet", "초대 링크 기간"], "기한은 이틀이다.");
  assert.equal(result.candidates[0].state, "protected");
  assert.ok(!JSON.stringify(result).includes(manual));
  const args = ["save", "--quiet", "초대 링크 기간", id, "--expected-head", result.candidates[0].head_id];
  assert.equal(run(args, "덮어쓰기").reason, "deferred");
  assert.equal(readFileSync(draft_path, "utf8"), manual);
  assert.equal(run(["list"])[0].revisions, 2);
});

test("quiet saves compare cached submissions and only link a change to the registered record", t => {
  const { run, env, cwd } = setup(t);
  env.CODEX_THREAD_ID = randomUUID();
  const { id, head_id } = run(["save", "초대 링크 만료 24시간"], "유효기간은 하루다.");
  const index = join(cwd, ".crowdians", "state.json");
  const state = JSON.parse(readFileSync(index));
  state.history = { [id]: state.drafts[id].revisions };
  delete state.drafts[id];
  state.receipts[id] = { head_id, state: "registered", registered_head_id: head_id };
  writeFileSync(index, JSON.stringify(state));
  const args = ["save", "--quiet", "초대 링크 만료 48시간"];
  const text = "유효기간을 이틀로 연장한다.";
  const review = run(args, text);
  assert.equal(review.candidates[0].state, "registered");
  assert.equal(run([...args, id, "--expected-head", head_id], text).reason, "deferred");
  const stamp = review.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  assert.equal(run([...args, "--distinct-from", stamp, "--link", id], text), undefined);
  const [saved] = run(["find", "--for-update", "이틀"]);
  assert.deepEqual(saved.links, [{ target_document_id: id }]);
  assert.notEqual(saved.id, id);
  assert.equal(run(["show", id]).head_id, head_id);
});

test("quiet saves reverse an unlinked change to a pending record and keep the original intact", t => {
  const { run, env, cwd } = setup(t);
  env.CLAUDE_CODE_SESSION_ID = randomUUID();
  const original = ["save", "--quiet", "초대 링크 유효기간 24시간"];
  const body = "하루 뒤 만료한다.";
  assert.equal(run(original, body), undefined);
  const [pending] = run(["list"]);
  const index = join(cwd, ".crowdians", "state.json");
  const state = JSON.parse(readFileSync(index));
  state.history[pending.id] = state.drafts[pending.id].revisions;
  delete state.drafts[pending.id];
  state.receipts[pending.id] = { state: "pending", head_id: pending.head_id };
  writeFileSync(index, JSON.stringify(state));

  const change = ["save", "--quiet", "초대 링크 유효기간 48시간"];
  const proposal = run(change, "이틀 뒤 만료한다.\n");
  const stamp = proposal.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  assert.equal(run([...change, "--distinct-from", stamp], "이틀 뒤 만료한다."), undefined);
  const [changed] = run(["list", "--unsent"]);
  assert.deepEqual(run(["show", changed.id]).revisions[0].links, []);
  const reversal = run(original, body);
  assert.deepEqual(reversal.candidates.map(c => c.id), [changed.id, pending.id]);
  assert.ok(reversal.next.includes(`${changed.id} --expected-head ${changed.head_id}`));
  assert.doesNotMatch(reversal.next, /--distinct-from/);
  assert.equal(run([...original, changed.id, "--expected-head", changed.head_id], body), undefined);
  const [latest] = run(["list", "--unsent"]);
  assert.equal(latest.id, changed.id);
  assert.equal(latest.revisions, 2);
  assert.equal(run(["show", latest.id]).revisions.at(-1).markdown, body);
  assert.equal(run(["show", pending.id]).head_id, pending.head_id);
  env.CLAUDE_CODE_SESSION_ID = randomUUID();
  assert.equal(run(original, body).reason, "duplicate");
});

test("a mixed reversal can restore a pending policy without rewriting the local reminder", t => {
  const { run, env, cwd } = setup(t);
  env.CLAUDE_CODE_SESSION_ID = randomUUID();
  const title = "팀 초대 링크 유효기간";
  const original = run(["save", title], "24시간 후 만료한다.");
  const change = run(["save", title], "48시간 후 만료한다.");
  const reminder = run(["save", title + " 알림"], "만료 6시간 전에 알린다.");
  const index = join(cwd, ".crowdians", "state.json");
  const state = JSON.parse(readFileSync(index));
  for (const { id, head_id } of [original, change]) {
    state.history[id] = state.drafts[id].revisions;
    delete state.drafts[id];
    state.receipts[id] = { state: "pending", head_id };
  }
  writeFileSync(index, JSON.stringify(state));

  const args = ["save", "--quiet", title];
  const body = "24시간 후 만료한다.";
  const review = run(args, body);
  assert.deepEqual(review.candidates.map(c => c.id), [change.id, reminder.id, original.id]);
  const stamp = review.next.match(/--distinct-from ([a-f0-9]+)/)[1];
  assert.equal(run([...args, "--distinct-from", stamp], body), undefined);
  const drafts = run(["list", "--unsent"]);
  assert.equal(drafts.length, 2);
  const restored = drafts.find(d => d.title === title);
  assert.ok(![original.id, change.id, reminder.id].includes(restored.id));
  assert.equal(run(["show", restored.id]).revisions[0].markdown, body);
  for (const record of [original, change, reminder])
    assert.equal(run(["show", record.id]).head_id, record.head_id);
  assert.equal(run([...args, "--distinct-from", stamp], body).reason, "duplicate");
});

test("a four-preview reversal ranks the matching member policy first and leaves the guest policy untouched", t => {
  const { run, env, cwd } = setup(t);
  env.CLAUDE_CODE_SESSION_ID = randomUUID();
  const title = "팀 초대 링크 유효기간";
  const body = "일반 멤버 초대는 24시간 후 만료한다.";
  const original = run(["save", title], body);
  const target = run(["save", title], "일반 멤버 초대는 48시간 후 만료한다.");
  const other = run(["save", title], "게스트 초대는 12시간 후 만료한다.");
  const reminder = run(["save", title + " 알림"], "만료 6시간 전에 알린다.");
  const index = join(cwd, ".crowdians", "state.json");
  const state = JSON.parse(readFileSync(index));
  for (const { id, head_id } of [original, reminder]) {
    state.history[id] = state.drafts[id].revisions;
    delete state.drafts[id];
    state.receipts[id] = { state: "pending", head_id };
  }
  writeFileSync(index, JSON.stringify(state));

  const args = ["save", "--quiet", title];
  const result = run(args, body);
  assert.deepEqual(result.candidates.map(c => c.id), [target.id, other.id, reminder.id, original.id]);
  assert.match(result.next, /for this save only.*out of your reply.*requested format/);
  assert.doesNotMatch(result.next, /Stop if unchanged/);
  assert.match(result.next, /last record is historical context only.*newer decision.*Otherwise stop/);
  assert.ok(!result.next.includes(other.id));
  const first = result.candidates[0];
  assert.equal(run([...args, first.id, "--expected-head", first.head_id], body), undefined);
  const saved = run(["show", target.id]);
  assert.equal(saved.revisions.length, 2);
  assert.equal(saved.revisions[1].parent_id, target.head_id);
  assert.equal(saved.revisions[1].markdown, body);
  for (const record of [other, reminder, original])
    assert.equal(run(["show", record.id]).head_id, record.head_id);
});

test("Codex reinstall preserves approval positions beside later custom hooks", t => {
  const { run, cwd } = setup(t, false);
  run(["init", "--agent", "codex"]);
  const file = join(cwd, ".codex/hooks.json");
  const config = JSON.parse(readFileSync(file, "utf8"));
  config.hooks.UserPromptSubmit.push({ hooks: [{ type: "command", command: "custom" }] });
  config.hooks.Stop[0].hooks.push({ type: "command", command: "custom" });
  writeFileSync(file, JSON.stringify(config));
  run(["agent", "add", "codex"]);
  assert.deepEqual(JSON.parse(readFileSync(file, "utf8")), config);
});

test("doctor distinguishes installed hooks from Codex trust in the current project", t => {
  const { run, cwd, env } = setup(t, false);
  const check = () => run(["doctor", "--check-write", "--check-codex", "--json"]);
  run(["init", "--no-agent"]);
  assert.equal(check().codexHookTrust, "not_installed");
  run(["agent", "add", "codex"]);
  const bin = join(cwd, "bin");
  mkdirSync(bin);
  env.PATH = bin + ":" + env.PATH;
  writeFileSync(join(bin, "codex"), `#!/usr/bin/env node
const { createInterface } = require("node:readline");
createInterface({ input: process.stdin }).on("line", line => {
  const { method, params, id } = JSON.parse(line);
  if (method === "initialize") console.log(JSON.stringify({ id, result: {} }));
  else if (method === "hooks/list") {
    const root = params.cwds[0];
    const hook = { sourcePath: root + "/.codex/hooks.json", command: "crowdians hook codex",
      eventName: "userPromptSubmit", enabled: true, trustStatus: "trusted" };
    const state = process.env.QA_STATUS;
    const hooks = [hook, { ...hook, eventName: "stop", trustStatus: state, enabled: state !== "disabled" },
      { ...hook, eventName: "stop", sourcePath: "/other/.codex/hooks.json" }];
    if (state === "absent") hooks.splice(1, 1);
    if (state === "invalid") console.log("invalid data");
    else console.log(JSON.stringify({ id, result: { data: [{ hooks }] } }));
  } else if (method !== "initialized") process.exit(1);
});`, { mode: 0o755 });
  assert.equal(run(["doctor", "--json"]).codexHookTrust, undefined);
  for (const [value, expected] of [["untrusted", "needs_review"], ["modified", "needs_review"],
    ["disabled", "disabled"], ["absent", "not_loaded"], ["invalid", "unknown"], ["trusted", "trusted"]]) {
    env.QA_STATUS = value;
    const report = check();
    assert.equal(report.hooks.codex, true);
    assert.equal(report.indexWritable, true);
    assert.equal(report.codexHookTrust, expected);
    assert.equal(report.issues.some(i => i.code.startsWith("CODEX_HOOK_")), expected !== "trusted");
  }
});
