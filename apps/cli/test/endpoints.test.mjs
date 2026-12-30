import assert from "node:assert/strict";
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { randomUUID } from "node:crypto";
import {
  chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync,
  statSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { hash } from "../project.mjs";

const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
const mock = fileURLToPath(new URL("./mock-endpoints.mjs", import.meta.url));
const api = "https://api.example.test/api/v1";
const secondApi = "https://second.example.test/api/v1";
const web = "https://web.example.test";

function workspace(t) {
  const home = mkdtempSync(join(tmpdir(), "crowdians-endpoints-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, "project");
  mkdirSync(root);
  const env = {
    HOME: home, PATH: process.env.PATH, NO_COLOR: "1", CROWDIANS_HOME: join(home, "account"),
    CROWDIANS_CREDENTIAL_STORE: "file", CROWDIANS_API_URL: api + "/", CROWDIANS_WEB_URL: web + "/",
    EXPECTED_API: api, REPO: randomUUID(), OWNER: randomUUID(), GRANT: randomUUID(), SUBMISSION: randomUUID(),
  };
  const dir = join(env.CROWDIANS_HOME, "endpoints");
  const file = join(dir, hash(realpathSync(root)) + ".json");
  const local = join(root, ".crowdians", "state.json");
  const state = () => JSON.parse(readFileSync(local, "utf8"));
  const saved = () => JSON.parse(readFileSync(file, "utf8"));
  function run(args, { cwd = root, error, answer } = {}) {
    const result = spawnSync(process.execPath, ["--import", mock, cli, ...args],
      { cwd, env: answer ? { ...env, INTERACTIVE: "1" } : env,
        input: answer ? answer + "\n" : "Draft text", encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, error ? 1 : 0, result.stderr);
    if (error) assert.match(result.stderr, error);
    if (error || answer) return result.stderr;
    return args[0] === "submit" ? result.stdout : JSON.parse(result.stdout);
  }
  const login = options => run(["login", "--code=" + randomUUID().replaceAll("-", "")], options);
  return { root, env, dir, file, local, state, saved, run, login };
}

test("a verified link restores both URLs in new processes and ignores project-local URLs", t => {
  const { root, env, file, local, state, saved, run, login } = workspace(t);
  login();
  run(["init", "--no-agent"]);
  assert.ok(!existsSync(file));
  run(["link", env.REPO]);
  assert.deepEqual(saved(), { apiUrl: api, webUrl: web, repository: env.REPO });
  env.CROWDIANS_WEB_URL = "http://untrusted.invalid";
  run(["link", env.REPO]);
  assert.equal(saved().webUrl, web);

  writeFileSync(local, JSON.stringify({
    ...state(), apiUrl: "https://untrusted.invalid", webUrl: "https://untrusted.invalid",
  }));
  delete env.CROWDIANS_API_URL;
  delete env.CROWDIANS_WEB_URL;
  const child = join(root, "child");
  mkdirSync(child);
  env.REFRESH = "1";
  assert.equal(run(["whoami"], { cwd: child }).user_id, env.OWNER);
  delete env.REFRESH;
  assert.equal(run(["search", "term"], { cwd: child }).items[0].title, "Document");
  assert.equal(run(["read", randomUUID()]).title, "Document");
  const { id, head_id } = run(["save", "Draft"]);
  env.HEAD = head_id;
  assert.equal(run(["show", id]).head_id, head_id);
  assert.ok(run(["submit", id, "--yes"]).includes(web + "/review?submission_id=" + env.SUBMISSION));
  assert.equal(run(["sync"])[id], "pending");
  assert.equal(run(["list", "--sync"])[0].state, "pending");
  env.CROWDIANS_WEB_URL = "https://other.example.test";
  assert.ok(run(["submit", id, "--yes"]).includes(env.CROWDIANS_WEB_URL + "/review"));
  assert.equal(saved().webUrl, web);
  const result = run(["logout"]);
  assert.equal(result.revoked, true);
  assert.equal(result.api_url, api);
  assert.equal(result.connection, env.GRANT.slice(0, 8));
  run(["logout"], { error: /Not signed in to https:\/\/api.example.test/ });
  login();
  assert.equal(run(["whoami"]).user_id, env.OWNER);
});

test("changing servers requires a verified, confirmed link and accepts the new server's owner", t => {
  const { env, state, saved, run, login } = workspace(t);
  login();
  run(["init", "--repo", env.REPO]);
  const id = run(["save", "Draft"]).id;
  const oldOwner = env.OWNER;
  env.OWNER = randomUUID();
  run(["link", env.REPO], { error: /account that linked this project/ });
  env.CROWDIANS_API_URL = env.EXPECTED_API = secondApi;
  delete env.CROWDIANS_WEB_URL;
  for (const args of [["submit", id, "--yes"], ["sync"], ["list", "--sync"], ["search", "x"], ["read", id]]) {
    run(args, { error: /CROWDIANS_API_URL does not match.*crowdians link/ });
  }
  assert.equal(run(["show", id]).document_id, id);
  login();
  const repo = env.REPO;
  env.REPO = randomUUID();
  run(["link", repo], { answer: "y", error: /do not have access/ });
  run(["init", "--no-agent"]);
  run(["link", env.REPO], { answer: "n", error: /switch canceled/ });
  assert.equal(state().user_id, oldOwner);
  assert.equal(saved().apiUrl, api);
  const prompt = run(["link", env.REPO], { answer: "y" });
  assert.ok(prompt.includes(api + " → " + secondApi));
  assert.equal(state().user_id, env.OWNER);
  assert.deepEqual(saved(), { apiUrl: secondApi, repository: env.REPO });
  delete env.CROWDIANS_API_URL;
  assert.equal(run(["whoami"]).user_id, env.OWNER);
  assert.equal(run(["search", "term"]).items.length, 1);
});

test("identical repository UUIDs on different servers never share pending batches or receipts", t => {
  const { env, local, state, saved, run, login } = workspace(t);
  login();
  run(["link", env.REPO]);
  const first = run(["save", "First server"]);
  run(["submit", first.id, "--yes"]);
  const original = state();
  env.CROWDIANS_API_URL = env.EXPECTED_API = secondApi;
  login();
  run(["init", "--repo", env.REPO], { error: /crowdians link in an interactive terminal/ });
  run(["link", "--repo", env.REPO], { error: /cannot switch repositories with --repo/ });
  run(["link", env.REPO], { error: /interactive terminal/ });
  writeFileSync(local, JSON.stringify({ ...original, bundle: { candidates: [] } }));
  run(["link", env.REPO], { answer: "y", error: /unconfirmed submissions/ });
  assert.equal(saved().apiUrl, api);
  assert.ok(state().bundle);
  writeFileSync(local, JSON.stringify(original));
  run(["link", env.REPO], { answer: "n", error: /switch canceled/ });
  assert.deepEqual(state(), original);
  run(["link", env.REPO], { answer: "y" });
  assert.deepEqual(state().receipts, {});
  assert.deepEqual(run(["list"]), []);
  const second = run(["save", "Second server"]);
  run(["submit", second.id, "--yes"]);
  for (const [url, draft] of [[api, first], [secondApi, second]]) {
    env.CROWDIANS_API_URL = env.EXPECTED_API = url;
    run(["link", env.REPO], { answer: "y" });
    assert.deepEqual(Object.keys(state().receipts), [draft.id]);
    assert.deepEqual(run(["list"]).map(row => row.id), [draft.id]);
  }
});

test("a corrupt endpoint reports its path and can be recovered after revoking access", t => {
  const { env, file, saved, run, login } = workspace(t);
  login();
  run(["link", env.REPO]);
  const verified = saved();
  writeFileSync(file, "{");
  const message = run(["whoami"], { error: /Invalid JSON.*CROWDIANS_API_URL.*crowdians link/ });
  assert.ok(message.includes(file));
  assert.equal(run(["logout"]).revoked, true);
  run(["link", env.REPO], { error: /crowdians login/ });
  assert.equal(readFileSync(file, "utf8"), "{");
  login();
  run(["link", env.REPO]);
  assert.deepEqual(saved(), verified);

  writeFileSync(file, JSON.stringify({ ...verified, apiUrl: "http://untrusted.invalid" }));
  assert.ok(run(["sync"], { error: /HTTPS.*crowdians link/ }).includes(file));
  run(["init", "--repo", env.REPO]);
  assert.deepEqual(saved(), verified);
});

test("interrupted login leaves no partial session and a new code can be retried", t => {
  const { env, run, login } = workspace(t);
  env.INTERRUPT_LOGIN = "1";
  login({ error: /API connection/ });
  run(["whoami"], { error: /Not signed in/ });

  delete env.INTERRUPT_LOGIN;
  login();
  assert.equal(run(["whoami"]).user_id, env.OWNER);
});

test("interrupted re-login preserves the current account and its renewable session", t => {
  const { env, run, login } = workspace(t);
  login();
  const credentials = join(env.CROWDIANS_HOME, "credentials");
  const before = readFileSync(credentials);

  env.INTERRUPT_LOGIN = "1";
  login({ error: /API connection/ });
  assert.ok(before.equals(readFileSync(credentials)));

  delete env.INTERRUPT_LOGIN;
  assert.equal(run(["whoami"]).user_id, env.OWNER);
  env.REFRESH = "1";
  assert.equal(run(["whoami"]).user_id, env.OWNER);
});

test("failed credential write after re-login revokes only the new session and keeps the old one usable", t => {
  const { env, run, login } = workspace(t);
  login();
  const credentials = join(env.CROWDIANS_HOME, "credentials");
  const before = readFileSync(credentials);
  const originalGrant = env.GRANT;

  env.GRANT = randomUUID();
  env.FAIL_LOGIN_WRITE = join(env.HOME, "revocations");
  login({ error: /ENOSPC.*credentials/ });
  assert.equal(readFileSync(env.FAIL_LOGIN_WRITE, "utf8"), "new\n");
  assert.ok(before.equals(readFileSync(credentials)));

  delete env.FAIL_LOGIN_WRITE;
  env.GRANT = originalGrant;
  assert.equal(run(["whoami"]).user_id, env.OWNER);
  env.REFRESH = "1";
  assert.equal(run(["whoami"]).user_id, env.OWNER);
});

test("logout falls back to the default API when a saved URL is invalid", t => {
  const { env, file, saved, run, login } = workspace(t);
  delete env.CROWDIANS_API_URL;
  env.EXPECTED_API = "https://api.crowdians.com/api/v1";
  login();
  run(["link", env.REPO]);
  writeFileSync(file, JSON.stringify({ ...saved(), webUrl: "http://untrusted.invalid" }));
  run(["whoami"], { error: /Invalid web URL.*crowdians link/ });
  assert.equal(run(["logout"]).revoked, true);
});

test("a verified submission upgrades a legacy project and mismatched repository bindings stop remote commands", t => {
  const { env, file, saved, run, login } = workspace(t);
  login();
  run(["link", env.REPO]);
  const verified = saved();
  rmSync(file);
  const draft = run(["save", "Legacy"]);
  env.REPO = randomUUID();
  run(["submit", draft.id, "--yes"], { error: /do not have access/ });
  assert.ok(!existsSync(file));
  env.REPO = verified.repository;
  run(["submit", draft.id, "--yes"]);
  assert.deepEqual(saved(), verified);
  delete env.CROWDIANS_API_URL;
  assert.equal(run(["search", "term"]).items.length, 1);

  writeFileSync(file, JSON.stringify({ ...verified, repository: randomUUID() }));
  for (const args of [["whoami"], ["search", "term"], ["sync"]])
    run(args, { error: /saved repository does not match.*crowdians link/ });
  env.CROWDIANS_API_URL = api;
  run(["link", env.REPO]);
  assert.deepEqual(saved(), verified);
});

test("local drafts ignore manual token guards, remote commands still require an explicit API", t => {
  const { env, file, run } = workspace(t);
  env.CROWDIANS_CLI_TOKEN = randomUUID();
  delete env.CROWDIANS_API_URL;
  const error = /CROWDIANS_API_URL.*CROWDIANS_CLI_TOKEN/;
  run(["whoami"], { error });
  run(["link", env.REPO], { error });
  assert.ok(!existsSync(file));
  env.CROWDIANS_API_URL = api;
  run(["link", env.REPO]);
  delete env.CROWDIANS_API_URL;
  const draft = run(["save", "Offline"]);
  assert.equal(run(["show", draft.id]).head_id, draft.head_id);
  for (const args of [["search", "x"], ["whoami"], ["logout"], ["sync"]]) run(args, { error });
});

test("localhost credentials and endpoints are separate from 127.0.0.1 and other projects", t => {
  const { env, run, login } = workspace(t);
  const first = "http://localhost:8000/api/v1";
  const second = "http://127.0.0.1:8000/api/v1";
  env.CROWDIANS_API_URL = env.EXPECTED_API = first;
  login();
  run(["link", env.REPO]);
  env.CROWDIANS_API_URL = env.EXPECTED_API = second;
  run(["whoami"], { error: /crowdians login/ });
  login();
  const cwd = join(env.HOME, "second");
  mkdirSync(cwd);
  run(["link", env.REPO], { cwd });
  delete env.CROWDIANS_API_URL;
  assert.equal(run(["whoami"], { cwd }).user_id, env.OWNER);
  env.EXPECTED_API = first;
  assert.equal(run(["whoami"]).user_id, env.OWNER);
  env.CROWDIANS_API_URL = env.EXPECTED_API = second;
  run(["logout"]);
  delete env.CROWDIANS_API_URL;
  env.EXPECTED_API = first;
  assert.equal(run(["whoami"]).user_id, env.OWNER);
});

test("legacy credential reads accept owner-only files without a private endpoint directory", { skip: !process.getuid }, t => {
  const { env, dir, run, login } = workspace(t);
  login();
  run(["init", "--no-agent"]);
  const credentials = join(env.CROWDIANS_HOME, "credentials");
  chmodSync(credentials, 0o400);
  for (const mode of [0o755, 0o750]) {
    chmodSync(env.CROWDIANS_HOME, mode);
    assert.equal(run(["whoami"]).user_id, env.OWNER);
    assert.ok(!existsSync(dir));
  }
  chmodSync(credentials, 0o640);
  run(["whoami"], { error: /0600/ });
});

test("endpoint storage rejects unsafe permissions, links and unsafe saved URLs", { skip: !process.getuid }, t => {
  const { env, file, dir, run, login } = workspace(t);
  login();
  run(["init", "--no-agent"]);
  env.CHANGE_PERMISSIONS = "1";
  run(["link", env.REPO], { error: /0700/ });
  assert.equal(run(["link", "--show"]).repository, null);
  assert.ok(!existsSync(file));
  delete env.CHANGE_PERMISSIONS;
  chmodSync(env.CROWDIANS_HOME, 0o700);
  run(["link", env.REPO]);
  delete env.CROWDIANS_API_URL;
  for (const path of [env.CROWDIANS_HOME, dir]) {
    assert.equal(statSync(path).mode & 0o777, 0o700);
    chmodSync(path, 0o755);
    run(["whoami"], { error: /0700/ });
    chmodSync(path, 0o700);
  }
  assert.equal(statSync(file).mode & 0o777, 0o600);
  chmodSync(file, 0o644);
  run(["whoami"], { error: /0600/ });
  chmodSync(file, 0o600);
  writeFileSync(file, JSON.stringify({ apiUrl: "http://untrusted.invalid" }));
  run(["whoami"], { error: /HTTPS/ });
  rmSync(file);
  symlinkSync(join(env.CROWDIANS_HOME, "credentials"), file);
  run(["link", env.REPO], { error: /0600/ });
});

test("legacy submit warns instead of failing when CROWDIANS_HOME is 0750", { skip: !process.getuid }, t => {
  const { root, env, file, dir, run, login } = workspace(t);
  login();
  run(["init", "--no-agent"]);
  run(["link", env.REPO]);
  rmSync(dir, { recursive: true, force: true });
  chmodSync(env.CROWDIANS_HOME, 0o750);
  const { id, head_id } = run(["save", "Legacy draft"]);
  env.HEAD = head_id;
  const result = spawnSync(process.execPath, ["--import", mock, cli, "submit", id, "--yes"],
    { cwd: root, env, encoding: "utf8", timeout: 10000 });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /Warning: could not save project API URL: CROWDIANS_HOME must have permissions set to 0700/);
  assert.ok(!existsSync(file));
});

test("doctor diagnoses wrong API and isolated home without modifying the link or drafts", t => {
  const { env, login, run, state, saved } = workspace(t);
  login();
  run(["init", "--no-agent"]);
  run(["link", env.REPO]);
  const { id, head_id } = run(["save", "Private draft"]);
  const before = state();
  const inspect = () => run(["doctor", "--json"]);
  assert.equal(inspect().authentication, "available");
  env.CROWDIANS_API_URL = new URL(api).origin;
  const report = inspect();
  assert.equal(report.unsent, 1);
  assert.equal(report.issues[0].code, "API_URL_MISMATCH");
  assert.doesNotMatch(JSON.stringify(report), /Private draft|Draft text|credentials/);
  delete env.CROWDIANS_API_URL;
  const home = env.CROWDIANS_HOME;
  env.CROWDIANS_HOME = join(home, "other");
  assert.equal(inspect().authentication, "missing");
  assert.equal(existsSync(env.CROWDIANS_HOME), false);
  env.CROWDIANS_HOME = home;
  assert.deepEqual(state(), before);
  assert.equal(saved().apiUrl, api);
  env.HEAD = head_id;
  assert.ok(run(["submit", id, "--yes"]).includes(env.SUBMISSION));
});

test("doctor separates missing explicit API from damaged state and never echoes input", t => {
  const { env, run, local } = workspace(t);
  run(["init", "--no-agent"]);
  delete env.CROWDIANS_API_URL;
  env.CROWDIANS_CLI_TOKEN = randomUUID();
  const report = run(["doctor", "--json"]);
  assert.equal(report.issues[0].code, "API_URL_REQUIRED");
  assert.ok(report.issues[0].action.includes("CROWDIANS_API_URL"));
  assert.ok(!JSON.stringify(report).includes(env.CROWDIANS_CLI_TOKEN));
  writeFileSync(local, "{private-draft");
  const damaged = run(["doctor", "--json"]);
  assert.equal(damaged.issues[0].code, "PROJECT_STATE_UNREADABLE");
  assert.equal(damaged.unsent, null);
  assert.doesNotMatch(JSON.stringify(damaged), /private-draft/);
  assert.equal(readFileSync(local, "utf8"), "{private-draft");
});

test("commit prompt releases the lock and detects concurrent saves", { timeout: 15000 }, async t => {
  const { root, env, run, login, state } = workspace(t);
  login();
  run(["init", "--no-agent"]);
  run(["link", env.REPO]);
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
  git("init", "-q");
  const { id } = run(["save", "Original"]);
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "First");
  const hash = git("rev-parse", "HEAD").trim();
  const child = spawn(process.execPath, ["--import", mock, cli, "submit", id], {
    cwd: root, env: { ...env, INTERACTIVE: "1" },
  });
  t.after(() => child.kill());
  const closed = once(child, "close");
  let output = "";
  for await (const chunk of child.stderr) {
    output += chunk;
    if (!child.stdin.writableEnded && output.includes("[y/N]")) {
      assert.match(output, /Include commit/);
      const other = run(["save", "--commit=" + hash, "Concurrent"]);
      assert.equal(state().drafts[other.id].commit.commit_id, hash);
      child.stdin.end("y\n");
    }
  }
  assert.equal((await closed)[0], 1);
  assert.match(output, /Local data changed/);
  assert.equal(Object.keys(state().drafts).length, 2);
  assert.equal(state().drafts[id].commit, undefined);
});

test("failed logout identifies the local connection", t => {
  const { env, login, run } = workspace(t);
  login();
  env.FAIL_REVOKE = "1";
  const error = run(["logout"], { error: /Signed out locally/ });
  assert.ok(error.includes(api) && error.includes(env.GRANT.slice(0, 8)));
});

test("legacy inferred commits are removed and frozen retries require matching hashes", t => {
  const { root, env, run, login, state, local } = workspace(t);
  login();
  run(["init", "--no-agent"]);
  run(["link", env.REPO]);
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" });
  git("init", "-q");
  function commit(title) {
    git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", title);
    return git("rev-parse", "HEAD").trim();
  }
  const first = commit("first");
  const second = commit("second");
  const { id } = run(["save", "Legacy"]);
  const data = state();
  const draft = data.drafts[id];
  draft.commit = { commit_id: first };
  draft.revisions[0].commits = [draft.commit];
  writeFileSync(local, JSON.stringify(data));
  const legacy = run(["show", id]);
  assert.equal(legacy.suggestedCommit.commit_id, first);
  assert.deepEqual(legacy.revisions[0].commits, []);
  draft.batchSize = 1;
  writeFileSync(local, JSON.stringify(data));
  env.HEAD = randomUUID();
  run(["submit", id, "--yes", "--commit", second], { error: /Retry without --commit/ });
  run(["submit", id, "--yes", "--commit", first]);
  assert.equal(state().history[id][0].commits[0].commit_id, first);
});

for (const saved of [undefined, 12])
  test("large revisions are split below the proxy limit" + (saved ? " after a saved batch is rejected" : ""), t => {
    const { env, run, login, state, local } = workspace(t);
    login();
    run(["init", "--no-agent"]);
    run(["link", env.REPO]);
    const { id } = run(["save", "Large"]);
    const data = state();
    const draft = data.drafts[id];
    const [first] = draft.revisions;
    for (let i = 0; i < 12; i++)
      draft.revisions[i] = { ...first, id: randomUUID(), parent_id: draft.revisions[i - 1]?.id ?? null, markdown: "가".repeat(500000) };
    if (saved) draft.batchSize = saved;
    writeFileSync(local, JSON.stringify(data));
    env.HEAD = "missing";
    run(["submit", id, "--yes"]);
    assert.equal(state().drafts[id], undefined);
    assert.deepEqual(state().history[id].map(item => item.id), draft.revisions.map(item => item.id));
    assert.equal(state().receipts[id].head_id, draft.revisions.at(-1).id);
  });

for (const discarded of [false, true])
  test("a saved batch that may be stored is not split after " + (discarded ? "a web discard" : "a web edit"), t => {
    const { env, run, login, state, local } = workspace(t);
    login();
    run(["init", "--no-agent"]);
    run(["link", env.REPO]);
    const { id } = run(["save", "Large"]);
    const data = state();
    const draft = data.drafts[id];
    const [first] = draft.revisions;
    const base = discarded ? randomUUID() : null;
    for (let i = 0; i < 12; i++)
      draft.revisions[i] = { ...first, id: randomUUID(), parent_id: draft.revisions[i - 1]?.id ?? base, markdown: "가".repeat(500000) };
    draft.batchSize = 12;
    if (discarded) {
      data.receipts[id] = { candidate_id: id, head_id: base, registered_head_id: base, state: "registered" };
      env.SYNC_STATE = "discarded";
    }
    writeFileSync(local, JSON.stringify(data));
    env.HEAD = base ?? randomUUID();
    run(["submit", id, "--yes"], { error: /may already have reached the server/ });
    assert.equal(state().drafts[id].batchSize, 12);
    assert.equal(state().drafts[id].revisions.length, 12);
    run(["discard", id]);
    assert.equal(state().drafts[id], undefined);
  });

test("interactive discard deletes only after an explicit yes", t => {
  const { run, state } = workspace(t);
  run(["init", "--no-agent"]);
  const { id } = run(["save", 'Shipping \u001b[31mcosts']);
  const canceled = run(["discard", id.slice(0, 8)], { answer: "n", error: /Discard canceled/ });
  assert.ok(canceled.includes(`Discard draft ${id.slice(0, 8)} "Shipping costs"? [y/N] `));
  assert.ok(state().drafts[id]);
  run(["discard", id], { answer: "\n", error: /Discard canceled/ });
  assert.ok(state().drafts[id]);
  run(["discard", id], { answer: "yes" });
  assert.equal(state().drafts[id], undefined);
  const other = run(["save", "Other"]);
  assert.doesNotMatch(run(["discard", other.id, "-y"], { answer: "n" }), /Discard draft/);
  assert.equal(state().drafts[other.id], undefined);
});

test("discard keeps drafts changed during confirmation", { timeout: 15000 }, async t => {
  const { root, env, run, state } = workspace(t);
  run(["init", "--no-agent"]);
  const { id, head_id } = run(["save", "Original"]);
  const child = spawn(process.execPath, ["--import", mock, cli, "discard", id], {
    cwd: root, env: { ...env, INTERACTIVE: "1" },
  });
  t.after(() => child.kill());
  const closed = once(child, "close");
  let output = "";
  for await (const chunk of child.stderr) {
    output += chunk;
    if (!child.stdin.writableEnded && output.includes("[y/N]")) {
      run(["save", "Updated", id, "--expected-head", head_id]);
      child.stdin.end("y\n");
    }
  }
  assert.equal((await closed)[0], 1);
  assert.match(output, /Local data changed during confirmation\. Review the draft again/);
  assert.equal(state().drafts[id].revisions.length, 2);
});

test("linked checkout restores the main endpoint, submits edits and shares the receipt", t => {
  const { root, env, run, login, state } = workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, env });
  git("init", "-q");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base");
  const cwd = join(root, "..", "linked");
  git("worktree", "add", "-q", "--detach", cwd);
  login();
  run(["init", "--repo", env.REPO]);
  delete env.CROWDIANS_API_URL;
  delete env.CROWDIANS_WEB_URL;
  assert.equal(run(["link", "--show"], { cwd }).repository, env.REPO);
  const draft = run(["save", "Shared"]);
  writeFileSync(draft.draft_path, "Reviewed locally");
  run(["submit", draft.id, "--yes"], { cwd });
  assert.equal(state().history[draft.id].at(-1).markdown, "Reviewed locally");
  assert.equal(run(["list"])[0].state, "pending");
  assert.ok(!existsSync(draft.draft_path));
});

