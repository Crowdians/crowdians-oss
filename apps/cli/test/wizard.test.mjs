import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

function project(t) {
  const cwd = mkdtempSync(join(tmpdir(), "crowdians-wizard-"));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const repo = randomUUID();
  const env = {
    PATH: process.env.PATH, HOME: cwd, CI: "true", SSH_TTY: "/dev/pts/1", NO_COLOR: "1",
    CROWDIANS_HOME: join(cwd, "account"), CROWDIANS_CREDENTIAL_STORE: "file",
    CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
    REPO: repo, OWNER: randomUUID(),
  };
  const run = (args, keys = [], status = 0) => {
    const result = spawnSync(process.execPath, [
      "--import", fileURLToPath(new URL("./mock-wizard.mjs", import.meta.url)),
      fileURLToPath(new URL("../cli.mjs", import.meta.url)), ...args,
    ], { cwd, env: { ...env, KEYS: JSON.stringify(keys) }, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, status);
    return result;
  };
  return { cwd, run, repo, env };
}

test("help groups setup, local work and submissions", t => {
  const { run } = project(t);
  const { stdout } = run(["--help"]);
  assert.match(stdout, /Getting started\n[\s\S]*--no-browser[\s\S]*Local drafts\n[\s\S]*Submit & search\n[\s\S]*--json/);
  assert.match(stdout, /Removed it with 0\.1\.2\? Run crowdians quiet remove/);
});

for (const mode of ["ssh", "--device-code", "--no-browser"]) {
  test(`login via ${mode} separates the verification code from the approval URL`, t => {
    const { run, env } = project(t);
    if (mode !== "ssh") delete env.SSH_TTY;
    const { stdout, stderr } = run(mode === "ssh" ? ["login"] : ["login", mode]);
    assert.match(stderr, /Verification code\s+AAAA-BBBB/);
    assert.match(stderr, /Approval URL\s+https:\/\/example\.org\/approve#device\s/);
    assert.match(stderr, /Enter this code in your browser/);
    assert.doesNotMatch(stderr, /user_code=|Open on this computer/);
    assert.match(stdout, /Signed in/);
  });
}

test("login reuses verified access and only starts approval when it is needed or requested", t => {
  const { run, repo, env } = project(t);
  run(["login", "--repo", repo]);
  for (const args of [["login"], ["login", "--repo", repo]]) {
    const result = run([...args, "--json"]);
    const account = JSON.parse(result.stdout);
    assert.equal(account.user_id, env.OWNER);
    assert.equal(account.reused, true);
    assert.doesNotMatch(result.stderr, /Verification code|Approval URL|Open on this computer/);
  }
  env.REPOSITORIES_UNAVAILABLE = "1";
  const unavailable = run(["login", "--repo", repo], [], 1);
  assert.match(unavailable.stderr, /HTTP 503/);
  assert.doesNotMatch(unavailable.stderr, /Verification code|Approval URL/);
  delete env.REPOSITORIES_UNAVAILABLE;
  assert.match(run(["login", "--repo", repo]).stdout, /Already signed in/);
  assert.match(run(["login", "--repo", randomUUID()]).stderr, /Verification code/);
  assert.match(run(["login", "--reauthorize"]).stderr, /Verification code/);
});

test("login requests approval for ambiguous legacy grants outside a project", t => {
  const { run, env } = project(t);
  env.LEGACY_REPOSITORIES = JSON.stringify([randomUUID(), randomUUID()]);
  assert.match(run(["login"]).stderr, /Verification code/);
});

test("login never reuses another repository’s legacy grant for a linked project", t => {
  const { run, env, repo } = project(t);
  env.CROWDIANS_CLI_TOKEN = randomUUID();
  run(["init", "--repo", repo, "--no-agent"]);
  delete env.CROWDIANS_CLI_TOKEN;
  env.LEGACY_REPOSITORIES = JSON.stringify([randomUUID()]);
  assert.match(run(["login"]).stderr, /Verification code/);
});

test("explicit code modes and a revoked session prompt for fresh approval", t => {
  const { run, env } = project(t);
  run(["login"]);
  for (const flag of ["--device-code", "--no-browser"]) {
    assert.match(run(["login", flag]).stderr, /Verification code/);
  }
  env.REVOKED = "1";
  assert.match(run(["login"]).stderr, /Verification code/);
});

test("init can decline, then sign in, select a repository and enable Codex in one run", t => {
  const { cwd, run, repo } = project(t);
  const declined = run(["init"], ["n"]);
  assert.match(declined.stderr, /Not signed in\. Sign in now\? \[Y\/n\]/);
  assert.match(declined.stderr, /Setup canceled\. .*without signing in.*crowdians init --no-agent.*crowdians init --agent <name>/);
  assert.equal(declined.stdout, "");
  assert.equal(existsSync(join(cwd, ".crowdians")), false);
  const { stdout, stderr } = run(["init"], ["\r", "\r", "j \r"]);
  assert.ok(stderr.includes("Signed in") && stderr.includes("+ Create new private repository") && stderr.includes("Skip (link later with crowdians link)"));
  assert.match(stdout, /Initialized[\s\S]*Test project[\s\S]*Codex/);
  assert.equal(JSON.parse(run(["link", "--show", "--json"]).stdout).repository, repo);
  assert.equal(existsSync(join(cwd, ".codex", "hooks.json")), true);
  assert.match(run(["agent"], ["j \r"]).stdout, /Automatic recording hooks · None/);
  assert.match(run(["link"], ["\r"]).stdout, /Test project/);
  assert.match(run(["init"], ["\r"]).stdout, /Test project/);
});

test("explicit flags and JSON bypass selectors and never silently switch targets", t => {
  const { run, env, repo } = project(t);
  assert.equal(JSON.parse(run(["init", "--json"]).stdout).repository, null);
  assert.match(run(["init", "--agent", "claude"]).stdout, /Claude Code/);
  assert.match(run(["link", "--json"], [], 1).stderr, /UUID/);
  run(["agent", "--json"], [], 1);
  env.CROWDIANS_CLI_TOKEN = randomUUID();
  assert.equal(JSON.parse(run(["init", "--repo", repo, "--no-agent", "--json"]).stdout).repository, repo);
  assert.equal(JSON.parse(run(["link", "--repo=" + repo, "--json"]).stdout).repository, repo);
  for (const flags of [["--repo", randomUUID()], ["--repo=" + randomUUID(), "--json"]]) {
    assert.match(run(["link", ...flags], [], 1).stderr, /cannot switch repositories with --repo.*crowdians link <UUID> or crowdians link/);
  }
  assert.equal(JSON.parse(run(["link", "--show", "--json"]).stdout).repository, repo);
});

test("hook selection allows a concurrent save and keeps the new draft", t => {
  const { run, env, repo } = project(t);
  env.CROWDIANS_CLI_TOKEN = randomUUID();
  run(["init", "--repo", repo]);
  for (const command of ["agent", "init"]) {
    env.SAVE_DURING_SELECTION = "during " + command;
    run([command], ["j \r"]);
    const drafts = JSON.parse(run(["list", "--json"]).stdout);
    assert.ok(drafts.some(draft => draft.title === env.SAVE_DURING_SELECTION));
  }
});

test("switching the shared skill from Codex to Antigravity keeps the user's version", t => {
  const { run, cwd } = project(t);
  run(["init", "--agent", "codex"]);
  const skill = join(cwd, ".agents", "skills", "crowdians-record", "SKILL.md");
  writeFileSync(skill, "project vocabulary");
  const result = run(["agent"], ["j j \r"]);
  assert.match(result.stdout, /Automatic recording hooks · Antigravity/);
  assert.match(result.stderr, /kept your custom/);
  assert.equal(readFileSync(skill, "utf8"), "project vocabulary");
});

test("deselecting both shared skill owners cleans up even when one hook file is gone", t => {
  const { run, cwd } = project(t);
  run(["init", "--agent", "codex,antigravity"]);
  const skill = join(cwd, ".agents", "skills", "crowdians-record", "SKILL.md");
  assert.ok(existsSync(skill));
  const hook = join(cwd, ".codex", "hooks.json");
  rmSync(hook);
  const result = run(["agent"], ["j j \r"]);
  assert.match(result.stdout, /Automatic recording hooks · None/);
  assert.ok(!existsSync(hook));
  assert.ok(!existsSync(skill));
  const { agents } = JSON.parse(readFileSync(join(cwd, ".crowdians", "state.json")));
  assert.equal(agents.codex, null);
  assert.equal(agents.antigravity, null);
});

test("removing an agent with a missing hook respects the other owner and personal edits", t => {
  const { run, cwd } = project(t);
  run(["init", "--agent", "codex,antigravity"]);
  const skill = join(cwd, ".agents", "skills", "crowdians-record", "SKILL.md");
  const original = readFileSync(skill, "utf8");
  rmSync(join(cwd, ".codex", "hooks.json"));
  run(["agent", "remove", "codex"]);
  assert.equal(readFileSync(skill, "utf8"), original);
  rmSync(join(cwd, ".agents", "hooks.json"));
  run(["agent", "remove", "antigravity"]);
  assert.ok(!existsSync(skill));
  run(["agent", "add", "codex"]);
  writeFileSync(skill, "personal instructions");
  rmSync(join(cwd, ".codex", "hooks.json"));
  run(["agent", "remove", "codex"]);
  assert.equal(readFileSync(skill, "utf8"), "personal instructions");
});

test("init can skip the repository and still configure hooks", t => {
  const { run, env, cwd } = project(t);
  env.CROWDIANS_CLI_TOKEN = randomUUID();
  const { stdout, stderr } = run(["init"], ["k\r", " \r"]);
  assert.match(stdout, /No repository linked[\s\S]*Claude Code/);
  assert.match(stderr, /Choosing Claude Code installs Quiet[\s\S]*Select agents[\s\S]*Quiet installed for all your Claude Code projects/);
  assert.ok(existsSync(join(cwd, ".claude", "skills", "crowdians-quiet", ".claude-plugin", "plugin.json")));
  run(["quiet", "remove"]);
  run(["agent"], ["\r"]);
  const quiet = join(cwd, ".claude", "skills", "crowdians-quiet");
  assert.equal(existsSync(join(quiet, ".claude-plugin", "plugin.json")), false);
  assert.equal(existsSync(join(quiet, "hooks", "register.js")), false);
  assert.equal(existsSync(join(quiet, ".crowdians-managed")), true);
});
