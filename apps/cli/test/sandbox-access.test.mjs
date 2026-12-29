import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { lstatSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { allowInClaude, allowInCodex } from "../sandbox-access.mjs";

const dir = "/work/$&/repo/.crowdians";
const added = JSON.stringify(dir);

test("Claude settings keep existing values and add the folder once", () => {
  assert.deepEqual(JSON.parse(allowInClaude("", dir)), { sandbox: { filesystem: { allowWrite: [dir] } } });
  const text = JSON.stringify({ model: "opus", sandbox: { enabled: true, filesystem: { allowWrite: ["/a"], denyRead: ["/b"] } } }, null, 4) + "\n";
  const merged = allowInClaude(text, dir);
  assert.deepEqual(JSON.parse(merged),
    { model: "opus", sandbox: { enabled: true, filesystem: { allowWrite: ["/a", dir], denyRead: ["/b"] } } });
  assert.match(merged, /^\{\n {4}"model"/);
  assert.equal(allowInClaude(merged, dir), merged);
  const spaced = '{ "note": "a \\" b,  c" , "list": [ 1, true ] }';
  assert.equal(JSON.parse(allowInClaude(spaced, dir)).note, 'a " b,  c');
  assert.equal(JSON.parse(allowInClaude('{"label":"\\uac00\\/"}', dir)).label, "가/");
  for (const invalid of ['{"id":9007199254740993}', '{"a":1,"a":2}', "{", "[]", "null", '{"sandbox":true}', '{"sandbox":{"filesystem":[]}}', '{"sandbox":{"filesystem":{"allowWrite":"/a"}}}'])
    assert.equal(allowInClaude(invalid, dir), null, invalid);
});

test("Codex settings are edited only when the layout is unambiguous", () => {
  const table = `[sandbox_workspace_write]\nwritable_roots = [${added}]\n`;
  for (const [text, expected] of [
    ["", table],
    ['model = "x"', 'model = "x"\n\n' + table],
    ['# sandbox_mode = "read-only"\n[projects."/a"]\ntrust_level = "trusted"\n',
      '# sandbox_mode = "read-only"\n[projects."/a"]\ntrust_level = "trusted"\n\n' + table],
    ["[sandbox_workspace_write] # note\nnetwork_access = true\n",
      `[sandbox_workspace_write] # note\nwritable_roots = [${added}]\nnetwork_access = true\n`],
    ["[sandbox_workspace_write]\nwritable_roots = []\n[tui]\n", `[sandbox_workspace_write]\nwritable_roots = [${added}]\n[tui]\n`],
    ['[sandbox_workspace_write]\nwritable_roots = ["/a"]\n', `[sandbox_workspace_write]\nwritable_roots = [${added}, "/a"]\n`],
    ['[sandbox_workspace_write]\r\nwritable_roots = [\r\n  "/a",\r\n]\r\n',
      `[sandbox_workspace_write]\r\nwritable_roots = [${added},\r\n  "/a",\r\n]\r\n`],
  ]) {
    assert.equal(allowInCodex(text, dir), expected);
    assert.equal(allowInCodex(expected, dir), expected);
  }
  for (const inactive of ['[] # "/x"', '[ # "/x"\n]', '[]\nnote = "/x"'])
    assert.ok(allowInCodex(`[sandbox_workspace_write]\nwritable_roots = ${inactive}\n`, "/x").includes('writable_roots = ["/x"'), inactive);
  const commented = 'model = "a#b" # default_permissions\n' + table.trimEnd() + " # writable_roots\n";
  assert.equal(allowInCodex(commented, dir), commented);
  const inline = '[sandbox_workspace_write]\nextra = { note = "{", more = { a = 1 } }\nwritable_roots = ["/a"]\n';
  assert.equal(allowInCodex(inline, "/x"), inline.replace("[\"/a", "[\"/x\", \"/a"));
  const del = allowInCodex("", "/\x7f");
  assert.equal(del, '[sandbox_workspace_write]\nwritable_roots = ["/\\u007f"]\n');
  assert.equal(allowInCodex(del, "/\x7f"), del);
  const windows = '[projects."C:\\\\Users\\\\uabcd"]\n[projects.\'C:\\Users\\uabcd\']\n';
  assert.ok(allowInCodex(windows, dir).endsWith(table));
  const literal = `[sandbox_workspace_write]\nwritable_roots = ['${dir}']\n`;
  assert.equal(allowInCodex(literal, dir), literal);
  for (const unclear of [
    'default_permissions = "work"\n', "[permissions.work.filesystem]\n",
    'sandbox_mode = "read-only"\n', "sandbox_mode = 'danger-full-access'\n",
    "sandbox_workspace_write.writable_roots = []\n", 'sandbox_workspace_write = { writable_roots = [] }\n',
    "[profiles.a.sandbox_workspace_write]\nwritable_roots = []\n", '["sandbox_workspace_write"]\n',
    '[sandbox_workspace_write]\n"writable_roots" = []\n',
    '["sandbox_workspace_\\u0077rite"]\n', '["sandbox_workspace_\\x77rite"]\n', '[sandbox_workspace_write]\n"writable_\\x72oots" = []\n',
    '[sandbox_workspace_write]\nextra = {\n  writable_roots = ["/a"],\n}\n',
    '[sandbox_workspace_write]\nwritable_roots = [,"/a"]\n', '[sandbox_workspace_write]\nwritable_roots = ["/a" "/b"]\n',
    '[sandbox_workspace_write]\nwritable_roots = ["/a",,"/b"]\n', '"default_\\u0070ermissions" = "work"\n',
    "[sandbox_workspace_write]\nwritable_roots = [1]\n", '[sandbox_workspace_write]\nwritable_roots = ["/a"\n', "[sandbox_workspace_write]\nwritable_roots =\n",
    '[sandbox_workspace_write]\nnotes = """\nwritable_roots = []\n"""\n',
  ]) assert.equal(allowInCodex(unclear, dir), null, unclear);
});

function worktree(t) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "crowdians-access-")));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const root = join(home, "repo"), linked = join(home, "linked");
  mkdirSync(root);
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, NO_COLOR: "1", CROWDIANS_HOME: join(home, "auth") };
  const git = (...args) => execFileSync("git", args, { cwd: root, env });
  git("init", "-q");
  git("-c", "user.name=Test", "-c", "user.email=test@example.invalid", "commit", "--allow-empty", "-qm", "base");
  git("worktree", "add", "--detach", "-q", linked);
  const run = (cwd, args, keys = [], extra = {}) => {
    const result = spawnSync(process.execPath, [
      "--import", fileURLToPath(new URL("./mock-wizard.mjs", import.meta.url)),
      fileURLToPath(new URL("../cli.mjs", import.meta.url)), ...args,
    ], { cwd, env: { ...env, ...extra, KEYS: JSON.stringify(keys) }, encoding: "utf8", timeout: 10000 });
    assert.equal(result.status, 0, result.stderr);
    return result.stderr;
  };
  return { home, root, linked, run, index: join(root, ".crowdians"),
    codex: join(home, ".codex", "config.toml"), claude: join(home, ".claude", "settings.json") };
}

