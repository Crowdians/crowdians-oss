import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { format } from "../output.mjs";
import { acquireLock } from "../lock.mjs";

function assertRemoved(folder) {
  // No executable plugin or manifest, even when an older npm installer runs.
  assert.deepEqual(readdirSync(folder), [".crowdians-managed"]);
  assert.equal(readFileSync(join(folder, ".crowdians-managed"), "utf8"), "removed-by-user");
}

function setup(t, custom = false) {
  const home = mkdtempSync(join(tmpdir(), "crowdians-quiet-"));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  const config = join(home, custom ? "custom config" : ".claude");
  const folder = join(config, "skills", "crowdians-quiet");
  const prefix = join(home, "prefix");
  const pkg = join(prefix, process.platform === "win32" ? "" : "lib", "node_modules", "@crowdians", "cli");
  const source = join(import.meta.dirname, "..");
  const manifest = JSON.parse(readFileSync(join(source, "package.json")));
  for (const file of ["package.json", ...manifest.files]) cpSync(join(source, file), join(pkg, file));
  const run = (args, env = {}, status = 0, cwd = home) => {
    const result = spawnSync(process.execPath, args, {
      cwd, encoding: "utf8", timeout: 10000,
      env: { PATH: process.env.PATH, HOME: home, USERPROFILE: home,
        ...(custom && { CLAUDE_CONFIG_DIR: config }), ...env },
    });
    assert.equal(result.status, status, result.stderr);
    run.stderr = result.stderr;
    return status ? result.stderr : result.stdout;
  };
  const tty = join(home, "tty.cjs");
  writeFileSync(tty, `
    for (const io of [process.stdin, process.stdout, process.stderr])
      Object.defineProperty(io, "isTTY", { value: true });
  `);
  const cli = (args, env = {}, project = "work") => {
    const cwd = join(home, project);
    mkdirSync(cwd, { recursive: true });
    return run([join(pkg, "cli.mjs"), ...args], env, 0, cwd);
  };
  const manual = (args = ["link", "--show"], env = {}) =>
    cli(args, { NODE_OPTIONS: '--require "' + tty + '"', ...env });
  const quiet = (action, status = 0) => {
    const output = run([join(pkg, "cli.mjs"), "quiet", ...(action ? [action] : []), "--json"], {}, status);
    return status ? output : JSON.parse(output);
  };
  const interrupt = (action, target, occurrence = 1) => {
    writeFileSync(join(home, "stop.cjs"), `
      const fs = require("node:fs");
      let remaining = ${occurrence};
      for (const name of ["renameSync", "unlinkSync"]) {
        const change = fs[name];
        fs[name] = (from, to) => {
          change(from, to);
          if ((to ?? from) === process.env.STOP_AFTER && --remaining === 0) process.exit(86);
        };
      }
      require("node:module").syncBuiltinESMExports();
    `);
    run(["--require", "./stop.cjs", join(pkg, "cli.mjs"), "quiet", action], { STOP_AFTER: target }, 86);
  };
  return { home, config, folder, pkg, cli, manual, quiet, run, interrupt };
}

test("npm installation has no lifecycle scripts and non-Claude setup leaves the profile alone", t => {
  const { config, pkg, cli, manual } = setup(t);
  const manifest = JSON.parse(readFileSync(join(pkg, "package.json")));
  for (const script of ["preinstall", "install", "postinstall", "prepare"])
    assert.equal(manifest.scripts[script], undefined);
  assert.ok(!manifest.files.includes("postinstall.mjs"));
  cli(["init", "--no-agent"]);
  cli(["init", "--agent", "codex,antigravity"]);
  manual(["agent", "add", "codex"]);
  manual(["list"]);
  assert.ok(!existsSync(config));
});

