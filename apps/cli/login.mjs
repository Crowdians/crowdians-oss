import { setTimeout as sleep } from "node:timers/promises";
import { UserError } from "./api.mjs";
import { approvalAddress, openBrowser, remoteSession, waiting } from "./browser.mjs";
import { loopbackLogin } from "./loopback.mjs";
import { chooseRepository, locked } from "./credentials.mjs";

const manual = () => process.env.CROWDIANS_CLI_TOKEN;
export class LoginRequired extends UserError {}
const reauthenticate = () => new LoginRequired("Your session expired or was revoked. Run crowdians login.");

function request(apiUrl, path, body, token) {
  return fetch(apiUrl + "/cli/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      ...(token ? { Authorization: "Bearer " + token } : {}),
      ...(body ? { "Content-Type": "application/json" } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
}

async function revoke(apiUrl, token) {
  const response = await request(apiUrl, "revoke", {}, token);
  if (response.status !== 204) throw new UserError("Could not revoke access.");
}

async function login(apiUrl, { noBrowser, code, target, device }) {
  if (manual()) throw new UserError("CROWDIANS_CLI_TOKEN takes precedence. Unset it before signing in on this device.");
  if (code !== undefined) return saveLogin(apiUrl, await exchangeCode(apiUrl, code));
  if (!device && !noBrowser && !remoteSession()) {
    const result = await loopbackLogin(target,
      (path, body) => request(apiUrl, "loopback/" + path, body),
      tokens => saveLogin(apiUrl, tokens));
    if (result) return result;
    console.error("Local callback unavailable. Using a device code.");
  }
  return saveLogin(apiUrl, await deviceLogin(apiUrl, noBrowser, target));
}

async function exchangeCode(apiUrl, code) {
  const invalid = "Invalid sign-in code. Run crowdians login.";
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) throw new UserError(invalid);
  const response = await request(apiUrl, "login-code/exchange", { code });
  if (response.status === 429) throw new UserError("Too many sign-in attempts. Try again later.");
  const data = await response.json().catch(() => null);
  if (response.ok && data) return data;
  const messages = new Map([
    ["invalid_code", invalid],
    ["expired_code", "This sign-in code expired. Run crowdians login."],
    ["used_code", "This sign-in code has already been used. Run crowdians login."],
    ["replaced_code", "This sign-in code was replaced. Run crowdians login."],
    ["access_denied", "Your repository access changed. Run crowdians login."],
  ]);
  throw new UserError(messages.get(data?.error?.code) ?? "Could not exchange the sign-in code. Check the CLI and server versions.");
}

async function deviceLogin(apiUrl, noBrowser, target) {
  const started = await request(apiUrl, "device/code", { repository_scope: "account", target_repository_id: target });
  if (!started.ok) throw new UserError("Could not get a device code (HTTP " + started.status + ")");
  const device = await started.json();
  const url = approvalAddress(device);
  const end = Date.now() + device.expires_in * 1000;
  console.error("Verification code  %s", device.user_code);
  console.error("Approval URL  %s", url);
  console.error("Enter this code in your browser, then review the account and permissions before approving.");
  console.error();
  openBrowser(url, { noBrowser });
  const stop = waiting();
  try {
    return await poll(apiUrl, device, end);
  } finally {
    stop();
  }
}

async function saveLogin(apiUrl, data) {
  const id = null;
  try {
    const storage = await locked(apiUrl, id, async (old, save) => {
      const store = await save(data);
      if (old && old.grant_id !== data.grant_id)
        await revoke(apiUrl, old.refresh_token).catch(() => console.error("Revoke the previous connection in your web settings."));
      return store;
    });
    const summary = await identity(apiUrl, id).catch(() => {
      console.error("Sign-in approved. Run crowdians whoami to check your account details.");
      return { user_id: data.user_id, repository_scope: data.repository_scope };
    });
    return { ...summary, repository_id: id, scopes: data.scopes, expires_at: data.refresh_expires_at, storage };
  } catch (error) {
    await revoke(apiUrl, data.refresh_token).catch(() => console.error("Revoke the unsaved connection in your web settings."));
    throw error;
  }
}

async function poll(apiUrl, device, end) {
  let interval = Math.max(2, device.interval);
  while (Date.now() + interval * 1000 < end) {
    await sleep(interval * 1000);
    const response = await request(apiUrl, "device/token", { device_code: device.device_code });
    const data = await response.json();
    if (response.ok) return data;
    const reason = data.error?.code;
    if (reason === "authorization_pending") continue;
    if (reason === "slow_down") {
      interval = Math.max(interval + 5, Number(response.headers.get("Retry-After")) || 0);
      continue;
    }
    if (reason === "access_denied") throw new UserError("Sign-in denied.");
    if (reason === "expired_token") break;
    throw new UserError("Could not check device approval (HTTP " + response.status + ")");
  }
  throw new UserError("The verification code expired. Run crowdians login again.");
}

async function access(apiUrl, repository, rejected, owner) {
  return locked(apiUrl, repository, async (row, save) => {
    if (!row) throw reauthenticate();
    if (owner && row.user_id && owner !== row.user_id)
      throw new UserError("Sign in with the account that linked this project. Run crowdians login --reauthorize.");
    if (Date.parse(row.refresh_expires_at) <= Date.now()) {
      await save(null);
      throw reauthenticate();
    }
    if (row.until > Date.now() + 60000 && rejected !== row.access_token)
      return row.access_token;
    const response = await request(apiUrl, "refresh", { refresh_token: row.refresh_token });
    if (response.status === 401) {
      await save(null);
      throw reauthenticate();
    }
    if (!response.ok) throw new UserError("Could not refresh your session (HTTP " + response.status + ")");
    const tokens = await response.json();
    if (tokens.grant_id !== row.grant_id || tokens.repository_id !== repository ||
        (repository === null && (tokens.user_id !== row.user_id || tokens.repository_scope !== row.repository_scope)))
      throw new UserError("The refreshed session does not match the original session.");
    await save(tokens);
    return tokens.access_token;
  });
}

export function authenticated(apiUrl, repository, owner) {
  return async send => {
    if (manual()) return send(manual());
    const slot = chooseRepository(apiUrl, repository);
    if (slot && repository && slot !== repository) throw new UserError("The repository does not match the one authorized for this session.");
    const token = await access(apiUrl, slot, null, owner);
    const response = await send(token);
    if (response.status !== 401) return response;
    await response.body?.cancel();
    return send(await access(apiUrl, slot, token, owner));
  };
}

export async function identity(apiUrl, repository) {
  const response = await authenticated(apiUrl, repository)(token => request(apiUrl, "me", null, token));
  if (!response.ok) throw new UserError("Could not verify your account (HTTP " + response.status + ")");
  const { grant_id, user_id, display_name, repository_id, repository_name, repository_scope, scopes, expires_at, renewable } = await response.json();
  if (repository && repository_id && repository !== repository_id) throw new UserError("The repository does not match the one authorized for this session.");
  return { connection: grant_id?.slice(0, 8), user_id, display_name, repository_id, repository_name, repository_scope, scopes, expires_at, renewable,
    source: manual() ? "environment" : "device" };
}

export async function authCommand(apiUrl, command, repository, options = {}) {
  if (command === "login") return login(apiUrl, options);
  const id = manual() ? undefined : chooseRepository(apiUrl, repository);
  if (command === "whoami") return identity(apiUrl, id);
  if (manual()) {
    const { connection } = await identity(apiUrl, id);
    try {
      await revoke(apiUrl, manual());
    } catch {
      throw new UserError(`Could not revoke connection ${connection} at ${apiUrl}. Check your web settings.`);
    }
    return { api_url: apiUrl, connection, revoked: true, message: "Unset CROWDIANS_CLI_TOKEN in your environment." };
  }
  return locked(apiUrl, id, async (row, save) => {
    if (!row) throw new UserError(`Not signed in to ${apiUrl}.`);
    try {
      await revoke(apiUrl, row.refresh_token);
    } catch {
      throw new UserError(`Signed out locally. Revoke connection ${row.grant_id.slice(0, 8)} at ${apiUrl} in your web settings.`);
    } finally {
      await save(null);
    }
    return { api_url: apiUrl, connection: row.grant_id.slice(0, 8), repository_id: id, revoked: true };
  });
}
