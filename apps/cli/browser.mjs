import { spawnSync } from "node:child_process";
import { UserError } from "./api.mjs";

export function verificationAddress(uri) {
  const url = new URL(uri);
  const local = ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      !(url.protocol === "https:" || (local && url.protocol === "http:")))
    throw new UserError("Invalid approval URL.");
  return url;
}

export function approvalAddress(device) {
  const base = verificationAddress(device.verification_uri).href;
  if (!/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/.test(device.user_code))
    throw new UserError("Invalid approval URL or verification code.");
  // Older clients use the complete link. Keep checking it, but never open or print it.
  if (device.verification_uri_complete &&
      new URL(device.verification_uri_complete).href !== base + "#user_code=" + device.user_code)
    throw new UserError("The approval URL does not match the verification code or base URL.");
  // A fresh device login must supersede any outstanding request in the same tab.
  return base + "#device";
}

export function remoteSession(env = process.env) {
  return Boolean(env.SSH_CONNECTION || env.SSH_CLIENT || env.SSH_TTY);
}

export function openBrowser(url, {
  noBrowser = false, platform = process.platform, env = process.env, run = spawnSync,
} = {}) {
  if (!url || noBrowser || remoteSession(env) ||
      (env.CI && !["false", "0"].includes(env.CI.toLowerCase()))) return false;
  const options = { stdio: "ignore", timeout: 5000, windowsHide: true };
  try {
    if (platform === "darwin") return run("/usr/bin/open", [url], options).status === 0;
    if (platform === "linux") return run("xdg-open", [url], options).status === 0;
    if (platform === "win32") {
      // Keep the URL out of the command string, disable delayed expansion.
      return run("cmd.exe", ["/d", "/v:off", "/c", 'start "" "%CROWDIANS_APPROVAL_URL%"'], {
        ...options, windowsVerbatimArguments: true,
        env: { ...env, CROWDIANS_APPROVAL_URL: url },
      }).status === 0;
    }
  } catch {
    return false;
  }
  return false;
}

export function waiting(stream = process.stderr) {
  const message = "Waiting for approval";
  if (!stream.isTTY) {
    stream.write(message + "\n");
    return () => {};
  }
  const frames = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
  let i = 0;
  const render = () => stream.write("\r" + frames[i++ % frames.length] + " " + message);
  render();
  const timer = setInterval(render, 100);
  return () => {
    clearInterval(timer);
    stream.write("\r\x1b[2K");
  };
}