test("Elevated sudo skips the optional install and rejects manual writes before creating Claude folders", t => {
  const { home, config, folder, pkg, cli, quiet, run } = setup(t);
  writeFileSync(join(home, "sudo.cjs"), "process.geteuid = () => 0;");
  const sudo = { SUDO_UID: "501", NODE_OPTIONS: '--require "' + join(home, "sudo.cjs") + '"' };
  cli(["init", "--agent", "claude"], sudo);
  assert.match(run.stderr, /without sudo/);
  assert.match(run([join(pkg, "cli.mjs"), "quiet", "install"], sudo, 1), /without sudo/);
  assert.ok(!existsSync(config));
  quiet("install");
  const renderer = join(folder, "hooks", "register.js");
  const original = readFileSync(renderer);
  writeFileSync(join(pkg, "claude-quiet", "hooks", "register.js"), "// upgrade");
  cli(["agent", "add", "claude"], sudo);
  assert.match(run([join(pkg, "cli.mjs"), "quiet", "remove"], sudo, 1), /without sudo/);
  assert.deepEqual(readFileSync(renderer), original);
});

test("explicit Claude setup works for agents and preserves the JSON response", t => {
  const { cli, run, quiet, folder } = setup(t, true);
  const data = JSON.parse(cli(["init", "--agent", "claude,codex", "--json"], { CLAUDECODE: "1" }));
  assert.deepEqual(data.agents, ["claude", "codex"]);
  assert.doesNotMatch(run.stderr, /Quiet/);
  assert.deepEqual(quiet(), { status: "installed", path: folder });
  cli(["agent", "remove", "claude"]);
  assert.equal(quiet().status, "installed");
});

test("a blocked plugin leaves hooks usable and reports a separate manual recovery step", t => {
  const { cli, config, home, quiet, run } = setup(t, true);
  writeFileSync(join(home, "sandbox.cjs"), `
    const fs = require("node:fs");
    const mkdir = fs.mkdirSync;
    fs.mkdirSync = (path, ...rest) => {
      if (path.startsWith(process.env.CLAUDE_CONFIG_DIR))
        throw Object.assign(new Error("blocked"), { code: "EACCES" });
      return mkdir(path, ...rest);
    };
    require("node:module").syncBuiltinESMExports();
  `);
  const result = cli(["init", "--agent", "claude", "--json"], {
    CLAUDECODE: "1", NODE_OPTIONS: '--require "' + join(home, "sandbox.cjs") + '"',
  });
  assert.deepEqual(JSON.parse(result).agents, ["claude"]);
  assert.match(run.stderr, /Quiet .*crowdians quiet install without sudo/);
  assert.ok(existsSync(join(home, "work", ".claude", "settings.local.json")));
  assert.ok(!existsSync(config));
  cli(["agent", "add", "claude"]);
  assert.equal(quiet().status, "installed");
});

test("removal persists across projects and only an explicit install opts back in", t => {
  const { cli, manual, quiet, folder } = setup(t);
  cli(["init", "--agent", "claude"]);
  assert.equal(quiet().status, "installed");
  assert.equal(quiet("remove").autoInstall, false);
  cli(["init", "--agent", "all"], {}, "second");
  manual(["agent", "add", "claude"]);
  cli(["hooks", "claude", "on"]);
  manual(["list"]);
  assertRemoved(folder);
  assert.match(manual(["quiet", "status"]), /Automatic installation is off/);
  assert.equal(quiet("install").status, "installed");
  assert.deepEqual(quiet(), { status: "installed", path: folder });
});

test("a reinstall stopped after its final receipt is never mistaken for an unwanted restore", t => {
  const { cli, config, folder, interrupt, manual, quiet } = setup(t);
  cli(["init", "--agent", "claude"]);
  const receipt = join(folder, ".crowdians-managed");
  const original = readFileSync(receipt, "utf8");
  quiet("remove");
  // The first receipt describes pending writes. The second commits the installed files.
  interrupt("install", receipt, 2);
  assert.equal(readFileSync(receipt, "utf8"), original);
  const paused = { status: "interrupted", operation: "install", path: folder, autoInstall: false };
  assert.deepEqual(quiet(), paused);
  manual(["list"]);
  cli(["agent", "add", "claude"]);
  assert.deepEqual(quiet(), paused);
  assert.ok(existsSync(join(folder, ".claude-plugin", "plugin.json")));
  assert.match(manual(["quiet", "status"]), /quiet install.*finish reinstalling.*quiet remove/);
  quiet("install");
  assert.deepEqual(quiet(), { status: "installed", path: folder });
  assert.ok(!existsSync(join(config, ".crowdians-quiet", "removed")));
});

