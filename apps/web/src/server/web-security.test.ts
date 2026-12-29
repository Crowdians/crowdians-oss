import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "@/app/api/[...path]/route";
import { POST as start } from "@/app/api/auth/reauthenticate/[method]/route";
import { GET as callback } from "@/app/api/auth/callback/[provider]/route";
import { callEmailApi } from "./email-gateway";
import { exchangeIdentity } from "./oauth";
import { refreshSession, upstream } from "./upstream";

vi.mock("server-only", () => ({}));
vi.mock("./upstream", () => ({ upstream: vi.fn(), refreshSession: vi.fn() }));
vi.mock("./oauth", async importActual => ({
  ...await importActual<typeof import("./oauth")>(), exchangeIdentity: vi.fn(),
}));

const origin = "https://app.example.org";
const id = "00000000-0000-0000-0000-000000000001";
const provider = { params: Promise.resolve({ provider: "google" }) };
const methods = (method: string) => ({ params: Promise.resolve({ method }) });
const base = { origin, "x-csrf-token": "sample", cookie: "csrfToken=sample; accessToken=sample" };
const replacement = ["accessToken=rotated; Max-Age=900", "refreshToken=rotated; Max-Age=3600"];
const agent = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36";
beforeEach(() => {
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", origin + "/api/v1");
  vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "unused");
  vi.stubEnv("GOOGLE_CLIENT_ID", "unused");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "unused");
  vi.mocked(exchangeIdentity).mockResolvedValue({ subject: "account", displayName: "test" });
});
afterEach(() => { vi.unstubAllEnvs(); vi.resetAllMocks(); });

it("only sets a persistent HttpOnly browser marker after a successful login", async () => {
  const request = (cookie = "") => new NextRequest(origin + "/api/auth/email/login", {
    method: "POST", headers: { origin, cookie, "user-agent": agent, "X-Web-Browser": "bogus" },
  });
  vi.mocked(upstream).mockResolvedValueOnce({ status: 401, data: {} });
  const failed = await callEmailApi(request(), "/auth/email/login", {});
  expect(failed.cookies.has("crowdiansBrowser")).toBe(false);
  vi.mocked(upstream).mockResolvedValue({ status: 200, data: {}, setCookie: [
    "accessToken=sample; Max-Age=900", "refreshToken=sample; Max-Age=3600",
  ] });
  const login = await callEmailApi(request(), "/auth/email/login", {});
  const marker = login.cookies.get("crowdiansBrowser");
  expect(marker?.httpOnly && marker.secure && marker.sameSite === "lax" && marker.path === "/api/auth").toBe(true);
  expect(marker?.value.length).toBe(43);
  await callEmailApi(request("crowdiansBrowser=" + marker?.value), "/auth/email/login", {});
  const headers = vi.mocked(upstream).mock.calls.at(-1)?.[2]?.headers;
  expect(headers?.["X-Web-Device"] === marker?.value).toBe(true);
  expect(headers?.["X-Web-Browser"]).toBe("Chrome");
  expect(headers?.["X-Web-Platform"]).toBe("macOS");
  expect(JSON.stringify(headers).includes(agent)).toBe(false);
});

it("requires CSRF, restricts session methods and never proxies browser-supplied OAuth identities", async () => {
  vi.mocked(upstream).mockResolvedValue({ status: 204, data: null });
  for (const [method, path, allowed] of [
    ["GET", "users/me/sessions", true], ["GET", "users/me/session-notice", true],
    ["DELETE", "users/me/sessions/" + id, true], ["POST", "users/me/session-notice/" + id + "/acknowledge", true],
    ["POST", "auth/reauth/complete", false], ["DELETE", "users/me/sessions", false],
  ] as const) {
    const handler = { GET, POST, DELETE }[method];
    const req = new NextRequest(origin + "/api/" + path, { method, headers: base });
    const response = await handler(req, { params: Promise.resolve({ path: path.split("/") }) });
    expect(response.status).toBe(allowed ? 204 : 404);
  }
  const untrusted = new NextRequest(origin + "/api/auth/reauthenticate/google", { method: "POST", headers: { origin } });
  expect((await start(untrusted, methods("google"))).status).toBe(403);
  expect(vi.mocked(upstream).mock.calls).toHaveLength(4);
});

it("only provides previous credentials to email flows that replace the session", async () => {
  const req = new NextRequest(origin + "/api/auth/email/login", {
    method: "POST", headers: { origin, cookie: base.cookie + "; refreshToken=sample; unrelated=ignored" },
  });
  vi.mocked(upstream).mockResolvedValue({ status: 200, data: {} });
  for (const [action, purpose, forwarded] of [
    ["login", undefined, true], ["verify", "signup", true],
    ["verify", "password-reset", false], ["signup", undefined, false],
  ] as const) {
    await callEmailApi(req, "/auth/email/" + action, { body: { purpose } });
    const sent = vi.mocked(upstream).mock.calls.at(-1)?.[2]?.cookies ?? {};
    expect(Object.keys(sent).sort()).toEqual(forwarded ? ["accessToken", "refreshToken"] : []);
  }
});

