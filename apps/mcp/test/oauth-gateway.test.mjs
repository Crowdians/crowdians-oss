import { test } from "node:test";
import assert from "node:assert/strict";
import { randomUUID, createHmac } from "node:crypto";
import { once } from "node:events";
import { createApp } from "../server.mjs";

for (const proxy of [false, true]) {
  test("OAuth gateway authenticates " + (proxy ? "Caddy source IP" : "socket IP"), async t => {
    const key = randomUUID();
    const server = createApp({
      MCP_SERVER_URL: "https://mcp.example.com/mcp",
      CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
      MCP_GATEWAY_SECRET: key, MCP_CADDY_PROXY: proxy ? "1" : "0",
    }).listen(0, "127.0.0.1");
    t.after(() => server.close());
    await once(server, "listening");
    const original = globalThis.fetch;
    const path = "/oauth/authorize?redirect_uri=https%3A%2F%2Fexample.com%2Freturn";
    const ips = [];
    t.mock.method(globalThis, "fetch", async (url, { headers, method, body }) => {
      const ip = headers["X-MCP-IP"];
      ips.push(ip);
      const target = url.pathname + url.search;
      const message = ["crowdians:mcp:oauth-ip:v1", headers["X-MCP-Time"], ip, method, target].join("\n");
      assert.ok(createHmac("sha256", key).update(message).digest("hex") === headers["X-MCP-Signature"]);
      if (method === "POST") {
        assert.ok(["/oauth/device/authorize", "/oauth/token"].includes(target));
        assert.equal(body.toString(), "client_id=crowdians-pickle");
        return Response.json({ error: "slow_down" }, { status: 400, headers: { "Retry-After": "10" } });
      }
      assert.equal(target, path);
      return Response.json({});
    });
    const addresses = ["192.0.2.1", "192.0.2.2"];
    for (const address of addresses) {
      const res = await original("http://127.0.0.1:" + server.address().port + path, {
        headers: { "X-Caddy-MCP-IP": address, "X-MCP-IP": "192.0.2.99", "X-MCP-Signature": "invalid" },
      });
      assert.equal(res.status, 200);
    }
    assert.deepEqual(ips, proxy ? addresses : ["127.0.0.1", "127.0.0.1"]);
    for (const endpoint of ["/oauth/device/authorize", "/oauth/token"]) {
      const response = await original("http://127.0.0.1:" + server.address().port + endpoint, {
        method: "POST",
        headers: { "X-Caddy-MCP-IP": addresses[0], "X-MCP-IP": "192.0.2.99" },
        body: new URLSearchParams({ client_id: "crowdians-pickle" }),
      });
      assert.equal(response.status, 400);
      assert.equal(ips.at(-1), proxy ? addresses[0] : "127.0.0.1");
      assert.equal(response.headers.get("cache-control"), "no-store");
      assert.equal(response.headers.get("retry-after"), "10");
    }
  });
}

test("stale recording tools return refresh guidance without forwarding a submission", async t => {
  const server = createApp({
    MCP_SERVER_URL: "https://mcp.example.com/mcp",
    CROWDIANS_API_URL: "http://127.0.0.1:8000/api/v1",
    MCP_GATEWAY_SECRET: randomUUID(),
  }).listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const request = globalThis.fetch;
  let quick;
  t.mock.method(globalThis, "fetch", async url => {
    assert.ok(String(url).endsWith("/mcp/context"));
    return Response.json({ scopes: ["candidates:submit"], quick_record_repository_id: quick });
  });
  for (const name of ["record_conversation", "submit_candidates", "preview_candidate"]) {
    quick = name === "record_conversation" ? null : randomUUID();
    const response = await request("http://127.0.0.1:" + server.address().port + "/mcp", {
      method: "POST",
      headers: { Authorization: "Bearer " + "a".repeat(64), "Content-Type": "application/json", Accept: "application/json, text/event-stream" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 7, method: "tools/call", params: { name, arguments: {} } }),
    });
    const reply = await response.json();
    assert.equal(reply.id, 7);
    assert.equal(reply.error.code, -32602);
    assert.match(reply.error.message, /새로고침/);
  }
});
