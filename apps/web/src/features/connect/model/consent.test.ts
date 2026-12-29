import { describe, expect, it } from "vitest";
import { mcpIdentity } from "@/lib/mcp-identity";
import { loginPath, sessionPath, withApprovalReturn } from "@/lib/session-path";
import { canApprove, coversRepository, initialScopes, loopbackCallback, mcpCallback, readMcpDeviceEntry, type ClientRequest } from "./consent";

const request: ClientRequest = {
  requestId: "00000000-0000-4000-8000-000000000001", repositoryScope: "account", repositoryId: null, targetRepositoryId: null, expiresAt: "",
  scopes: ["documents:read", "candidates:submit"], client: { kind: "mcp", id: "crowdians-claude", name: "Claude", callbackHost: "claude.ai", identity: { key: "claude", name: "Claude" } },
};

describe("MCP consent", () => {
  it("resumes a device code in the same tab without forwarding it through login", () => {
    const path = "/mcp/device";
    const entry = readMcpDeviceEntry("#user_code=abcd2345", null);
    expect(entry).toEqual({ kind: "mcp-device", code: "ABCD-2345" });
    expect(readMcpDeviceEntry("", entry.code!)).toEqual(entry);
    expect(loginPath(path)).toBe("/login?next=%2Fmcp%2Fdevice");
    expect(withApprovalReturn("/onboarding/profile", path)).toBe("/onboarding/profile?next=%2Fmcp%2Fdevice");
    for (const fragment of ["#result=success", "#request_id=" + request.requestId, "#user_code=bad", "#user_code=ABCD2345&user_code=EFGH6789"]) {
      expect(readMcpDeviceEntry(fragment, entry.code!).code).toBeUndefined();
    }
    expect(sessionPath(path + "?user_code=ABCD2345")).toBe("/home");
  });
  it("includes exactly the requested base permissions for every client", () => {
    for (const client of [request.client, { kind: "cli", name: "CLI" }, { kind: "mcp", name: "Other" }]) {
      const input = { ...request, client };
      expect(initialScopes(input)).toEqual(request.scopes);
      expect(initialScopes({ ...input, scopes: ["candidates:submit"] })).toEqual(["candidates:submit"]);
      expect(initialScopes({ ...input, scopes: ["documents:read"] })).toEqual(["documents:read"]);
      expect(initialScopes({ ...input, scopes: ["repositories:create"] })).toEqual([]);
    }
  });
  it("intersects server defaults with requested base permissions, including empty defaults", () => {
    const client = { ...request.client, defaultScopes: ["documents:read" as const] };
    expect(initialScopes({ ...request, client })).toEqual(["documents:read"]);
    expect(initialScopes({ scopes: ["candidates:submit"], client })).toEqual([]);
    expect(initialScopes({ ...request, client: { ...client, defaultScopes: [] } })).toEqual([]);
  });
  it("preserves only a valid authorization path across login and signup", () => {
    const path = "/mcp/authorize?request_id=" + request.requestId;
    expect(loginPath(path)).toEqual(withApprovalReturn("/login", path));
    expect(sessionPath(path)).toBe(path);
    for (const unsafe of [path + "&next=/home", "/mcp/authorize?request_id=bad", "//example.com" + path]) {
      expect(sessionPath(unsafe)).toBe("/home");
    }
  });
  it("pins each callback to its verified request and outcome", () => {
    const url = "https://claude.ai/api/mcp/auth_callback";
    const deny = "?state=fixture&iss=issuer&error=access_denied";
    expect(mcpCallback(url + deny, request.client, "deny")).toBe(url + deny);
    for (const invalid of [url + "/", url + "/extra", url + "/../auth_callback", "https://user@claude.ai/api/mcp/auth_callback", "https://example.com/"]) {
      expect(() => mcpCallback(invalid + deny, request.client, "deny")).toThrow();
    }
    expect(() => mcpCallback(url + deny + "#fragment", request.client, "deny")).toThrow();
    expect(() => mcpCallback(url + deny, request.client, "approve")).toThrow();
    expect(() => mcpCallback(url + deny, { ...request.client, identity: undefined }, "deny")).toThrow();
  });
  it.each(["muse.ai", "agent.meta.ai"])("returns Muse only to its requested HTTPS callback at %s", host => {
    const uri = "https://" + host + "/api/hatch/oauth/callback";
    const client = { kind: "mcp", name: "Muse", id: "crowdians-muse", identity: mcpIdentity("Muse", true, "muse"), callbackHost: host, callbackUri: uri };
    const approved = uri + "?state=fixture&iss=issuer&code=test";
    const denied = uri + "?state=fixture&iss=issuer&error=access_denied";
    expect(mcpCallback(approved, client, "approve")).toBe(approved);
    expect(mcpCallback(denied, client, "deny")).toBe(denied);
    expect(() => mcpCallback(approved, { ...client, id: "crowdians-muse-code" }, "approve")).toThrow();
    expect(() => mcpCallback(approved, { ...client, callbackUri: uri + "/" }, "approve")).toThrow();
    for (const other of [uri + "/", "http://127.0.0.1:53001/callback", uri.replace(host, host + ".example.org")]) {
      const changed = { ...client, callbackHost: new URL(other).hostname, callbackUri: other };
      expect(() => mcpCallback(approved.replace(uri, other), changed, "approve")).toThrow();
    }
  });
  it("accepts only a valid Codex loopback port and path", () => {
    const client = { ...request.client, identity: { key: "codex" as const, name: "Codex" }, callbackHost: "127.0.0.1", id: "https://chatgpt.com/oauth/codex/client.json" };
    const url = (port: string) => "http://127.0.0.1" + port + "/callback?state=fixture&iss=issuer&code=test";
    for (const port of ["", ":1", ":65535"]) expect(mcpCallback(url(port), client, "approve")).toBe(url(port));
    for (const port of [":0", ":65536", ":080", "@example.com"]) expect(() => mcpCallback(url(port), client, "approve")).toThrow();
    expect(initialScopes({ ...request, client })).toEqual(request.scopes);
  });
});