test("one confirmation adds the shared folder for both agents and is not asked again", t => {
  const { home, root, linked, run, index, codex, claude } = worktree(t);
  // The main checkout already contains its records, so an unexpected prompt fails here.
  assert.doesNotMatch(run(root, ["init", "--agent", "codex"]), /saved outside/);
  mkdirSync(join(home, ".claude"));
  mkdirSync(join(home, "dotfiles"));
  const source = join(home, "dotfiles", "settings.json");
  writeFileSync(source, '{\n  "model": "opus"\n}\n', { mode: 0o640 });
  symlinkSync(source, claude);
  const output = run(linked, ["init", "--agent", "codex,claude"], ["\r"]);
  assert.match(output, /Allow Codex and Claude Code to write there from a sandbox\?.*~[\\/]\.codex[\\/]config\.toml and ~[\\/]\.claude[\\/]settings\.json\. \[Y\/n\]/);
  assert.match(output, /Added to[\s\S]*Restart open agent sessions/);
  assert.doesNotMatch(output, /Merge into/);
  assert.equal(readFileSync(codex, "utf8"), `[sandbox_workspace_write]\nwritable_roots = [${JSON.stringify(index)}]\n`);
  assert.deepEqual(JSON.parse(readFileSync(source, "utf8")), { model: "opus", sandbox: { filesystem: { allowWrite: [index] } } });
  assert.ok(lstatSync(claude).isSymbolicLink());
  if (process.platform !== "win32") assert.equal(statSync(source).mode & 0o777, 0o640);
  assert.doesNotMatch(run(linked, ["agent", "add", "codex"]), /saved outside/);
});

