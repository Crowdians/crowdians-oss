import { randomUUID } from "node:crypto";
import {
  closeSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, renameSync, rmdirSync, rmSync,
  unlinkSync, writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { UserError } from "./api.mjs";
import { acquireLock, tryAcquireLock } from "./lock.mjs";
import { hash, localEntry } from "./project.mjs";

const bundled = fileURLToPath(new URL("./claude-quiet/", import.meta.url));
const dirs = ["hooks", ".claude-plugin"];
const manifest = ".claude-plugin/plugin.json";
const files = ["hooks/register.js", "hooks/hooks.json", manifest];
const marker = ".crowdians-managed";
// 0.1.2 treats an unknown receipt as user-owned and leaves the directory
// alone. Its own "removed" receipt would invite its postinstall to reinstall.
const disabled = "removed-by-user";

function pluginVersion(contents) {
  try {
    const version = JSON.parse(contents).version;
    if (typeof version === "string" && /^\d+\.\d+\.\d+$/.test(version)) return version;
  } catch { /* Leave unfamiliar manifests alone during automatic maintenance. */ }
}

function checkVersion(folder, target) {
  const bundledVersion = pluginVersion(readFileSync(join(bundled, manifest)));
  const installed = join(folder, manifest);
  const versions = localEntry(installed) ? [pluginVersion(readFileSync(installed))] : [];
  if (target) versions.push(target);
  for (const version of versions) {
    if (!bundledVersion || !version || !/^\d+\.\d+\.\d+$/.test(version)) return "unverified";
    if (version.localeCompare(bundledVersion, "en", { numeric: true }) > 0) return "newer";
  }
}

// Preserve existing receipts. Missing files need distinct positions during a partial reinstall.
const fingerprint = hashes => hashes.every(value => value === null)
  ? "removed" : hash(hashes.map(value => value ?? "-").join(""));
const fileHash = path => localEntry(path) ? hash(readFileSync(path)) : null;

function state(folder) {
  if (!localEntry(folder, true)) return { status: "missing" };
  const receipt = join(folder, marker);
  if (!localEntry(receipt)) return { status: "custom" };
  const previous = readFileSync(receipt, "utf8");
  for (const dir of dirs) localEntry(join(folder, dir), true);
  const current = files.map(name => fileHash(join(folder, name)));
  const digest = fingerprint(current);
  if ((previous === disabled || previous === "removed") && digest === "removed")
    return { status: "missing", current, autoInstall: false, guarded: previous === disabled };
  const [header, ...steps] = previous.split("\n");
  const [action, target] = header.split(" ");
  if (["updating", "removing"].includes(action) && steps.includes(digest)) {
    // 0.1.2 used "updating" for both operations. Only removal ends with no files.
    const removing = action === "removing" || steps.at(-1) === "removed";
    if (removing) return { status: "interrupted", current, operation: "remove" };
    const protectedVersion = checkVersion(folder, target);
    return { status: protectedVersion ?? "interrupted", current, operation: "install" };
  }
  if (previous !== digest || current.includes(null)) return { status: "custom" };
  const latest = fingerprint(files.map(name => hash(readFileSync(join(bundled, name)))));
  return { status: digest === latest ? "installed" : checkVersion(folder) ?? "outdated", current };
}

function replace(path, data) {
  const temp = path + "." + randomUUID();
  // Only clean up a file that this invocation exclusively created.
  const fd = openSync(temp, "wx", 0o600);
  try {
    try { writeFileSync(fd, data); }
    finally { closeSync(fd); }
    renameSync(temp, path);
  } catch (error) {
    rmSync(temp, { force: true });
    // File descriptor writes omit the path used by the CLI's filesystem diagnostics.
    if (error.code && error.syscall) error.path ??= path;
    throw error;
  }
}

function publishFolder(config, folder, contents) {
  const stage = mkdtempSync(join(config, ".crowdians-quiet-"));
  try {
    if (contents) {
      for (const dir of dirs) mkdirSync(join(stage, dir));
      for (const [i, name] of files.entries()) writeFileSync(join(stage, name), contents[i]);
    }
    writeFileSync(join(stage, marker), contents ? fingerprint(contents.map(hash)) : disabled, { mode: 0o600 });
    renameSync(stage, folder);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
}

function install(config, folder, current) {
  const contents = files.map(name => readFileSync(join(bundled, name)));
  if (!current) return publishFolder(config, folder, contents);
  for (const dir of dirs) mkdirSync(join(folder, dir), { recursive: true });
  changeFiles(folder, current, contents);
}

function changeFiles(folder, current, contents) {
  const target = contents ? contents.map(hash) : files.map(() => null);
  const order = [...files.keys()];
  if (!contents) order.reverse(); // Remove the manifest before its dependencies.

  // Record each reachable file set before the first replacement or deletion.
  const receipt = join(folder, marker);
  const steps = [fingerprint(current)];
  const next = [...current];
  for (const i of order) {
    next[i] = target[i];
    steps.push(fingerprint(next));
  }
  // Publish the target version before the renderer. Older CLIs must not
  // finish a newer in-flight upgrade using their own bundle.
  const action = contents ? "updating " + (pluginVersion(contents.at(-1)) ?? "unknown") : "removing";
  replace(receipt, action + "\n" + steps.join("\n"));
  for (const i of order) {
    if (current[i] === target[i]) continue;
    const path = join(folder, files[i]);
    if (fileHash(path) !== current[i]) throw new UserError("Quiet files changed. Check crowdians quiet status.");
    if (contents) replace(path, contents[i]);
    else unlinkSync(path);
  }
  if (contents) replace(receipt, fingerprint(target));
}

function remove(config, folder, current) {
  if (!current) return publishFolder(config, folder, null);
  if (current.some(Boolean)) changeFiles(folder, current, null);
  for (const dir of dirs) {
    const path = join(folder, dir);
    if (localEntry(path, true) && !readdirSync(path).length) rmdirSync(path);
  }
  replace(join(folder, marker), disabled);
}

function requestedChange(action, { result, reconcile }) {
  if (action === "status") return;
  if (action === "install" || action === "remove") {
    if (result.status === "custom")
      throw new UserError("Kept the existing crowdians-quiet folder. Check for custom files or changes before installing or removing Quiet.");
    if (action === "install" && ["newer", "unverified"].includes(result.status))
      throw new UserError("Kept the existing Quiet version. Update the CLI before installing Quiet.");
    return action;
  }
  if (!["setup", "update"].includes(action)) return;
  if (reconcile) return "remove";
  if (result.autoInstall === false) return;
  if ((action === "setup" && result.status === "missing") || result.status === "outdated" ||
    (result.status === "interrupted" && result.operation === "install")) return "install";
}

export async function manageQuiet(action) {
  const config = process.env.CLAUDE_CONFIG_DIR || join(homedir(), ".claude");
  if (!isAbsolute(config)) throw new UserError("CLAUDE_CONFIG_DIR must be an absolute path.");
  const skills = join(config, "skills");
  const folder = join(skills, "crowdians-quiet");
  // The preference outlives the plugin folder and applies to every project using this profile.
  const settings = join(config, ".crowdians-quiet");
  const optOut = join(settings, "removed");
  function inspect() {
    for (const dir of [config, skills, settings]) localEntry(dir, true);
    const { current, guarded, ...result } = state(folder);
    result.path = folder;
    const preference = localEntry(optOut) && readFileSync(optOut, "utf8");
    let reconcile = false;
    if (preference !== undefined) {
      if (!["removed\n", "removing\n", "installing\n"].includes(preference))
        throw new UserError("Unrecognized Quiet preference. Check " + optOut);
      result.autoInstall = false;
      // Only repair a completed removal undone by an older installer. A user's
      // interrupted operation stays paused until they choose how to finish it.
      if (preference === "installing\n" && ["missing", "interrupted", "installed", "outdated"].includes(result.status)) {
        result.status = "interrupted";
        result.operation = "install";
      } else if (result.status === "installed" || result.status === "outdated") {
        reconcile = preference === "removed\n";
        result.status = "interrupted";
        result.operation = "remove";
      }
    }
    if (result.operation === "remove") result.autoInstall = false;
    if (result.autoInstall === false && result.status === "missing" && !guarded) reconcile = true;
    return { current, result, reconcile };
  }

  const snapshot = inspect();
  const change = requestedChange(action, snapshot);
  if (!change) return snapshot.result;
  if (process.geteuid?.() === 0 && (process.env.SUDO_UID || process.env.SUDO_USER))
    throw new UserError("Run crowdians quiet " + change +
      " without sudo to protect your Claude Code files.");
  // Project locks cannot serialize two projects changing the same Claude profile.
  mkdirSync(settings, { recursive: true, mode: 0o700 });
  localEntry(join(settings, "lock"), true);
  const release = await (action === "update" ? tryAcquireLock(settings) : acquireLock(settings));
  if (!release) return snapshot.result;
  try {
    const latest = inspect();
    const { result, current } = latest;
    const operation = requestedChange(action, latest);
    if (!operation) return result;
    mkdirSync(skills, { recursive: true, mode: 0o700 });
    if (operation === "remove") {
      // Persist the decision before deleting even the first plugin file.
      replace(optOut, "removing\n");
      remove(config, folder, current);
      replace(optOut, "removed\n");
      return { status: "missing", path: folder, autoInstall: false, ...(latest.reconcile && { restoredRemoval: true }) };
    }
    // Record the new choice before publishing any files. A stop after the
    // final receipt must not look like an old installer undid a removal.
    const optingIn = action === "install" && result.autoInstall === false;
    if (optingIn) replace(optOut, "installing\n");
    if (result.status !== "installed") install(config, folder, current);
    if (optingIn) unlinkSync(optOut);
    return { status: "installed", path: folder, ...(action === "setup" && { changed: true }) };
  } finally {
    release();
  }
}
