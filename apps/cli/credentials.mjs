import { spawnSync } from "node:child_process";
import { existsSync, lstatSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { apiBase, UserError, uuid, webOrigin } from "./api.mjs";
import { acquireLock } from "./lock.mjs";
import { canonicalRoot, hash, writeJson } from "./project.mjs";

const service = "com.crowdians.cli";
const home = resolve(process.env.CROWDIANS_HOME || join(homedir(), ".crowdians"));
const file = join(home, "credentials");
const keychainError = () => new UserError("Check access to your OS credential store.");

function directory(path, privateOnly = false) {
  if (path === home && lstatSync(join(home, "state.json"), { throwIfNoEntry: false }))
    throw new UserError("Set CROWDIANS_HOME to a directory separate from the project data directory. " + home);
  mkdirSync(path, { recursive: true, mode: 0o700 });
  const stat = lstatSync(path);
  if (!stat.isDirectory() || (process.getuid &&
      (stat.uid !== process.getuid() || (stat.mode & 0o022))))
    throw new UserError("Check the owner and write permissions of the credentials directory.");
  if (privateOnly && process.getuid && (stat.mode & 0o777) !== 0o700)
    throw new UserError((path === home ? "CROWDIANS_HOME" : "The project endpoint directory") + " must have permissions set to 0700. " + path);
}

function privateFile(path, name) {
  const stat = lstatSync(path, { throwIfNoEntry: false });
  if (!stat) return false;
  if (!stat.isFile() || stat.nlink !== 1 || (process.getuid &&
      (stat.uid !== process.getuid() || (stat.mode & 0o077) !== 0)))
    throw new UserError("The " + name + " file must be a regular file that you own with no group or other access (use 0600).");
  return true;
}

function index() {
  directory(home);
  if (!privateFile(file, "credentials")) return {};
  return JSON.parse(readFileSync(file, "utf8"));
}

function endpointFile(root, create = false) {
  const projectRoot = canonicalRoot(root);
  if (canonicalRoot(home) === join(projectRoot, ".crowdians"))
    throw new UserError("Set CROWDIANS_HOME to a directory separate from the project data directory. " + home);
  const dir = join(home, "endpoints");
  if (!create && !lstatSync(dir, { throwIfNoEntry: false })) return;
  directory(home, true);
  directory(dir, true);
  const path = join(dir, hash(projectRoot) + ".json");
  if (privateFile(path, "project endpoint") || create) return path;
}

function readEndpoints(path, repository, recover) {
  // Only configuration errors are recoverable. Never bypass filesystem checks.
  const contents = readFileSync(path, "utf8");
  try {
    const saved = JSON.parse(contents);
    if (typeof saved?.apiUrl !== "string") throw new UserError("Missing API URL.");
    const apiUrl = apiBase(saved.apiUrl);
    if (saved.repository !== repository)
      throw new UserError("The saved repository does not match this project.");
    if (saved.webUrl === undefined) return { apiUrl };
    const webUrl = typeof saved.webUrl === "string" && saved.webUrl && webOrigin(saved.webUrl, apiUrl);
    if (!webUrl) throw new UserError("Invalid web URL.");
    return { apiUrl, webUrl };
  } catch (error) {
    if (!(error instanceof SyntaxError || error instanceof UserError)) throw error;
    if (recover) return;
    const reason = error instanceof SyntaxError ? "Invalid JSON." : error.message;
    throw new UserError(`Invalid project endpoint file ${path}. ${reason} Set CROWDIANS_API_URL and run crowdians link <UUID> to verify this project again.`);
  }
}

export function resolveEndpoints(root, { repository, linked = false, recover = false } = {}) {
  const explicit = process.env.CROWDIANS_API_URL;
  if (process.env.CROWDIANS_CLI_TOKEN && !explicit)
    throw new UserError("Set CROWDIANS_API_URL explicitly when using CROWDIANS_CLI_TOKEN.");
  const path = root && endpointFile(root);
  const saved = path && repository ? readEndpoints(path, repository, recover) : undefined;
  const previousApiUrl = saved?.apiUrl;
  const apiUrl = explicit ? apiBase(explicit) : previousApiUrl ?? apiBase();
  const changed = previousApiUrl !== undefined && previousApiUrl !== apiUrl;
  if (linked && changed)
    throw new UserError("CROWDIANS_API_URL does not match this project's saved API URL. Unset it or run crowdians link to re-link this project.");
  const savedWeb = changed ? undefined : saved?.webUrl;
  const webUrl = webOrigin(process.env.CROWDIANS_WEB_URL || savedWeb, apiUrl) ?? savedWeb;
  return { apiUrl, webUrl, previousApiUrl, changed };
}

// The caller holds the project lock and has verified access to this repository.
export function saveEndpoints(root, { apiUrl, webUrl }, repository) {
  writeJson(endpointFile(root, true), { apiUrl, webUrl, repository });
}

function backend() {
  if (process.env.CROWDIANS_CREDENTIAL_STORE === "file") return "file";
  if (process.platform === "darwin" && existsSync("/usr/bin/security")) return "mac";
  if (process.platform === "linux" && existsSync("/usr/bin/secret-tool") &&
      (process.env.DBUS_SESSION_BUS_ADDRESS || process.env.XDG_RUNTIME_DIR)) return "linux";
  if (process.platform === "win32") return "windows";
  return "file";
}

// No secrets in process arguments, terminal output or inherited command errors.
function invoke(program, args, input) {
  const result = spawnSync(program, args, { input: input ?? "", encoding: "utf8", timeout: 15000 });
  if (result.status !== 0) throw keychainError();
  return result.stdout.trim();
}

function native(store, key, operation, value) {
  if (!/^[a-f0-9]{64}$/.test(key)) throw keychainError();
  if (store === "mac") {
    const args = ["-s", service, "-a", key];
    if (operation === "write") {
      invoke("/usr/bin/security", ["-i"],
        "add-generic-password -U -s " + service + " -a " + key + " -w " + value + "\n");
      if (native(store, key, "read") !== value) throw keychainError();
      return;
    }
    return invoke("/usr/bin/security", operation === "read"
      ? ["find-generic-password", ...args, "-w"] : ["delete-generic-password", ...args]);
  }
  if (store === "linux") {
    const args = ["service", service, "grant", key];
    const verbs = { read: ["lookup"], write: ["store", "--label=Crowdians CLI"], delete: ["clear"] };
    return invoke("/usr/bin/secret-tool", [...verbs[operation], ...args], value);
  }
  if (store === "windows") {
    const cmd = {
      read: "$c=$v.Retrieve($s,$k);$c.RetrievePassword();[Console]::Write($c.Password)",
      write: "$v.Add([Windows.Security.Credentials.PasswordCredential]::new($s,$k,[Console]::In.ReadToEnd()))",
      delete: "$v.Remove($v.Retrieve($s,$k))",
    }[operation];
    return invoke(join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe"),
      ["-NoProfile", "-NonInteractive", "-Command",
       "$ErrorActionPreference='Stop';$v=[Windows.Security.Credentials.PasswordVault,Windows.Security.Credentials,ContentType=WindowsRuntime]::new();$s='" + service + "';$k='" + key + "';" + cmd], value);
  }
  throw keychainError();
}

export function hasCredentials(base) {
  return Object.values(index()).some(row => row.base === base && Date.parse(row.refresh_expires_at) > Date.now());
}

export function chooseRepository(base, repository, { forLogin = false } = {}) {
  const ids = Object.values(index()).filter(row => row.base === base).map(row => row.repository_id);
  if (ids.includes(null)) return null;
  if (repository && ids.includes(uuid(repository))) return uuid(repository);
  // During login a missing or ambiguous legacy slot requires new approval.
  // null is reserved for the account-wide slot.
  if (forLogin && (repository || ids.length !== 1)) return undefined;
  if (ids.length !== 1)
    throw new UserError(ids.length ? "Multiple connections found. Run this command inside your project or sign in again." : `Not signed in to ${base}. Run crowdians login first.`);
  return uuid(ids[0]);
}

export async function locked(base, repository, operation) {
  // One active account per API. Retain legacy repository slots. Serialize login, rotation and revoke
  // on this stable slot even when the grant ID changes.
  const slot = hash(JSON.stringify([base, repository === null ? null : uuid(repository)]));
  const dir = join(home, "auth-" + slot);
  directory(home);
  directory(dir);
  const release = await acquireLock(dir, 200);
  try {
    const row = index()[slot];
    const key = id => hash(slot + uuid(id));
    let current;
    if (row) {
      const tokens = row.store === "file" ? row.tokens :
        JSON.parse(Buffer.from(native(row.store, key(row.grant_id), "read"), "base64").toString());
      current = { ...row, ...tokens };
    }
    const save = async (tokens) => {
      const store = row?.store ?? backend();
      const releaseIndex = await acquireLock(home);
      try {
        const all = index();
        if (tokens) {
          const { access_token, refresh_token, grant_id, expires_in, refresh_expires_at } = tokens;
          if (tokens.repository_id !== repository || !access_token || !refresh_token ||
              !(expires_in > 0) || !Number.isFinite(Date.parse(refresh_expires_at)))
            throw new UserError("Invalid authentication response.");
          const entry = { base, repository_id: repository, grant_id: uuid(grant_id),
            until: Date.now() + expires_in * 1000, refresh_expires_at, store };
          if (repository === null) {
            entry.user_id = uuid(tokens.user_id);
            if (!["account", "selected"].includes(tokens.repository_scope))
              throw new UserError("Check which repositories this account can access.");
            entry.repository_scope = tokens.repository_scope;
          }
          const pair = { access_token, refresh_token };
          if (store === "file") {
            if (!process.getuid || (lstatSync(home).mode & 0o077))
              throw new UserError("Storing credentials in a file requires a private directory with permissions set to 0700.");
            entry.tokens = pair;
          } else {
            native(store, key(grant_id), "write", Buffer.from(JSON.stringify(pair)).toString("base64"));
          }
          all[slot] = entry;
        } else {
          delete all[slot];
        }
        writeJson(file, all);
        if (row && row.store !== "file" && row.grant_id !== tokens?.grant_id)
          native(row.store, key(row.grant_id), "delete");
        return store;
      } finally {
        releaseIndex();
      }
    };
    return await operation(current, save);
  } finally {
    release();
  }
}

// Local metadata only. Never refresh a session or create an account directory.
export function diagnoseAccount(root, repository) {
  const issues = [];
  const report = { homeSource: process.env.CROWDIANS_HOME ? "environment" : "default",
    apiSource: "unknown", authentication: "unchecked", issues };
  if (process.env.CROWDIANS_CLI_TOKEN && !process.env.CROWDIANS_API_URL) {
    issues.push({ code: "API_URL_REQUIRED", action: "Set CROWDIANS_API_URL explicitly when using CROWDIANS_CLI_TOKEN." });
    return report;
  }
  try {
    const { apiUrl, previousApiUrl, changed } = resolveEndpoints(root, { repository });
    report.apiSource = process.env.CROWDIANS_API_URL ? "environment" : previousApiUrl ? "project" : "default";
    const display = value => {
      const url = new URL(value);
      return url.origin + (url.pathname === "/" ? "" : url.pathname === "/api/v1" ? "/api/v1" : "/…");
    };
    report.api = display(apiUrl);
    if (changed) {
      report.savedApi = display(previousApiUrl);
      issues.push({ code: "API_URL_MISMATCH", action: process.env.CROWDIANS_CLI_TOKEN
        ? "Verify the project and token target before setting CROWDIANS_API_URL to the saved API."
        : "Check the project target. Remove the CROWDIANS_API_URL override to use the saved API." });
    } else if (new URL(apiUrl).pathname === "/") {
      issues.push({ code: "CHECK_API_PATH", action: "Check whether CROWDIANS_API_URL needs /api/v1." });
    }
    if (process.env.CROWDIANS_CLI_TOKEN) report.authentication = "external";
    else {
      const rows = existsSync(file) ? Object.values(index()).filter(row =>
        row.base === apiUrl && (!repository || !row.repository_id || row.repository_id === repository)) : [];
      report.authentication = rows.some(row => Date.parse(row.refresh_expires_at) > Date.now())
        ? "available" : rows.length ? "expired" : "missing";
      if (!changed && report.authentication !== "available")
        issues.push({ code: "LOGIN_REQUIRED", action: "Check CROWDIANS_HOME and the API first. Then run crowdians login if needed." });
    }
  } catch {
    issues.push({ code: "CONFIG_UNREADABLE", action: "Check CROWDIANS_HOME permissions and API/Web URL settings." });
  }
  return report;
}
