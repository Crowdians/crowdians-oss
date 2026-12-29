import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { createApp } from "../server.mjs";

test("remote gateway classifies failures without logging request data", async t => {
  const server = createApp({
    MCP_SERVER_URL: "https://mcp.example.com/mcp",
    CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
    MCP_GATEWAY_SECRET: randomUUID(), MCP_CADDY_PROXY: "1",
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const request = globalThis.fetch;
  const logs = [];
  t.mock.method(console, "error", line => logs.push(JSON.parse(line)));
  let upstream;
  t.mock.method(globalThis, "fetch", async () => {
    if (upstream instanceof Error) throw upstream;
    return new Response("private-marker", { status: upstream });
  });
  const headers = {
    "Content-Type": "application/json", Authorization: "Bearer " + "a".repeat(64),
    "X-Request-Id": randomUUID(),
  };
  const send = body => request("http://127.0.0.1:" + server.address().port + "/mcp?q=private-marker",
    { method: "POST", headers, body });
  assert.equal((await send("{private-marker")).status, 400);
  assert.equal(logs[0].error_type, "invalid_request");
  assert.equal((await send(JSON.stringify("x".repeat(110000)))).status, 413);
  for (const [result, status, reason] of [
    [500, 502, "upstream_error"], [503, 503, "upstream_error"],
    [429, 429, "upstream_error"], [200, 502, "invalid_response"],
    [new DOMException("private-marker", "TimeoutError"), 504, "upstream_timeout"],
    [new TypeError("private-marker"), 502, "upstream_unreachable"],
  ]) {
    upstream = result;
    assert.equal((await send("{}")).status, status);
    const log = logs.at(-1);
    assert.equal(log.error_type, reason);
    assert.equal(log.request_id, headers["X-Request-Id"]);
    assert.equal(log.path, "/mcp");
    assert.equal(log.method, "POST");
    assert.equal(log.upstream, "/mcp/context");
    assert.equal(log.upstream_status, typeof result === "number" ? result : undefined);
  }
  for (upstream of [401, 403]) {
    const res = await send("{}");
    assert.equal(res.status, 401);
    assert.ok(res.headers.has("www-authenticate"));
  }
  upstream = 500;
  const oauth = await request("http://127.0.0.1:" + server.address().port + "/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Caddy-MCP-IP": "192.0.2.1" },
    body: "client_id=private-marker",
  });
  assert.equal(oauth.status, 502);
  assert.equal(logs.at(-1).error_type, "upstream_error");
  assert.equal(logs.at(-1).upstream_status, 500);
  assert.equal(logs.at(-1).path, "/oauth/token");
  assert.doesNotMatch(JSON.stringify(logs), /private-marker|Bearer|a{64}/);
});

test("gateway timing includes the wait for a malformed JSON body", async t => {
  const server = createApp({
    MCP_SERVER_URL: "https://mcp.example.com/mcp",
    CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
    MCP_GATEWAY_SECRET: randomUUID(),
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const logs = [];
  t.mock.method(console, "error", line => logs.push(JSON.parse(line)));
  const received = once(server, "request");
  const response = await fetch("http://127.0.0.1:" + server.address().port + "/mcp", {
    method: "POST", headers: { "Content-Type": "application/json" }, duplex: "half",
    body: (async function* () {
      yield "{";
      await received;
      await new Promise(resolve => setTimeout(resolve, 50));
      yield "!";
    })(),
  });
  assert.equal(response.status, 400);
  assert.equal(logs[0].error_type, "invalid_request");
  assert.ok(logs[0].duration_ms >= 40);
});