test("an interrupted opt-in stays paused before any plugin file exists and can be canceled", t => {
  const { cli, config, folder, interrupt, manual, quiet } = setup(t);
  quiet("remove");
  rmSync(folder, { recursive: true });
  interrupt("install", join(config, ".crowdians-quiet", "removed"));
  cli(["init", "--agent", "claude"]);
  manual(["list"]);
  assert.equal(quiet().operation, "install");
  assert.ok(!existsSync(folder));
  quiet("remove");
  assertRemoved(folder);
  assert.equal(quiet().autoInstall, false);
});

test("a user can opt out before any plugin files exist, independently per Claude profile", t => {
  const { cli, quiet, config, home, folder } = setup(t);
  quiet("remove");
  assert.equal(quiet().autoInstall, false);
  cli(["init", "--agent", "claude"]);
  assertRemoved(folder);
  const alternate = join(home, "another-profile");
  cli(["agent", "add", "claude"], { CLAUDE_CONFIG_DIR: alternate });
  assert.ok(existsSync(join(alternate, "skills", "crowdians-quiet")));
  assert.deepEqual(readdirSync(join(config, "skills")), ["crowdians-quiet"]);
});

test("a restored older managed install is removed again without deleting personal files", t => {
  const { home, folder, cli, quiet, run, manual } = setup(t);
  quiet("install");
  const backup = join(home, "earlier");
  cpSync(folder, backup, { recursive: true });
  quiet("remove");
  cpSync(backup, folder, { recursive: true });
  writeFileSync(join(folder, "personal.txt"), "keep");
  assert.equal(quiet().operation, "remove");
  cli(["init", "--agent", "claude", "--json"]);
  assert.match(run.stderr, /remains removed/);
  assert.equal(quiet().autoInstall, false);
  assert.equal(readFileSync(join(folder, "personal.txt"), "utf8"), "keep");
  assert.ok(!existsSync(join(folder, ".claude-plugin", "plugin.json")));
  cpSync(backup, folder, { recursive: true });
  writeFileSync(join(folder, "hooks/register.js"), "personal version");
  manual(["list"]);
  assert.equal(quiet().status, "custom");
  assert.equal(readFileSync(join(folder, "hooks/register.js"), "utf8"), "personal version");
});

test("an older CLI does not downgrade a managed newer Quiet on list, setup or install", t => {
  const { pkg, cli, folder, manual, quiet, run } = setup(t);
  const bundled = join(pkg, "claude-quiet", ".claude-plugin", "plugin.json");
  writeFileSync(bundled, '{"version":"0.10.0"}');
  quiet("install");
  writeFileSync(bundled, '{"version":"0.2.0"}');
  const renderer = join(folder, "hooks/register.js");
  const original = readFileSync(renderer);
  writeFileSync(join(pkg, "claude-quiet", "hooks/register.js"), "// older");
  assert.equal(quiet().status, "newer");
  cli(["init", "--agent", "claude"]);
  assert.match(run.stderr, /newer version/);
  assert.match(manual(["quiet", "status"]), /newer version/);
  manual(["list"]);
  assert.match(quiet("install", 1), /Kept the existing Quiet version/);
  assert.deepEqual(readFileSync(renderer), original);
  assert.equal(JSON.parse(readFileSync(join(folder, ".claude-plugin/plugin.json"))).version, "0.10.0");
  writeFileSync(bundled, '{"version":"1.0.0"}');
  manual(["list"]);
  assert.equal(quiet().status, "installed");
});

test("an unrecognized managed version is preserved during automatic maintenance", t => {
  const { pkg, manual, quiet, folder } = setup(t);
  const bundled = join(pkg, "claude-quiet", ".claude-plugin", "plugin.json");
  const manifest = readFileSync(bundled);
  writeFileSync(bundled, '{"version":"preview"}');
  quiet("install");
  writeFileSync(bundled, manifest);
  manual();
  assert.equal(quiet().status, "unverified");
  assert.equal(readFileSync(join(folder, ".claude-plugin/plugin.json"), "utf8"), '{"version":"preview"}');
});