test("recovery: single retry preserves saved and directly edited revisions", t => {
  const { run, login, state, env } = workspace(t);
  login();
  run(["init", "--repo", env.REPO]);
  const a = run(["save", "A"]);
  env.FAIL_SUBMIT = "503";
  run(["submit", a.id, "--yes"], { error: /503/ });
  assert.equal(state().drafts[a.id].batchSize, 1);
  writeFileSync(a.draft_path, "Second");
  const second = run(["show", a.id]).head_id;
  run(["save", "Third", a.id, "--expected-head", second]);
  assert.equal(readFileSync(a.draft_path, "utf8"), "Draft text");
  writeFileSync(a.draft_path, "Fourth");
  env.HEAD = a.head_id;
  delete env.FAIL_SUBMIT;
  run(["submit", a.id, "--yes"]);
  assert.deepEqual(state().history[a.id].map(r => r.markdown), ["Draft text", "Second", "Draft text", "Fourth"]);
  assert.equal(state().drafts[a.id], undefined);
});

test("recovery: batch retry archives only frozen revisions and persists rejection", t => {
  const { run, login, state, env } = workspace(t);
  login();
  run(["init", "--repo", env.REPO]);
  for (const reject of [true, false]) {
    const a = run(["save", "A"]);
    env.FAIL_SUBMIT = "503";
    run(["submit", "--all", "--yes"], { error: /--retry/ });
    writeFileSync(a.draft_path, "After timeout");
    if (reject) env.FAIL_SUBMIT = "409";
    else delete env.FAIL_SUBMIT;
    run(["submit", "--retry", "--yes"], reject ? { error: /409/ } : {});
    const data = state();
    assert.equal(data.bundle, undefined);
    assert.equal(data.drafts[a.id].revisions.at(-1).markdown, "After timeout");
    assert.equal(readFileSync(a.draft_path, "utf8"), "After timeout");
    if (reject) run(["discard", a.id, "--yes"]);
    else {
      assert.equal(data.receipts[a.id].head_id, a.head_id);
      assert.equal(data.history[a.id].length, 1);
      assert.equal(data.drafts[a.id].revisions[0].parent_id, a.head_id);
    }
  }
});

