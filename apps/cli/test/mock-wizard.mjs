import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { PassThrough } from "node:stream";
import { locked } from "../credentials.mjs";

for (const id of JSON.parse(process.env.LEGACY_REPOSITORIES ?? "[]")) {
  await locked(process.env.CROWDIANS_API_URL, id, (_, save) => save({
    repository_id: id, grant_id: randomUUID(), access_token: randomUUID(), refresh_token: randomUUID(),
    refresh_expires_at: new Date(Date.now() + 3600000).toISOString(), expires_in: 900,
  }));
}

const keys = JSON.parse(process.env.KEYS);
const input = new PassThrough();
Object.defineProperty(process, "stdin", { value: input });
input.isTTY = process.stdout.isTTY = process.stderr.isTTY = true;
input.setRawMode = enabled => {
  if (!enabled) return;
  const next = keys.shift();
  if (next === undefined) throw new Error("Unexpected prompt");
  setImmediate(() => {
    if (process.env.SAVE_DURING_SELECTION) {
      execFileSync(process.execPath, [process.argv[1], "save", process.env.SAVE_DURING_SELECTION], {
        input: "Saved while choosing hooks",
      });
    }
    setTimeout(() => input.write(next), 75);
  });
};

const account = {
  user_id: process.env.OWNER, display_name: "Test", repository_id: null,
  repository_scope: "account", scopes: ["documents:read", "repositories:create"],
};
globalThis.fetch = async url => {
  if (url.endsWith("/cli/device/code")) return Response.json({
    verification_uri: "https://example.org/approve", user_code: "AAAA-BBBB",
    verification_uri_complete: "https://example.org/approve#user_code=AAAA-BBBB",
    device_code: randomUUID(), interval: 2, expires_in: 60,
  });
  if (url.endsWith("/cli/device/token")) return Response.json({
    ...account, grant_id: randomUUID(), access_token: randomUUID(), refresh_token: randomUUID(),
    refresh_expires_at: new Date(Date.now() + 3600000).toISOString(), expires_in: 900,
  });
  if (process.env.REVOKED && (url.endsWith("/cli/me") || url.endsWith("/cli/refresh")))
    return new Response(null, { status: 401 });
  if (url.endsWith("/cli/me")) return Response.json(account);
  if (url.endsWith("/client/repositories") && process.env.REPOSITORIES_UNAVAILABLE)
    return new Response(null, { status: 503 });
  if (url.endsWith("/client/repositories"))
    return Response.json({ items: [{ id: process.env.REPO, name: "Test project" }] });
  throw new Error("Unexpected request");
};
