import { createHash, randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { UserError, uuid } from "./api.mjs";
import { openBrowser, verificationAddress, waiting } from "./browser.mjs";

const random = () => randomBytes(32).toString("base64url");

function callback(req, host, state) {
  if (req.method !== "GET" || req.headers.host !== host || !req.url.startsWith("/callback?"))
    return null;
  const params = new URLSearchParams(req.url.slice("/callback?".length));
  if (params.size !== 2 || params.get("state") !== state) return null;
  if (params.get("error") === "access_denied") return { denied: true };
  const code = params.get("code");
  return /^[A-Za-z0-9_-]{43}$/.test(code) ? { code } : null;
}

function listen(server) {
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      server.off("error", reject);
      resolve(server.address().port);
    });
  });
}

async function receive(server, host, state, url, seconds, launch) {
  const showLink = () => console.error("Open on this computer  %s", url);
  const opened = launch(url);
  if (!opened) showLink();
  let stop = waiting();
  const hint = opened && setTimeout(() => {
    stop();
    showLink();
    stop = waiting();
  }, 10000);
  let timeout;
  try {
    return await new Promise((resolve, reject) => {
      timeout = setTimeout(() => reject(new UserError("Sign-in expired. Run crowdians login again.")), seconds * 1000);
      server.once("error", reject);
      let decided = false;
      server.on("request", (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        res.setHeader("Referrer-Policy", "no-referrer");
        res.setHeader("Connection", "close");
        const result = callback(req, host, state);
        if (!result || decided) return res.writeHead(400).end();
        decided = true;
        clearTimeout(hint);
        resolve({ ...result, res });
      });
    });
  } finally {
    clearTimeout(timeout);
    clearTimeout(hint);
    stop();
  }
}

export async function loopbackLogin(target, request, save, launch = openBrowser) {
  const server = createServer({ headersTimeout: 10000, requestTimeout: 15000 });
  let port;
  try {
    port = await listen(server);
  } catch (error) {
    if (["EACCES", "EPERM", "EADDRINUSE", "EADDRNOTAVAIL", "EAFNOSUPPORT"].includes(error.code))
      return null;
    throw error;
  }
  const host = "127.0.0.1:" + port;
  const state = random();
  const verifier = random();
  try {
    const start = await request("start", {
      port, state, target_repository_id: target,
      code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    });
    if (start.status === 404) throw new UserError("Browser sign-in unavailable. Check the API URL and server version.");
    if (start.status === 429) throw new UserError("Too many sign-in attempts. Try again later.");
    if (!start.ok) throw new UserError("Could not start browser sign-in (HTTP " + start.status + ").");
    const data = await start.json();
    const base = verificationAddress(data.verification_uri).href;
    const url = base + "#request_id=" + uuid(data.request_id);
    const { res, denied, code } = await receive(server, host, state, url, data.expires_in, launch);
    const finish = result => res.writeHead(303, { Location: base + "#result=" + result }).end();
    if (denied) {
      finish("denied");
      throw new UserError("Sign-in denied.");
    }
    try {
      const response = await request("token", {
        code, code_verifier: verifier, redirect_uri: "http://" + host + "/callback",
      });
      if (!response.ok) throw new UserError("Could not verify browser sign-in (HTTP " + response.status + ").");
      const summary = await save(await response.json());
      finish("success");
      return summary;
    } catch (error) {
      finish("failed");
      throw error;
    }
  } finally {
    server.close();
    server.closeAllConnections();
  }
}