test("recovery: invalid and concurrently edited neighbors cannot block receipts", t => {
  const { run, login, state, env } = workspace(t);
  login();
  run(["init", "--repo", env.REPO]);
  const b = run(["save", "B"]);
  writeFileSync(b.draft_path, " ");
  const a = run(["save", "A"]);
  const c = run(["save", "C"]);
  assert.ok(run(["submit", "--all", "--yes"], { error: /Markdown body/ }).includes(b.draft_path));
  env.EDIT_FILE = c.draft_path;
  run(["submit", a.id, "--yes"]);
  assert.equal(state().receipts[a.id].head_id, a.head_id);
  assert.equal(run(["show", c.id]).revisions.at(-1).markdown, "Concurrent edit");
  run(["discard", b.id, "--yes"]);
  assert.ok(!existsSync(b.draft_path));
});

test("recovery: another worktree hook survives discard confirmation", { timeout: 15000 }, async t => {
  const { root, run, state, env } = workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, env });
  git("init", "-q");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base");
  const cwd = join(root, "..", "linked");
  git("worktree", "add", "-q", "--detach", cwd);
  run(["init", "--agent", "codex"], { cwd });
  run(["mode", "suggest"], { cwd });
  const { id } = run(["save", "A"]);
  const child = spawn(process.execPath, ["--import", mock, cli, "discard", id], {
    cwd: root, env: { ...env, INTERACTIVE: "1" },
  });
  t.after(() => child.kill());
  const closed = once(child, "close");
  let output = "";
  for await (const chunk of child.stderr) {
    output += chunk;
    if (!child.stdin.writableEnded && output.includes("[y/N]")) {
      const hook = spawnSync(process.execPath, [cli, "hook", "codex"], {
        cwd, env, input: JSON.stringify({ hook_event_name: "UserPromptSubmit" }),
      });
      assert.equal(hook.status, 0);
      child.stdin.end("y\n");
    }
  }
  assert.equal((await closed)[0], 0, output);
  assert.equal(state().drafts[id], undefined);
  assert.equal(Object.values(Object.values(state().worktrees)[0].turns)[0].count, 1);
});

