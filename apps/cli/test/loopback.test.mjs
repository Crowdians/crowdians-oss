import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { Server } from "node:http";
import { test } from "node:test";
import { loopbackLogin } from "../loopback.mjs";

const base = "https://example.org/cli/authorize";
const start = (seconds = 60) => Response.json({
  request_id: randomUUID(), verification_uri: base, expires_in: seconds,
});

test("only a listener restriction requests device fallback", async t => {
  t.mock.method(Server.prototype, "listen", function () {
    this.emit("error", Object.assign(new Error(), { code: "EPERM" }));
  });
  assert.equal(await loopbackLogin(null, assert.fail, assert.fail), null);
});

test("missing endpoint and rate limit give actionable errors", async () => {
  for (const [status, message] of [[404, /server version/], [429, /Try again later/]]) {
    await assert.rejects(loopbackLogin(null, () => new Response(null, { status }), assert.fail), message);
  }
});

for (const failure of ["exchange", "storage"]) {
  test(failure + " failure redirects away from the sensitive callback", async () => {
    let callback;
    let browser;
    const request = (path, body) => {
      if (path === "start") {
        const code = randomBytes(32).toString("base64url");
        callback = "http://127.0.0.1:" + body.port + "/callback?state=" + body.state + "&code=" + code;
        return start();
      }
      return Response.json({}, { status: failure === "exchange" ? 400 : 200 });
    };
    const launch = () => {
      browser = fetch(callback, { redirect: "manual" });
      return true;
    };
    const save = () => { throw new Error("storage failed"); };
    await assert.rejects(loopbackLogin(null, request, save, launch),
      failure === "exchange" ? /Could not verify/ : /storage failed/);
    const response = await browser;
    assert.equal(response.status, 303);
    assert.equal(response.headers.get("location"), base + "#result=failed");
  });
}

test("delayed hint uses the original approval link and expiry stops the listener", async t => {
  let opened;
  let hinted = false;
  t.mock.method(console, "error", (_, url) => { hinted = url === opened; });
  const launch = url => { opened = url; return true; };
  await assert.rejects(loopbackLogin(null, () => start(10.1), assert.fail, launch), /expired/);
  assert.ok(hinted);
});