test("a busy profile never queues an ordinary command and the next command can update", async t => {
  const { config, pkg, folder, manual, quiet, cli } = setup(t);
  quiet("install");
  cli(["init", "--no-agent"]);
  const settings = join(config, ".crowdians-quiet");
  const renderer = join(folder, "hooks/register.js");
  const original = readFileSync(renderer);
  writeFileSync(join(pkg, "claude-quiet", "hooks/register.js"), "// new renderer");
  const release = await acquireLock(settings);
  try {
    const start = performance.now();
    manual(["list"]);
    const elapsed = performance.now() - start;
    assert.ok(elapsed < 1500, "lock contention delayed list by " + elapsed + " ms");
    assert.deepEqual(readFileSync(renderer), original);
    assert.deepEqual(readdirSync(settings), ["lock"]);
  } finally {
    release();
  }
  manual(["list"]);
  assert.equal(readFileSync(renderer, "utf8"), "// new renderer");
});

function interruptUpgrade(t) {
  const fixture = setup(t);
  const { folder, pkg, quiet, interrupt } = fixture;
  quiet("install");
  const renderer = join(folder, "hooks", "register.js");
  const manifest = join(folder, ".claude-plugin", "plugin.json");
  const original = readFileSync(manifest);
  writeFileSync(join(pkg, "claude-quiet", "hooks", "register.js"), "// updated");
  writeFileSync(join(pkg, "claude-quiet", ".claude-plugin", "plugin.json"), '{"version":"0.2.0"}');
  // Stop the real upgrade immediately after publishing one of two changed files.
  interrupt("install", renderer);
  assert.equal(readFileSync(renderer, "utf8"), "// updated");
  assert.deepEqual(readFileSync(manifest), original);
  assert.equal(quiet().operation, "install");
  return { ...fixture, renderer, manifest };
}

test("an interrupted upgrade retains its target version until the right CLI resumes it", t => {
  const { renderer, manifest, pkg, manual, quiet } = interruptUpgrade(t);
  const bundle = join(pkg, "claude-quiet");
  writeFileSync(join(bundle, ".claude-plugin/plugin.json"), '{"version":"0.1.0"}');
  writeFileSync(join(bundle, "hooks/register.js"), "// older");
  manual();
  assert.equal(quiet().status, "newer");
  assert.equal(readFileSync(renderer, "utf8"), "// updated");
  writeFileSync(join(bundle, ".claude-plugin/plugin.json"), '{"version":"0.3.0"}');
  writeFileSync(join(bundle, "hooks/register.js"), "// next");
  manual();
  assert.equal(JSON.parse(readFileSync(manifest)).version, "0.3.0");
  assert.equal(quiet().status, "installed");
});

test("Interrupted upgrades resume with the current package even after a second version change", t => {
  const { folder, renderer, manifest, pkg, quiet, manual } = interruptUpgrade(t);
  writeFileSync(join(folder, "personal.txt"), "keep");
  writeFileSync(join(pkg, "claude-quiet", "hooks", "register.js"), "// latest");
  const status = manual(["quiet", "status"]);
  assert.match(status, /interrupted[\s\S]*quiet install without sudo/);
  manual();
  assert.equal(quiet().status, "installed");
  assert.equal(readFileSync(renderer, "utf8"), "// latest");
  assert.equal(JSON.parse(readFileSync(manifest)).version, "0.2.0");
  assert.equal(readFileSync(join(folder, "personal.txt"), "utf8"), "keep");
});

test("Interrupted upgrades preserve later user edits and refuse removal or automatic repair", t => {
  const { renderer, manifest, quiet, manual } = interruptUpgrade(t);
  const original = readFileSync(manifest);
  writeFileSync(renderer, "my changes");
  manual();
  assert.equal(quiet().status, "custom");
  assert.match(quiet("install", 1), /Kept the existing/);
  assert.match(quiet("remove", 1), /Kept the existing/);
  assert.equal(readFileSync(renderer, "utf8"), "my changes");
  assert.deepEqual(readFileSync(manifest), original);
});

function interruptRemoval(t, lastFile) {
  const fixture = setup(t);
  const { folder, quiet, interrupt } = fixture;
  quiet("install");
  const manifest = join(folder, ".claude-plugin", "plugin.json");
  const renderer = join(folder, "hooks", "register.js");
  interrupt("remove", lastFile ? renderer : manifest);
  assert.equal(existsSync(manifest), false);
  assert.equal(existsSync(renderer), !lastFile);
  assert.deepEqual(quiet(), { status: "interrupted", path: folder, operation: "remove", autoInstall: false });
  return { ...fixture, renderer, manifest };
}