test("bare recovery: save --commit after a lost request preserves the frozen prefix", t => {
  const { root, env, run, login, state } = workspace(t);
  const git = (...args) => execFileSync("git", args, { cwd: root, env, encoding: "utf8" }).trim();
  git("init", "-q");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base");
  const hash = git("rev-parse", "HEAD");
  login();
  run(["init", "--repo", env.REPO]);
  const { id, head_id } = run(["save", "First"]);
  env.FAIL_SUBMIT = "503";
  run(["submit", id, "--yes"], { error: /503/ });
  const frozen = state().drafts[id].revisions[0];
  run(["save", "--commit", hash, "Second", id, "--expected-head", head_id]);
  assert.deepEqual(state().drafts[id].revisions[0], frozen);
  delete env.FAIL_SUBMIT;
  env.HEAD = "missing";
  run(["submit", id, "--yes"]);
  const history = state().history[id];
  assert.deepEqual(history[0], frozen);
  assert.equal(history[1].commits[0].commit_id, hash);
});

test("account discovery: unavailable Git does not block account commands or cross checkout boundaries", t => {
  const { root, env, run } = workspace(t);
  run(["init", "--no-agent"]);
  const nested = join(root, "nested");
  mkdirSync(join(nested, ".git"), { recursive: true });
  env.PATH = nested;
  run(["login", "--code=" + randomUUID().replaceAll("-", "")], { cwd: nested });
  assert.equal(run(["whoami"], { cwd: nested }).user_id, env.OWNER);
  assert.equal(run(["doctor", "--json"], { cwd: nested }).issues[0].code, "GIT_UNAVAILABLE");
  run(["list"], { cwd: nested, error: /Cannot inspect this Git checkout/ });
  run(["logout"], { cwd: nested });
});

test("account discovery: non-Git interactive init ignores the parent API binding", t => {
  const { root, env, login, run } = workspace(t);
  login();
  run(["init", "--repo", env.REPO]);
  delete env.CROWDIANS_API_URL;
  const cwd = join(root, "child");
  mkdirSync(cwd);
  const output = run(["init"], { cwd, answer: "n" });
  assert.match(output, /Connect an AI agent now\? \[Y\/n\]/);
  assert.equal(existsSync(join(cwd, ".crowdians")), true);
  assert.equal(JSON.parse(readFileSync(join(cwd, ".crowdians", "state.json"), "utf8")).repository ?? null, null);
});