test("a change saved by another program is kept", t => {
  const { home, root, linked, run, codex } = worktree(t);
  run(root, ["init", "--no-agent"]);
  mkdirSync(join(codex, ".."));
  writeFileSync(codex, 'model = "old"\n');
  // Save a competing change right after the merged copy is written.
  const race = join(home, "race.mjs");
  writeFileSync(race, `import fs from "node:fs"; import { syncBuiltinESMExports } from "node:module";
    const write = fs.writeFileSync;
    fs.writeFileSync = (path, ...rest) => {
      write(path, ...rest);
      if (String(path).startsWith(${JSON.stringify(codex + ".")})) write(${JSON.stringify(codex)}, 'model = "new"\\n');
    };
    syncBuiltinESMExports();`);
  const output = run(linked, ["agent", "add", "codex"], ["\r"], { NODE_OPTIONS: "--import=" + pathToFileURL(race) });
  assert.match(output, /Could not update ~[\\/]\.codex[\\/]config\.toml\.[\s\S]*Merge into ~[\\/]\.codex/);
  assert.doesNotMatch(output, /Added to/);
  assert.equal(readFileSync(codex, "utf8"), 'model = "new"\n');
  assert.deepEqual(readdirSync(join(codex, "..")), ["config.toml"]);
});

test("declining, canceling, agents and unclear settings never change files", t => {
  const { root, linked, run, codex, claude } = worktree(t);
  run(root, ["init", "--no-agent"]);
  for (const key of ["n", "\x1b"]) {
    const output = run(linked, ["agent", "add", "codex"], [key]);
    assert.match(output, /Settings unchanged/);
    assert.doesNotMatch(output, /Merge into/);
  }
  // Codex was just declined. Setup for other agents must not ask about it again.
  assert.doesNotMatch(run(linked, ["init", "--no-agent"]), /saved outside/);
  const other = run(linked, ["init", "--agent", "claude"], ["n"]);
  assert.match(other, /Allow Claude Code to write there/);
  // An agent in an interactive shell sees the setting without a question.
  for (const agent of [{}, { CROWDIANS_AGENT: "unknown" }, { CROWDIANS_AGENT: "typo" }])
    assert.match(run(linked, ["agent", "add", "claude"], [], { CLAUDECODE: "1", ...agent }), /Merge into ~[\\/]\.claude[\\/]settings\.json/);
  assert.match(run(linked, ["agent", "add", "antigravity"]), /Merge into ~[\\/]\.gemini/);
  assert.equal(existsSync(codex), false);
  assert.equal(existsSync(claude), false);
  mkdirSync(join(codex, ".."));
  writeFileSync(codex, 'default_permissions = "work"\n');
  assert.match(run(linked, ["agent", "add", "codex"]), /Merge into ~[\\/]\.codex.*add this folder to that profile/);
  assert.equal(readFileSync(codex, "utf8"), 'default_permissions = "work"\n');
  // Agents started in a subfolder of the main checkout have the same limit.
  const child = join(root, "child");
  mkdirSync(child);
  assert.match(run(child, ["agent", "add", "claude"], ["n"]), /saved outside/);
});
