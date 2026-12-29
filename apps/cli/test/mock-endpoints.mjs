import { randomUUID } from "node:crypto";
import fs, { appendFileSync, chmodSync, writeFileSync } from "node:fs";
import { syncBuiltinESMExports } from "node:module";
import { join } from "node:path";

const { EXPECTED_API, OWNER, REPO, GRANT, HEAD, SUBMISSION } = process.env;
const account = {
  user_id: OWNER, display_name: "Test", repository_id: null, repository_scope: "account",
  scopes: ["documents:read", "candidates:submit"],
};

function failCredentialWrite() {
  const write = fs.writeFileSync;
  const prefix = join(process.env.CROWDIANS_HOME, "credentials.");
  fs.writeFileSync = (path, ...args) => {
    if (typeof path === "string" && path.startsWith(prefix))
      throw Object.assign(new Error("Disk full"), { code: "ENOSPC", syscall: "write", path });
    return write(path, ...args);
  };
  syncBuiltinESMExports();
}

if (process.argv[2] === "submit") process.stdout.isTTY = true;
if (process.env.INTERACTIVE) process.stdin.isTTY = process.stdout.isTTY = process.stderr.isTTY = true;
let refresh = process.env.REFRESH;
let unsavedRefresh;
globalThis.fetch = async (url, request) => {
  if (!url.startsWith(EXPECTED_API + "/")) throw new Error("Unexpected API endpoint");
  const path = url.slice(EXPECTED_API.length);
  if (path === "/cli/login-code/exchange" && process.env.INTERRUPT_LOGIN)
    throw new TypeError("fetch failed");
  if (path === "/cli/login-code/exchange" || path === "/cli/refresh") {
    refresh = false;
    const tokens = {
      ...account, grant_id: GRANT, access_token: randomUUID(), refresh_token: randomUUID(),
      refresh_expires_at: new Date(Date.now() + 3600000).toISOString(), expires_in: 900,
    };
    if (path === "/cli/login-code/exchange" && process.env.FAIL_LOGIN_WRITE) {
      unsavedRefresh = tokens.refresh_token;
      failCredentialWrite();
    }
    return Response.json(tokens);
  }
  if (!request.headers.Authorization) throw new Error("Missing authorization");
  if (refresh) return new Response(null, { status: 401 });
  if (path === "/cli/me") return Response.json(account);
  if (path === "/cli/revoke") {
    if (process.env.FAIL_LOGIN_WRITE) {
      const unsaved = request.headers.Authorization === "Bearer " + unsavedRefresh;
      appendFileSync(process.env.FAIL_LOGIN_WRITE, unsaved ? "new\n" : "unexpected\n");
    }
    return new Response(null, { status: process.env.FAIL_REVOKE ? 500 : 204 });
  }
  if (path === "/client/repositories") {
    if (process.env.CHANGE_PERMISSIONS) chmodSync(process.env.CROWDIANS_HOME, 0o755);
    return Response.json({ items: [{ id: REPO, name: "Project" }] });
  }
  if (path.startsWith("/repositories/" + REPO + "/search?"))
    return Response.json({ items: [{ title: "Document" }] });
  if (path.startsWith("/documents/")) return Response.json({ title: "Document" });
  if (path.includes("/submissions")) {
    if (process.env.EDIT_FILE) writeFileSync(process.env.EDIT_FILE, "Concurrent edit");
    if (process.env.FAIL_SUBMIT) return new Response(null, { status: Number(process.env.FAIL_SUBMIT) });
  }
  if (path === "/repositories/" + REPO + "/submissions/cli-batch") {
    const body = JSON.parse(request.body);
    return Response.json({ submission_id: body.submission_id, state: "pending",
      candidate_ids: Object.fromEntries(body.candidates.map(c => [c.document_id, c.document_id])) });
  }
  if (path === "/repositories/" + REPO + "/submissions") {
    if (Buffer.byteLength(request.body) > 16_000_000) return new Response(null, { status: 413 });
    const body = JSON.parse(request.body);
    return Response.json({
      submission_id: SUBMISSION, candidate_id: body.document_id, head_id: body.head_id, state: "pending",
    });
  }
  if (path.startsWith("/repositories/" + REPO + "/sync/"))
    return Response.json({ document_id: path.split("/").at(-1), head_id: HEAD, state: HEAD === "missing" ? "missing" : process.env.SYNC_STATE ?? "pending" });
  throw new Error("Unexpected request");
};
