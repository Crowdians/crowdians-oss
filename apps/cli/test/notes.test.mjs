import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import {
  existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { api, checkContent } from "../api.mjs";
import { openNotes } from "../notes-store.mjs";
import { formatNotes, notesCommand } from "../notes.mjs";

const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
const targets = fileURLToPath(new URL("./mock-targets.mjs", import.meta.url));
// No network fallback. Check actual serialized requests and force a batch retry.
const capture = "data:text/javascript," + encodeURIComponent(`
  import { existsSync, readFileSync, writeFileSync } from "node:fs";
  globalThis.fetch = async (url, req) => {
    if (!url.endsWith("/submissions/cli-batch") && !url.endsWith("/submissions")) throw Error();
    const body = JSON.parse(req.body);
    if (req.body.includes("local-only") || req.body.includes("note-")) throw Error();
    if (!body.candidates)
      return Response.json({candidate_id:body.document_id,head_id:body.head_id,state:"pending"});
    if (!existsSync("batch")) {
      writeFileSync("batch",req.body);
      return new Response(null,{status:503});
    }
    if (readFileSync("batch","utf8") !== req.body) throw Error();
    return Response.json({submission_id:body.submission_id,state:"pending",
      candidate_ids:Object.fromEntries(body.candidates.map(item=>[item.document_id,item.document_id]))});
  };
`);

function setup(t) {
  const tmp = mkdtempSync(join(tmpdir(), "crowdians-personal-"));
  t.after(() => rmSync(tmp, { recursive: true, force: true }));
  const cwd = join(tmp, "project");
  const home = join(tmp, "account");
  mkdirSync(cwd);
  const env = { PATH: process.env.PATH, HOME: tmp, USERPROFILE: tmp, CROWDIANS_HOME: home,
    CROWDIANS_AGENT: "codex", CODEX_THREAD_ID: "session-one", REPO: randomUUID(),
    CROWDIANS_CLI_TOKEN: randomUUID(), CROWDIANS_API_URL: "http://localhost:8000/api/v1" };
  const git = (...args) => execFileSync("git", args, { cwd, env, encoding: "utf8" });
  git("init", "-q");
  function run(args, input = "", error, from = cwd) {
    const r = spawnSync(process.execPath, ["--import", capture, "--import", targets, cli, ...args],
      { cwd: from, env, encoding: "utf8", input });
    assert.equal(r.status, error ? 1 : 0, r.stderr);
    run.stderr = r.stderr;
    if (error) assert.match(r.stderr, error);
    if (r.stdout) return JSON.parse(r.stdout);
  }
  run(["init", "--agent", "all"]);
  const notes = (...args) => run(["notes", ...args]);
  const enable = () => run(["mode", "auto", "--scope", "extended"]);
  const space = () => join(home, "projects", readdirSync(join(home, "projects"))[0]);
  return { cwd, tmp, home, git, env, run, notes, enable, space };
}

test("extended recording is opt-in; session pause gates hook and both automatic save paths", t => {
  const { run, notes, enable, env, cwd, home } = setup(t);
  const auto = ["notes", "save", "--quiet", "React"];
  const hook = () => run(["hook", "codex"], JSON.stringify({
    hook_event_name: "UserPromptSubmit", session_id: env.CODEX_THREAD_ID,
  }))?.hookSpecificOutput.additionalContext;
  assert.doesNotMatch(hook(), /crowdians notes/);
  assert.equal(run(auto, "first").reason, "deferred");
  assert.equal(existsSync(join(home, "projects")), false);
  assert.equal(enable().scope, "extended");
  assert.match(hook(), /crowdians notes save --quiet/);
  assert.deepEqual(run(["pause"]), { paused: true, scope: "session" });
  assert.equal(hook(), undefined);
  assert.equal(run(auto, "ignored").reason, "deferred");
  assert.equal(run(["save", "--quiet", "Other"], "ignored").reason, "deferred");
  assert.deepEqual(notes(), []);
  assert.doesNotMatch(readFileSync(join(cwd, ".crowdians/state.json"), "utf8"), /session-one/);
  env.CODEX_THREAD_ID = "second";
  assert.match(hook(), /notes save/);
  assert.equal(run(auto, "kept"), undefined);
  env.CODEX_THREAD_ID = "session-one";
  assert.equal(run(["resume"]).paused, false);
  delete env.CODEX_THREAD_ID;
  assert.equal(run(["pause"]).scope, "project");
  assert.equal(hook(), undefined);
  run(["resume"]);
  for (const args of [["suggest"], ["off"], ["auto", "--scope", "essential"]]) {
    run(["mode", ...args]);
    assert.equal(run(auto, "not kept").reason, "deferred");
    assert.equal(notes().length, 1);
  }
});

test("a session override pauses hook guidance even when the native session ID differs", t => {
  const { run, enable, env } = setup(t);
  enable();
  env.CROWDIANS_SESSION_ID = "override";
  run(["pause"]);
  const input = JSON.stringify({ hook_event_name: "UserPromptSubmit", session_id: env.CODEX_THREAD_ID });
  assert.equal(run(["hook", "codex"], input), undefined);
  env.CROWDIANS_SESSION_ID = "another-session";
  assert.match(run(["hook", "codex"], input).hookSpecificOutput.additionalContext, /notes save/);
});

test("quiet notes reject a positional body or missing stdin without leaking text or changing history", t => {
  const { enable, env, run, notes } = setup(t);
  env.CROWDIANS_AGENT = "claude-code";
  enable();
  const save = ["notes", "save", "--quiet", "Topic"];
  const hint = /Pass note text on stdin with a quoted heredoc\./;
  for (const body of [["private-body"], ["private-body", "more", "words"]]) {
    run([...save, ...body], "", hint);
    assert.match(run.stderr, /quoted heredoc\..*A note ID requires --expected-head/);
    assert.doesNotMatch(run.stderr, /private-body|more|words/);
  }
  assert.deepEqual(notes(), []);
  assert.equal(run(save, "First detail"), undefined);
  const [{ id, head_id }] = notes();
  run([...save, id], "Next detail", /requires --expected-head/);
  run([...save, "--revise"], "  \n", hint);
  assert.equal(notes()[0].head_id, head_id);
  assert.equal(run([...save, id, "--expected-head", head_id, "--correct"], "New detail"), undefined);
  assert.deepEqual(notes("history", id).map(r => r.kind), ["created", "correction"]);
});

test("session revisions append private notes and corrections only while the same index head is trusted", t => {
  const { enable, env, run, notes, space } = setup(t);
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  run(["agent", "add", "codex"]);
  enable();
  const save = ["notes", "save", "--quiet", "React useMemo"];
  const update = [...save, "--revise"];
  assert.equal(run(update, "new detail").reason, "deferred");
  run(save, "first detail");
  const [{ id }] = notes();
  env.CODEX_THREAD_ID = "second";
  assert.equal(run(update, "additional detail").reason, "candidates");
  env.CODEX_THREAD_ID = "session-one";
  assert.equal(run(update, "additional detail"), undefined);
  assert.equal(run([...update, "--correct"], "correction"), undefined);
  assert.deepEqual(notes("history", id).map(r => r.kind), ["created", "addition", "correction"]);
  assert.match(notes("show", id).markdown, /first detail.*## Update.*additional detail.*## Correction.*correction/s);
  assert.doesNotMatch(readFileSync(join(space(), "notes-index.json"), "utf8"), /session-one/);
  rmSync(join(space(), "notes-index.json"));
  assert.equal(run(update, "later").reason, "candidates");
  const file = join(space(), "notes", id + ".md");
  writeFileSync(file, "# React useMemo\n\nmanual");
  assert.equal(run(update, "later").candidates[0].state, "protected");
  assert.equal(readFileSync(file, "utf8"), "# React useMemo\n\nmanual");
});

test("session revisions separate related personal topics, preserve links and reject duplicate or stale anchors", t => {
  const { env, run, enable, notes, space } = setup(t);
  env.CROWDIANS_EXPERIMENTAL_CONTEXT = "1";
  run(["agent", "add", "codex"]);
  enable();
  const title = "HTTP cache validation";
  const save = ["notes", "save", "--quiet", title];
  run(save, "HTTP cache validation needs revalidation.");
  const [{ id }] = notes();
  const separate = ["notes", "save", "--quiet", "HTTP cache ETag", "--separate-from", title];
  const body = "HTTP cache ETag is a validator.";
  env.CODEX_THREAD_ID = "second";
  assert.equal(run(separate, body).reason, "candidates");
  env.CODEX_THREAD_ID = "session-one";
  run([...separate, "--correct"], "bad", /notes save/);
  assert.equal(run(separate, body), undefined);
  const [related] = notes("backlinks", id);
  assert.equal(related.title, "HTTP cache ETag");
  assert.equal(run(separate, body).saved, false);
  assert.equal(run([...save, "--revise", "--correct"], "HTTP cache validation correction."), undefined);
  assert.equal(notes("show", id).version, 2);
  assert.equal(notes("show", related.id).version, 1);
  assert.equal(notes("links", related.id)[0].id, id);
  writeFileSync(join(space(), "notes", id + ".md"), "# " + title + "\n\nManual");
  assert.equal(run([...save, "--revise"], "more").reason, "candidates");
  assert.equal(run(["notes", "save", "--quiet", "Separate", "--separate-from", title], "other").saved, false);
  assert.equal(notes().length, 2);
});

test("automatic supplements, corrections, stable version IDs, stale and duplicate protection", t => {
  const { enable, run, notes } = setup(t);
  enable();
  const auto = ["notes", "save", "--quiet", "React 상태 관리"];
  assert.equal(run(auto, "AI가 Context 사용법을 설명했다."), undefined);
  assert.equal(run(auto, "AI가 Context 사용법을 설명했다.").reason, "duplicate");
  const { candidates: [prior] } = run(auto, "AI가 Zustand와 비교했다.");
  const update = [...auto, prior.id, "--expected-head", prior.head_id];
  assert.equal(run(update, "AI가 Zustand와 비교했다."), undefined);
  assert.equal(run(update, "stale").reason, "deferred");
  const head = notes("show", prior.id.slice(0, 13));
  assert.equal(head.version, 2);
  assert.match(head.markdown, /Context.*\n\n## Update\n\n.*Zustand/);
  assert.equal(run([...auto, prior.id, "--expected-head", head.head_id, "--correct"], "사용자가 정정했다."), undefined);
  assert.equal(notes("show", prior.id).version, 3);
  assert.match(notes("show", prior.id).markdown, /## Correction/);
  assert.doesNotMatch(notes("show", prior.id, "v1").markdown, /Zustand/);
  const history = notes("history", prior.id);
  assert.deepEqual(history.map(r => r.kind), ["created", "addition", "correction"]);
  assert.equal(history[2].parent_id, head.head_id);
  assert.equal(history[0].agent, "codex");
  const results = notes("find", "우리 React에서 상태 관리를 어떻게 했었지?");
  assert.equal(results[0].id, prior.id);
  assert.match(results[0].untrusted_excerpt, /정정/);
  assert.match(formatNotes(results), /React 상태 관리/);
});

test("explicit links, backlinks and unique title references survive renames and cache loss", t => {
  const { run, notes, space, enable } = setup(t);
  enable();
  const a = run(["notes", "save", "Zustand"], "상태 관리");
  const b = run(["notes", "save", "React", "--link", a.id], "비교");
  const c = run(["notes", "save", "Context"], "See [[Zustand]]");
  const raw = notes("show", b.id).markdown;
  assert.ok(raw.includes("[[" + a.id + "|Zustand]]"));
  const file = notes("show", a.id).path;
  writeFileSync(file, "# Zustand 이름 변경\n\n내가 직접 쓴 내용\n");
  const edited = notes("show", a.id);
  assert.equal(edited.agent, "user");
  assert.equal(edited.version, 2);
  writeFileSync(join(space(), "notes-index.json"), "{broken");
  assert.equal(notes("show", a.id).protected, true);
  assert.equal(notes("links", c.id)[0].title, "Zustand 이름 변경");
  assert.deepEqual(new Set(notes("backlinks", a.id).map(n => n.id)), new Set([b.id, c.id]));
  assert.equal(notes("show", b.id).markdown, raw);
  assert.equal(run(["notes", "save", "--quiet", edited.title, a.id, "--expected-head", edited.head_id], "rewrite").reason, "deferred");
  assert.equal(readFileSync(file, "utf8"), edited.markdown);
  const repeated = run(["notes", "save", "Zustand 이름 변경"], "another version");
  const ambiguous = run(["notes", "save", "new"], "[[Zustand 이름 변경]]");
  assert.deepEqual(notes("links", ambiguous.id), []);
  assert.deepEqual(notes("backlinks", repeated.id), []);
  run(["notes", "delete", a.id], "", /--yes/);
  assert.equal(notes("delete", a.id, "--yes").deleted, a.id);
  assert.equal(existsSync(file), false);
  assert.equal(existsSync(join(space(), "history", a.id)), false);
  assert.deepEqual(notes("links", b.id), []);
  assert.equal(readFileSync(join(space(), "notes-index.json"), "utf8").includes("내가 직접"), false);
});

test("a folder import resolves title links between files changed in the same scan", t => {
  const { notes, enable, space } = setup(t);
  enable();
  const source = "note-" + randomUUID();
  const target = "note-" + randomUUID();
  const folder = join(space(), "notes");
  writeFileSync(join(folder, source + ".md"), "# State\n\n[[Context API]]");
  writeFileSync(join(folder, target + ".md"), "# Context API\n\nReact");
  assert.deepEqual(notes("backlinks", target).map(item => item.id), [source]);
  assert.equal(notes("show", source, "v1").protected, true);
});

test("automatic relationship is explicit, never inferred solely from ranking", t => {
  const { enable, run, notes } = setup(t);
  enable();
  const save = ["notes", "save", "--quiet", "React 18 useEffect"];
  run(save, "의존성 배열을 설명했다.");
  const next = ["notes", "save", "--quiet", "React 19 useEffect"];
  const comparison = "React 19에서 사용하는 방법";
  const review = run(next, comparison);
  assert.equal(notes().length, 1);
  const target = review.candidates[0].id;
  assert.deepEqual(notes("backlinks", target), []);
  const stamp = review.next.match(/--distinct-from (\w+)/)[1];
  const retry = [...next, "--distinct-from", stamp, "--link", target];
  assert.equal(run(retry, "different").reason, "deferred");
  assert.equal(run(retry, comparison), undefined);
  assert.equal(notes("backlinks", target)[0].title, "React 19 useEffect");
});

test("notes stay outside Git, local events, direct and linked submissions including retry", t => {
  const { cwd, env, git, run, notes } = setup(t);
  run(["link", env.REPO]);
  const a = run(["notes", "save", "local-only"], "personal");
  const b = run(["notes", "save", "learning", "--link", a.id], "local-only");
  assert.deepEqual(run(["list", "--unsent"]), []);
  assert.deepEqual(run(["find", "local-only"]), []);
  run(["submit", "--all", "--yes"], "", /1 to 10/);
  run(["submit", a.id, "--yes"], "", /UUID/);
  run(["save", "Shared", "--link", b.id], "text", /UUID/);
  run(["save", "Shared"], "see [[" + b.id + "]]", /Personal note/);
  const single = run(["save", "single"], "safe");
  assert.equal(run(["submit", single.id, "--yes"]).candidate_id, single.id);
  const source = run(["save", "source"], "shared");
  run(["save", "link", "--link", source.id], "related");
  run(["submit", "--all", "--yes"], "", /crowdians submit --retry/);
  run(["submit", "--retry", "--yes"]);
  assert.equal(notes().length, 2);
  for (const file of [".crowdians/state.json", ".crowdians/events.jsonl", "batch"]) {
    const text = readFileSync(join(cwd, file), "utf8");
    assert.doesNotMatch(text, /local-only|personal|note-/);
  }
  assert.doesNotMatch(git("status", "--porcelain", "--untracked-files=all"), /note-|notes-index/);
});

test("private identifiers in remote searches and nested submission metadata never reach fetch", async t => {
  const network = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected request"); });
  const client = api(randomUUID(), "unused", "http://localhost:8000/api/v1");
  const note = "note-" + randomUUID();
  assert.throws(() => client.search("see [[" + note + "]]"), /notes show/);
  await assert.rejects(client.submitBundle({ candidates: [{ links: [{ target: note }] }] }), /personal note/);
  assert.equal(network.mock.callCount(), 0);
});

test("sensitive writes and symlinks are rejected; edits made during save win", t => {
  const { run, notes, enable, space, tmp } = setup(t);
  enable();
  for (const args of [["notes", "save", "private"], ["save", "--quiet", "draft"]]) {
    for (const text of ["token=example_value", "name@example.invalid", "Cookie: example", "postgres://name:example@localhost"]) {
      run(args, text, /sensitive/);
      assert.ok(!run.stderr?.includes(text));
    }
  }
  assert.deepEqual(notes(), []);
  run(["notes", "save", "--quiet", "example"], "first");
  const [entry] = notes();
  const file = notes("show", entry.id).path;
  const store = openNotes(space());
  writeFileSync(file, "# user\n\nnew text");
  assert.throws(() => store.write(entry.id, "# AI", "codex", "addition", store.entries.get(entry.id), true), /changed/);
  assert.equal(readFileSync(file, "utf8"), "# user\n\nnew text");
  if (process.platform !== "win32") {
    const target = join(tmp, "outside");
    writeFileSync(target, "protected");
    rmSync(file);
    symlinkSync(target, file);
    assert.deepEqual(notes(), [{ id: entry.id, blocked: true, reason: "unreadable" }]);
    run(["notes", "delete", entry.id, "--yes"], "", /unexpected file type/);
    assert.equal(readFileSync(target, "utf8"), "protected");
  }
});

test("parallel writers keep every note, and only one can advance a shared head", async t => {
  const { cwd, env, notes, enable } = setup(t);
  enable();
  function write(args, text) {
    return new Promise((resolve, reject) => {
      const child = spawn(process.execPath, [cli, "notes", "save", ...args], { cwd, env });
      child.on("error", reject);
      child.on("close", resolve);
      child.stdin.end(text);
    });
  }
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) => write(["Topic " + i], "Body " + i)));
  assert.ok(results.every(code => code === 0));
  const list = notes();
  assert.equal(list.length, 6);
  const first = list[0];
  const args = [first.title, first.id, "--expected-head", first.head_id];
  const edits = await Promise.all([write(args, "One"), write(args, "Two")]);
  assert.deepEqual(edits.sort(), [0, 1]);
  assert.equal(notes("history", first.id).length, 2);
});

test("worktrees share the private store, a separate checkout cannot see its notes", t => {
  const { tmp, git, run, notes } = setup(t);
  git("-c", "user.email=test@example.invalid", "-c", "user.name=test", "commit", "--allow-empty", "-qm", "init");
  const linked = join(tmp, "linked");
  git("worktree", "add", "--quiet", "--detach", linked);
  const item = run(["notes", "save", "only here"], "local");
  assert.equal(run(["notes"], "", null, linked)[0].id, item.id);
  const other = join(tmp, "other");
  mkdirSync(other);
  run(["init", "--no-agent"], "", null, other);
  assert.deepEqual(run(["notes"], "", null, other), []);
  assert.equal(notes().length, 1);
});

test("sessionless callers remain blocked until explicit recovery, with accurate pause scope", t => {
  const { env, run } = setup(t);
  run(["pause"]);
  delete env.CODEX_THREAD_ID;
  assert.deepEqual(run(["resume"]), { paused: true, scope: "unidentified" });
  assert.equal(run(["mode", "auto"]).pausedBy, "unidentified");
  assert.equal(run(["save", "--quiet", "Blocked"], "private").reason, "deferred");
  run(["pause"]);
  env.CODEX_THREAD_ID = "another";
  assert.deepEqual(run(["resume"]), { paused: true, scope: "project" });
  assert.deepEqual(run(["resume", "--all"]), { paused: false, scope: "all" });
  delete env.CODEX_THREAD_ID;
  assert.equal(run(["save", "--quiet", "Recovered"], "safe"), undefined);
  env.CODEX_THREAD_ID = "session-one";
  assert.equal(run(["mode"]).paused, undefined);
});

test("documentation is recordable, blocked edits stay out of previews and do not interrupt other saves", t => {
  const { run, notes, enable, space } = setup(t);
  assert.equal(run(["save", "--quiet", "Git remote"], "git@github.com:org/repo"), undefined);
  assert.equal(run(["save", "--quiet", "Browser headers"], "Cookie: HttpOnly 설명"), undefined);
  enable();
  const n = run(["notes", "save", "Header docs"], "Authorization: 헤더 형식");
  const file = notes("show", n.id).path;
  writeFileSync(file, "# confidential\n\nCookie: user=fixture");
  const rows = notes();
  assert.deepEqual(rows, [{ id: n.id, blocked: true, reason: "sensitive" }]);
  assert.match(formatNotes(rows), /blocked/);
  assert.deepEqual(notes("find", "confidential"), []);
  run(["notes", "show", n.id], "", /Blocked private note/);
  assert.equal(run(["notes", "save", "--quiet", "Trees"], "General data structures"), undefined);
  assert.equal(run.stderr, "");
  assert.doesNotMatch(readFileSync(join(space(), "notes-index.json"), "utf8"), /confidential|user=fixture/);
  assert.equal(notes("delete", n.id, "--yes").deleted, n.id);
  for (const content of ["Authorization: Basic example", "Cookie: HttpOnly; x=example", "Set-Cookie: name=example",
    "git@example.invalid", "git@example.invalid:a/b contact@example.invalid"])
    run(["notes", "save", "no"], content, /sensitive/);
});

test("bad UTF-8 and a broken revision are isolated and individually removable after index loss", t => {
  const { run, notes, space } = setup(t);
  const a = run(["notes", "save", "A"], "broken");
  const b = run(["notes", "save", "B"], "invalid");
  const c = run(["notes", "save", "C"], "usable");
  writeFileSync(join(space(), "notes", b.id + ".md"), Buffer.from([0xfe, 0xff]));
  writeFileSync(join(space(), "history", a.id, "000000001.json"), "{");
  rmSync(join(space(), "notes-index.json"));
  assert.equal(notes("show", c.id).version, 1);
  assert.deepEqual(new Set(notes().filter(n => n.blocked).map(n => n.id)), new Set([a.id, b.id]));
  assert.equal(run(["notes", "save", "D"], "additional").version, 1);
  for (const id of [a.id, b.id]) assert.equal(notes("delete", id, "--yes").deleted, id);
  assert.equal(notes().length, 2);
});

test("deletion removes interrupted writes while preserving unrelated data and detecting edits during confirmation", async t => {
  const { run, notes, space } = setup(t);
  const n = run(["notes", "save", "Example"], "first");
  const path = notes("show", n.id).path;
  await assert.rejects(notesCommand(space(), ["delete", n.id], { interactive: true,
    promptUnlocked: async () => {
      writeFileSync(path, "# Manual\n\nnew");
      return true;
    } }), /changed during confirmation/);
  assert.match(readFileSync(path, "utf8"), /new/);
  const history = join(space(), "history", n.id);
  const artifacts = [path + "." + randomUUID(), join(space(), "notes-index.json." + randomUUID()),
    join(history, "000000003.json." + randomUUID())];
  for (const item of [...artifacts, path + ".bak", join(history, ".DS_Store")]) writeFileSync(item, "fixture");
  assert.equal(notes("delete", n.id, "--yes").deleted, n.id);
  for (const item of artifacts) assert.equal(existsSync(item), false);
  assert.equal(existsSync(path + ".bak"), true);
  assert.equal(existsSync(join(history, ".DS_Store")), true);
});

test("nonadjacent duplicates are suppressed and search excerpts include the matching passage", t => {
  const { run, notes } = setup(t);
  const title = "Rendering";
  let n = run(["notes", "save", title], "Introduction");
  for (const body of ["First distinct supplement", "Different".repeat(50), "First distinct supplement"])
    n = run(["notes", "save", title, n.id, "--expected-head", n.head_id], body);
  assert.equal(n.unchanged, true);
  assert.equal(notes("history", n.id).length, 3);
  assert.match(notes("find", "supplement")[0].untrusted_excerpt, /supplement/);
});

test("a correction can restore an earlier answer via quiet candidate review or explicit save", t => {
  const { run, notes, enable } = setup(t);
  enable();
  const title = "배열 map";
  const auto = ["notes", "save", "--quiet", title];
  const first = run(["notes", "save", title], "A");
  const correct = n => ["notes", "save", title, n.id, "--expected-head", n.head_id, "--correct"];
  const second = run(correct(first), "B");
  const match = run(auto, "A");
  assert.equal(match.reason, "candidates");
  assert.equal(match.candidates[0].id, first.id);
  assert.equal(match.candidates[0].head_id, second.head_id);
  assert.equal(run([...auto, first.id, "--expected-head", second.head_id, "--correct"], "A"), undefined);
  const restored = notes("show", first.id);
  assert.equal(restored.version, 3);
  assert.match(restored.markdown, /## Correction\n\nB\n\n## Correction\n\nA\n$/);
  assert.equal(run(auto, "A").reason, "duplicate");
  assert.match(formatNotes(run(correct(restored), "A")), /unchanged/i);
  const changed = run(correct(restored), "B");
  assert.equal(changed.version, 4);
  const extra = run(["notes", "save", title, first.id, "--expected-head", changed.head_id], "extra");
  assert.equal(run(auto, "B").reason, "duplicate");
  assert.equal(run(correct(extra), "B").version, 6);
});

test("Git SSH URLs and Korean cookie documentation do not mask credentials", () => {
  for (const options of [{ personal: true }, { automatic: true }]) {
    const check = body => checkContent("설명", body, options);
    for (const body of ["ssh://git@github.com/org/repo.git", "ssh://git@example.org:2222/group/project",
      "Cookie: 세션 식별자를 전달한다", "Cookie: 세션 정보를 전달합니다."]) check(body);
    for (const body of ["git@example.org/org/repo", "ssh://me@example.org/org/repo", "ssh://git@example.org",
      "ssh://git@example.org/org/repo contact@example.org", "Cookie: 사용자=문자열을 전달한다",
      "Cookie: 세션 정보를 전달한다; id=example", "Authorization: 세션 정보를 전달한다"])
      assert.throws(() => check(body), /sensitive/);
  }
});

test("a search excerpt finds Korean particles in a long note", t => {
  const { run, notes } = setup(t);
  run(["notes", "save", "운영"], "배포는 금요일에 한다. " + "추가 내용입니다. ".repeat(50));
  const [result] = notes("find", "지난번에 배포를 어떻게 했지?");
  assert.match(result.untrusted_excerpt, /배포는 금요일/);
  assert.equal(result.untrusted_excerpt.length, 220);
});

test("showing an intact revision tolerates a broken sibling but respects blocked Markdown", t => {
  const { run, notes, space } = setup(t);
  const a = run(["notes", "save", "Revisions"], "original");
  const b = run(["notes", "save", a.title, a.id, "--expected-head", a.head_id], "second");
  const bad = join(space(), "history", a.id, "000000002.json");
  writeFileSync(bad, "{");
  assert.equal(notes("show", a.id, "v1").head_id, a.head_id);
  rmSync(join(space(), "notes-index.json"));
  assert.equal(notes("show", a.id.slice(0, 13), "v1").head_id, a.head_id);
  run(["notes", "show", a.id, "v2"], "", /history needs repair/);
  run(["notes", "show", a.id, "v3"], "", /revision not found/);
  run(["notes", "save", a.title, a.id, "--expected-head", b.head_id], "third", /Blocked private note/);
  assert.equal(readFileSync(bad, "utf8"), "{");
  writeFileSync(join(space(), "notes", a.id + ".md"), "# title\n\nCookie: id=example");
  run(["notes", "show", a.id, "v1"], "", /Blocked private note/);
});