describe("CLI loopback callback", () => {
  const base = "http://127.0.0.1:51234/callback";
  it("returns the server response unchanged only when it matches the decision", () => {
    const approved = base + "?state=fixture&code=fixture";
    const denied = base + "?state=fixture&error=access_denied";
    expect(loopbackCallback(approved, "approve")).toBe(approved);
    expect(loopbackCallback(denied, "deny")).toBe(denied);
    expect(() => loopbackCallback(denied, "approve")).toThrow();
    expect(() => loopbackCallback(approved, "deny")).toThrow();
  });
  it.each([
    "https://127.0.0.1:51234/callback", "http://localhost:51234/callback", "http://127.0.0.1/callback", "http://127.0.0.1:80/callback",
    "http://127.0.0.1:65536/callback", "http://127.0.0.1:051234/callback", "http://127.0.0.1:51234@evil.example/callback",
    "http://user@127.0.0.1:51234/callback", "http://127.0.0.1:51234/callback/", "http://127.0.0.1:51234/x/../callback", "javascript:alert(1)//",
  ])("rejects another destination (%s)", target => {
    expect(() => loopbackCallback(target + "?state=fixture&code=fixture", "approve")).toThrow();
  });
  it.each(["?code=fixture", "?state=&code=fixture", "?state=fixture&code=", "?state=fixture&code=fixture&iss=x", "?state=fixture&code=fixture#x", "?state=a b&code=fixture"])("rejects unexpected parameters (%s)", query => {
    expect(() => loopbackCallback(base + query, "approve")).toThrow();
  });
});

describe("repository access", () => {
  it("keeps creation opt-in for both clients, even if offered as a default", () => {
    const scopes = [...request.scopes, "repositories:create" as const];
    for (const client of [request.client, { kind: "cli", name: "CLI" }]) {
      expect(initialScopes({ ...request, scopes, client: { ...client, defaultScopes: scopes } }))
        .not.toContain("repositories:create");
    }
  });

  it("allows account access with no repositories but rejects create alone", () => {
    const account = { repository_scope: "account" as const };
    expect(canApprove(account, ["documents:read"])).toBe(true);
    expect(canApprove(account, ["repositories:create"])).toBe(false);
    expect(canApprove(account, ["repositories:create", "candidates:submit"])).toBe(true);
  });

  it("requires the target repository only when a repository flow limits access", () => {
    const selected = (...ids: string[]) => ({ repository_scope: "selected" as const, repository_ids: ids });
    expect(coversRepository(selected("target", "other"), "target")).toBe(true);
    expect(coversRepository(selected("other"), "target")).toBe(false);
    expect(coversRepository(selected(), "target")).toBe(false);
    expect(coversRepository({ repository_scope: "account" }, "target")).toBe(true);
    expect(coversRepository(selected("other"))).toBe(true);
  });

  it("requires explicit targets and disallows creation for restricted grants", () => {
    const selected = { repository_scope: "selected" as const, repository_ids: ["a", "b"] };
    expect(canApprove(selected, request.scopes)).toBe(true);
    for (const ids of [[], ["a", "a"]]) {
      expect(canApprove({ ...selected, repository_ids: ids }, request.scopes)).toBe(false);
    }
    for (const access of [selected, { repository_scope: "repository" as const, repository_id: "a" }]) {
      expect(canApprove(access, ["documents:read", "repositories:create"])).toBe(false);
    }
  });
});
