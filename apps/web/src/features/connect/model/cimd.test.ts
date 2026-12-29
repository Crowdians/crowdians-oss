import { expect, it } from "vitest";
import { initialScopes, mcpCallback, type ClientRequest } from "./consent";

it("limits a CIMD response to the exact HTTPS callback shown for this request", () => {
  const client: ClientRequest["client"] = {
    kind: "mcp", name: "bot.example", id: "https://bot.example/client.json",
    identity: { key: null, name: "bot.example" },
    callbackHost: "bot.example", callbackUri: "https://bot.example/return",
    defaultScopes: ["documents:read", "candidates:submit"],
  };
  expect(initialScopes({ client, scopes: ["documents:read", "candidates:submit"] })).toEqual(["documents:read", "candidates:submit"]);
  const approved = client.callbackUri + "?code=test&state=test&iss=https://server.example";
  expect(mcpCallback(approved, client, "approve")).toBe(approved);
  const denied = approved.replace("code=test", "error=access_denied");
  expect(mcpCallback(denied, client, "deny")).toBe(denied);
  for (const bad of [approved.replace("return", "other"), approved.replace("https:", "http:"),
    approved.replace("bot.", "evil."), approved + "#fragment", denied]) {
    expect(() => mcpCallback(bad, client, "approve")).toThrow();
  }
  expect(() => mcpCallback(approved, { ...client, callbackUri: undefined }, "approve")).toThrow();
});

it("pins loopback ports and rejects cross-origin and normalized paths even at lookup", () => {
  function check(base: string) {
    const client = { kind: "mcp", name: "bot.example", id: "https://bot.example/app",
      identity: { key: null, name: "bot.example" }, callbackHost: new URL(base).hostname, callbackUri: base };
    return mcpCallback(base + "?state=test&code=test&iss=test", client, "approve");
  }
  expect(check("http://127.0.0.1:65535/return")).toContain("/return?");
  for (const bad of ["https://other.example/path", "https://bot.example/", "https://bot.example/a/../return",
    "http://localhost:8080/return", "http://127.0.0.1:0/return", "http://127.0.0.1:65536/return"]) {
    expect(() => check(bad)).toThrow();
  }
});