test("Partial removal can be reversed without affecting user files", t => {
  const { folder, quiet, manifest, manual, cli } = interruptRemoval(t, false);
  manual();
  cli(["init", "--agent", "claude"]);
  assert.match(manual(["quiet", "status"]), /quiet remove to finish removal/);
  assert.ok(!existsSync(manifest));
  const personal = join(folder, "personal.txt");
  writeFileSync(personal, "keep");
  assert.equal(quiet("install").status, "installed");
  assert.equal(quiet().status, "installed");
  assert.ok(existsSync(manifest));
  assert.equal(readFileSync(personal, "utf8"), "keep");
});

test("Partial removal resumes after the last plugin file was deleted", t => {
  const { folder, quiet, cli } = interruptRemoval(t, true);
  assert.equal(quiet("remove").status, "missing");
  cli(["init", "--agent", "claude"]);
  assertRemoved(folder);
});

test("0.1.2 removals without a preference are recognized by the last recorded step", t => {
  const { folder, config, manual, cli, quiet, manifest } = interruptRemoval(t, false);
  rmSync(join(config, ".crowdians-quiet"), { recursive: true });
  const receipt = join(folder, ".crowdians-managed");
  writeFileSync(receipt, readFileSync(receipt, "utf8").replace(/^removing\n/, "updating\n"));
  manual();
  cli(["init", "--agent", "claude"]);
  assert.equal(quiet().operation, "remove");
  assert.ok(!existsSync(manifest));
  assert.equal(quiet("remove").autoInstall, false);
});

test("removal intent survives a stop before the plugin itself changes", t => {
  const { config, folder, quiet, cli, interrupt } = setup(t);
  quiet("install");
  const preference = join(config, ".crowdians-quiet", "removed");
  interrupt("remove", preference);
  assert.ok(existsSync(join(folder, ".claude-plugin", "plugin.json")));
  cli(["init", "--agent", "claude"]);
  assert.equal(quiet().operation, "remove");
  quiet("remove");
  assertRemoved(folder);
  writeFileSync(preference, "personal");
  assert.match(quiet("install", 1), /Unrecognized Quiet preference/);
  assert.equal(readFileSync(preference, "utf8"), "personal");
});

test("Partial removal protects a remaining file edited after interruption", t => {
  const { renderer, quiet } = interruptRemoval(t, false);
  writeFileSync(renderer, "mine");
  assert.match(quiet("remove", 1), /Kept the existing/);
  assert.match(quiet("install", 1), /Kept the existing/);
  assert.equal(readFileSync(renderer, "utf8"), "mine");
});

test("Failed temporary writes leave the original renderer and no partial file", t => {
  const { home, folder, pkg, quiet, run } = setup(t);
  quiet("install");
  const hooks = join(folder, "hooks");
  const renderer = join(hooks, "register.js");
  const original = readFileSync(renderer);
  const before = readdirSync(hooks).sort();
  writeFileSync(join(pkg, "claude-quiet", "hooks", "register.js"), "// next");
  writeFileSync(join(home, "disk-full.cjs"), `
    const fs = require("node:fs");
    const write = fs.writeFileSync;
    fs.writeFileSync = (fd, data, options) => {
      if (typeof fd === "number" && Buffer.isBuffer(data)) {
        write(fd, data.subarray(0, 2));
        throw Object.assign(new Error("full"), { code: "ENOSPC", syscall: "write" });
      }
      return write(fd, data, options);
    };
    require("node:module").syncBuiltinESMExports();
  `);
  const error = run(["--require", "./disk-full.cjs", join(pkg, "cli.mjs"), "quiet", "install"], {}, 1);
  assert.match(error, /No space left on device.*ENOSPC.*register\.js/);
  assert.deepEqual(readFileSync(renderer), original);
  assert.deepEqual(readdirSync(hooks).sort(), before);
  assert.equal(quiet().status, "interrupted");
  quiet("install");
  assert.equal(readFileSync(renderer, "utf8"), "// next");
  assert.equal(quiet().status, "installed");
});

