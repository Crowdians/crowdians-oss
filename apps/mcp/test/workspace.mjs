import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { connect } from "./mcp.test.mjs";

test("both clients submit to the same inbox, register and read back", async (t) => {
  const base = process.env.CROWDIANS_API_URL;
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+\/api\/v1$/);
  const headers = {
    "X-Internal-Auth": process.env.INTERNAL_AUTH_EXCHANGE_SECRET,
    "Content-Type": "application/json",
  };
  const web = async (path, method = "GET", body, etag) => {
    const result = await fetch(base + path, {
      method,
      headers: etag ? { ...headers, "If-Match": etag } : headers,
      body: JSON.stringify(body),
    });
    assert.ok(result.ok, path + " " + result.status);
    return result;
  };
  const login = await web("/auth/login", "POST", {
    provider: "test",
    subject: "test",
    display_name: "owner",
  });
  headers.Cookie = login.headers
    .getSetCookie()
    .map((c) => c.split(";")[0])
    .join("; ");
  const { id } = await (
    await web("/repositories", "POST", { name: "test" })
  ).json();
  const repo = "/repositories/" + id;
  const scopes = ["documents:read", "candidates:submit"];
  const grant = async (client_kind) =>
    (
      await (
        await web(repo + "/grants", "POST", { client_kind, scopes })
      ).json()
    ).token;
  const env = {
    PATH: process.env.PATH,
    CROWDIANS_HOME: process.cwd() + "/queue",
    CROWDIANS_API_URL: base,
    CROWDIANS_CLI_TOKEN: await grant("cli"),
  };
  const cli = (args, input = "") =>
    JSON.parse(
      execFileSync(
        process.execPath,
        [fileURLToPath(new URL("../../cli/cli.mjs", import.meta.url)), ...args],
        { env, input, encoding: "utf8" },
      ),
    );
  cli(["init", id]);
  const local = cli(["save", "local"], "summary");
  cli(["save", "updated", local.id], "summary 2");
  const first = cli(["submit", local.id]);
  assert.deepEqual(cli(["submit", local.id]), first);
  assert.deepEqual(cli(["list"]), []);
  const client = await connect(t, {
    CROWDIANS_REPOSITORY_ID: id,
    CROWDIANS_MCP_TOKEN: await grant("mcp"),
    CROWDIANS_MCP_SCOPES: scopes.join(","),
    CROWDIANS_API_URL: base,
  });
  const tool = async (name, args) => {
    const result = await client.callTool({ name, arguments: args });
    assert.ok(!result.isError, result.content[0].text);
    return JSON.parse(result.content[0].text);
  };
  const { preview_id } = await tool("preview_candidate", {
    title: "mobile",
    markdown: "summary 3",
  });
  const send = () => tool("submit_candidate", { preview_id, approved: true });
  const second = await send();
  assert.deepEqual(await send(), second);
  assert.equal(
    (await (await web(repo + "/candidates")).json()).items.length,
    2,
  );
  assert.equal(
    (await tool("search_documents", { q: "summary" })).items.length,
    0,
  );
  for (const { candidate_id } of [first, second]) {
    const path = "/candidates/" + candidate_id;
    const pending = await web(path);
    const edit = await web(
      path,
      "PATCH",
      { type: "decision" },
      pending.headers.get("etag"),
    );
    await web(path + "/register", "POST", undefined, edit.headers.get("etag"));
    assert.equal(
      (await tool("read_document", { document_id: candidate_id })).document_id,
      candidate_id,
    );
    assert.equal(cli(["read", candidate_id]).document_id, candidate_id);
  }
  assert.equal(cli(["search", "summary"]).items.length, 2);
  assert.equal(
    (await tool("search_documents", { q: "summary" })).items.length,
    2,
  );
});
