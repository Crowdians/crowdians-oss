import { NextRequest, NextResponse } from "next/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { GET as read } from "@/app/api/[...path]/route";
import { GET as redirect, POST as refresh } from "@/app/api/auth/refresh/route";
import { clearDocumentWorkspace, clearExpiredDocumentWorkspace } from "@/features/documents/model/document-workspace";
import { securityApi } from "@/features/session/security-api";
import { IDLE_COOKIE } from "@/lib/session-idle";
import { callApi } from "./api-gateway";
import { loginDevice } from "./login-device";

const { request, get } = vi.hoisted(() => ({ request: vi.fn(), get: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("axios", () => ({ default: { request } }));
vi.mock("@/lib/http/client", () => ({ browserClient: { get } }));

const origin = "https://app.example.org";
function browser(method: string, cookie: string, path = "/api/auth/refresh") {
  return new NextRequest(origin + path, { method, headers: {
    origin, "x-csrf-token": "sample", cookie: cookie + "; csrfToken=sample",
  } });
}

beforeEach(() => {
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", origin + "/api/v1");
  vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "fixture");
});
afterEach(() => { vi.resetAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

it("does not invent an alert when the BFF receives a null notice", async () => {
  const segments = ["users", "me", "session-notice"];
  const req = browser("GET", "accessToken=sample", "/api/" + segments.join("/"));
  const notice = {
    id: "browser", browser: "Safari", platform: "iOS", current: false,
    created_at: "2026-12-01T12:00:00Z", last_active_at: "2026-12-01T12:00:00Z",
  };
  for (const data of [null, notice]) {
    request.mockResolvedValueOnce({ status: 200, data, headers: {} });
    const res = await read(req, { params: Promise.resolve({ path: segments }) });
    get.mockResolvedValueOnce({ data: await res.json() });
    const item = await securityApi.notice();
    if (data) expect(item?.device).toBe("Safari · iOS");
    else expect(item).toBeNull();
  }
});

it("marks the access check as passive only on a refresh", async () => {
  request.mockResolvedValue({ status: 200, data: {}, headers: {} });
  const req = browser("POST", "accessToken=sample");
  expect((await refresh(req)).status).toBe(204);
  expect(request.mock.calls[0]?.[0]?.headers["X-Web-Session-Check"]).toBe("1");
  const normal = browser("GET", "accessToken=sample");
  normal.headers.set("x-web-session-check", "1");
  await callApi(normal, "GET", "/users/me");
  expect(request.mock.calls[1]?.[0]?.headers["X-Web-Session-Check"]).toBeUndefined();
});

it("indicates an idle timeout across redirects and API refresh, but never for revoked sessions", async () => {
  request.mockResolvedValue({ status: 401, data: { error: { code: "idle_session" } }, headers: {} });
  const responses = [
    await refresh(browser("POST", "refreshToken=fixture")),
    await redirect(browser("GET", "refreshToken=fixture")),
    await callApi(browser("POST", "refreshToken=fixture"), "POST", "/auth/reauth/start"),
  ];
  expect(responses.map(r => r.status)).toEqual([401, 303, 401]);
  for (const res of responses) {
    expect(res.cookies.get(IDLE_COOKIE)?.value).toBe("1");
    expect(res.cookies.get(IDLE_COOKIE)?.maxAge).toBe(604800);
    expect(res.cookies.has("refreshToken")).toBe(false);
    expect(res.cookies.has("csrfToken")).toBe(false);
  }
  request.mockResolvedValueOnce({ status: 401, data: { error: { code: "invalid_refresh" } }, headers: {} });
  const revoked = await refresh(browser("POST", "refreshToken=fixture"));
  expect(revoked.cookies.has(IDLE_COOKIE)).toBe(false);
  const signedIn = new NextResponse(null);
  loginDevice(browser("POST", IDLE_COOKIE + "=1")).remember(signedIn);
  expect(signedIn.cookies.get(IDLE_COOKIE)?.value).toBe("");
});

it("keeps drafts only for idle expiry, including repeat cleanup on the login page", () => {
  const draft = "crowdians.draft.user.repo";
  const tabs = "crowdians.tabs.user.repo";
  const other = "crowdians.draft.other.repo";
  const storage: Record<string, unknown> = {
    [draft]: true, [tabs]: true, [other]: true,
    removeItem: (key: string) => { delete storage[key]; },
  };
  vi.stubGlobal("localStorage", storage);
  vi.stubGlobal("document", { cookie: IDLE_COOKIE + "=1" });
  clearExpiredDocumentWorkspace("user");
  clearExpiredDocumentWorkspace("user");
  expect(storage[tabs]).toBeUndefined();
  expect(storage[draft]).toBe(true);
  clearDocumentWorkspace("user");
  expect(storage[draft]).toBeUndefined();
  storage[draft] = true;
  vi.stubGlobal("document", { cookie: "" });
  clearExpiredDocumentWorkspace("user");
  expect(storage[draft]).toBeUndefined();
  expect(storage[other]).toBe(true);
});