test("Quiet's files and removal preference do not select Claude for recording", t => {
  const { home, folder, pkg, quiet, run } = setup(t);
  assert.deepEqual(quiet(), { status: "missing", path: folder });
  assert.ok(!existsSync(join(home, ".claude")));
  quiet("install");
  const result = quiet("status");
  assert.deepEqual(result, { status: "installed", path: folder });
  assert.equal(format("quiet", result, { tty: true }), "Crowdians Quiet · installed\n" + folder);
  const agents = () => JSON.parse(run(["--input-type=module", "-e", `
    import { promptAgents } from "${pathToFileURL(join(pkg, "agents.mjs"))}";
    import { terminal } from "${new URL("./terminal.mjs", import.meta.url)}";
    console.log(JSON.stringify(await promptAgents({}, terminal(""))));
  `]));
  assert.deepEqual(agents()[0], ["claude", false]);
  assert.equal(quiet("remove").status, "missing");
  assertRemoved(folder);
  assert.deepEqual(agents()[0], ["claude", false]);
  writeFileSync(join(home, ".claude", "settings.json"), "{}");
  assert.deepEqual(agents()[0], ["claude", true]);
  assert.ok(existsSync(join(pkg, "claude-quiet", ".claude-plugin", "plugin.json")));
});

test("Quiet upgrades owned files, keeps settings and generated types, and can reinstall after removal", t => {
  const { home, config, folder, pkg, manual, quiet, cli } = setup(t, true);
  mkdirSync(config);
  const settings = join(config, "settings.json");
  const disabled = '{"enabledPlugins":{"crowdians-quiet@skills-dir":false}}';
  writeFileSync(settings, disabled);
  assert.equal(quiet("install").status, "installed");
  const types = join(folder, ".claude-plugin", "types");
  mkdirSync(types);
  writeFileSync(join(types, "index.d.ts"), "keep");
  writeFileSync(join(pkg, "claude-quiet", "hooks", "register.js"), "// newer renderer");
  assert.equal(quiet().status, "outdated");
  cli(["init", "--no-agent"]);
  manual(["list"], { CLAUDECODE: "1" });
  manual(["list"], { CODEX_THREAD_ID: "agent" });
  manual(["list", "--json"]);
  manual(["--version"]);
  manual(["doctor"]);
  manual(["--help"]);
  cli(["list"]);
  assert.equal(quiet().status, "outdated");
  manual(["list"]);
  assert.equal(readFileSync(join(folder, "hooks", "register.js"), "utf8"), "// newer renderer");
  assert.equal(quiet("install").status, "installed");
  assert.equal(quiet("remove").status, "missing");
  assert.equal(quiet().status, "missing");
  assert.ok(!existsSync(join(folder, ".claude-plugin", "plugin.json")));
  assert.equal(quiet("install").status, "installed");
  assert.equal(readFileSync(join(types, "index.d.ts"), "utf8"), "keep");
  assert.equal(readFileSync(settings, "utf8"), disabled);
  assert.ok(!existsSync(join(home, ".claude")));
});

test("Quiet preserves manual installs and never overwrites or removes a locally edited renderer", t => {
  const { folder, quiet, manual, cli, run } = setup(t);
  mkdirSync(folder, { recursive: true });
  cli(["init", "--agent", "claude"]);
  assert.match(run.stderr, /custom.*preserved/);
  assert.equal(quiet().status, "custom");
  assert.match(quiet("install", 1), /Kept the existing/);
  rmSync(folder, { recursive: true });
  quiet("install");
  const renderer = join(folder, "hooks", "register.js");
  writeFileSync(renderer, "personal");
  manual();
  assert.equal(quiet().status, "custom");
  assert.match(quiet("remove", 1), /Kept the existing/);
  assert.equal(readFileSync(renderer, "utf8"), "personal");
});

test("Quiet rejects linked directories and relative configuration paths without writing through them", t => {
  const { home, config, quiet, run, pkg } = setup(t);
  mkdirSync(config);
  symlinkSync(home, join(config, "skills"), "junction");
  assert.match(quiet("install", 1), /links/);
  assert.ok(!existsSync(join(home, "crowdians-quiet")));
  assert.match(run([join(pkg, "cli.mjs"), "quiet", "install"], { CLAUDE_CONFIG_DIR: "." }, 1), /absolute/);
  rmSync(join(config, "skills"));
  symlinkSync(home, join(config, ".crowdians-quiet"), "junction");
  assert.match(quiet("remove", 1), /links/);
  assert.ok(!existsSync(join(home, "removed")));
});