it("only submits the password to the current-account challenge and sets a fresh cookie pair", async () => {
  vi.mocked(upstream).mockResolvedValue({ status: 204, data: null, setCookie: replacement });
  const request = new NextRequest(origin + "/api/auth/reauthenticate/password", {
    method: "POST", headers: base, body: JSON.stringify({ password: "fixture", email: "ignored" }),
  });
  const response = await start(request, methods("password"));
  expect(response.status).toBe(204);
  expect(response.cookies.get("accessToken")).toMatchObject({ path: "/", httpOnly: true, secure: true });
  expect(response.cookies.get("refreshToken")).toMatchObject({ path: "/api/auth", httpOnly: true, secure: true });
  expect(response.cookies.has("csrfToken")).toBe(true);
  const call = vi.mocked(upstream).mock.calls[0];
  expect(call?.[1]).toBe("/auth/email/reauthenticate");
  expect(Object.keys(call?.[2]?.body as object)).toEqual(["password"]);
});

it.each([true, false])("does not return pre-proof refresh cookies when the new pair is complete=%s", async complete => {
  vi.mocked(refreshSession).mockResolvedValue({ ok: true, cookies: {
    access: { value: "intermediate", maxAge: 900 }, refresh: { value: "intermediate", maxAge: 3600 },
  } });
  vi.mocked(upstream).mockResolvedValue({ status: 204, data: null, setCookie: complete ? replacement : replacement.slice(0, 1) });
  const req = new NextRequest(origin + "/api/auth/reauthenticate/password", {
    method: "POST", headers: { ...base, cookie: "csrfToken=sample; refreshToken=previous" },
    body: JSON.stringify({ password: "fixture" }),
  });
  const response = await start(req, methods("password"));
  expect(response.status).toBe(complete ? 204 : 502);
  for (const key of ["accessToken", "refreshToken"]) {
    const cookie = response.cookies.get(key);
    expect(complete ? cookie?.value === "rotated" : cookie === undefined).toBe(true);
  }
});

it.each([204, 403])("social reauthentication returns to the same page for status %d without starting a login", async status => {
  const state = "reauth.google." + randomBytes(32).toString("base64url");
  vi.mocked(upstream).mockResolvedValueOnce({ status: 200, data: { state } })
    .mockResolvedValueOnce({ status, data: {}, setCookie: replacement });
  const request = new NextRequest(origin + "/api/auth/reauthenticate/google", {
    method: "POST", headers: base, body: JSON.stringify({ next: "/home?settings=account" }),
  });
  const begin = await start(request, methods("google"));
  const url = new URL((await begin.json()).url);
  expect(url.searchParams.get("state") === state).toBe(true);
  expect(url.searchParams.get("prompt")).toBe("select_account");
  const cookies = begin.cookies.getAll();
  expect(cookies.length).toBe(3);
  expect(cookies.every(c => c.httpOnly && c.maxAge === 300 && c.secure)).toBe(true);
  const cookie = [base.cookie, ...cookies.map(c => c.name + "=" + encodeURIComponent(c.value))].join("; ");
  const finish = await callback(new NextRequest(origin + "/api/auth/callback/google?code=sample&state=" + state, { headers: { cookie } }), provider);
  const next = new URL(finish.headers.get("location")!);
  expect(next.origin + next.pathname).toBe(origin + "/home");
  expect(next.searchParams.get("settings")).toBe("account");
  expect(next.searchParams.get("reauth")).toBe(status === 204 ? "complete" : "failed");
  expect(vi.mocked(upstream).mock.calls.map(c => c[1])).toEqual(["/auth/reauth/start", "/auth/reauth/complete"]);
  for (const key of ["accessToken", "refreshToken", "csrfToken"]) {
    expect(finish.cookies.has(key)).toBe(status === 204);
  }
});

it("rejects mismatched OAuth state before exchanging the code", async () => {
  const request = new NextRequest(origin + "/api/auth/callback/google?code=sample&state=another", {
    headers: { cookie: "oauthState=reauth.google.sample; oauthVerifier=sample; oauthNext=//example.org" },
  });
  const response = await callback(request, provider);
  expect(response.headers.get("location")).toBe(origin + "/home?reauth=failed");
  expect(exchangeIdentity).not.toHaveBeenCalled();
  expect(upstream).not.toHaveBeenCalled();
});
