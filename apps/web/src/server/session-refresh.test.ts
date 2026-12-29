import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/auth/refresh/route";
import { GET as cliSession } from "@/app/api/auth/cli-session/route";
import { POST as logout } from "@/app/api/auth/logout/route";
import { proxy } from "@/proxy";
import { callApi } from "./api-gateway";
import { refreshSession } from "./upstream";

const request = vi.hoisted(() => vi.fn());
vi.mock("server-only", () => ({}));
vi.mock("axios", () => ({ default: { request } }));

const origin = "http://localhost:3000";
const path = "/api/auth/refresh?next=%2Frepositories%2Fexample%3F_rsc%3Dtest";
const success = { status: 204, headers: { "set-cookie": ["accessToken=a; Max-Age=900", "refreshToken=b; Max-Age=3600"] } };

function browser(cookie: string, method = "GET", url = path) {
  return new NextRequest(origin + url, {
    method,
    headers: { cookie: cookie + "; csrfToken=test", origin, "x-csrf-token": "test" },
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("AUTH_URL", origin);
  vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", origin + "/api/v1");
  vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "fixture");
});

afterEach(() => {
  vi.advanceTimersByTime(11_000);
  vi.useRealTimers();
  vi.unstubAllEnvs();
  request.mockReset();
});

describe("세션 갱신", () => {
  it("이미 유효한 access로 도착한 GET과 POST는 교체 없이 복귀한다", async () => {
    request.mockResolvedValue({ status: 200, headers: {} });
    const cookie = "accessToken=current; refreshToken=unused";
    const response = await GET(browser(cookie));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toBe(origin + "/repositories/example");
    expect(response.headers.has("set-cookie")).toBe(false);
    expect((await POST(browser(cookie, "POST"))).status).toBe(204);
    expect(request.mock.calls.map(([config]) => config.url)).toEqual(["/users/me", "/users/me"]);
  });

  it("보호 화면과 루트 이동은 access 쿠키만 확인하고 API를 호출하지 않는다", () => {
    for (const url of ["/home", "/repositories/example?_rsc=test", "/documents/example", "/review", "/search"]) {
      const guard = proxy(browser("accessToken=present", "GET", url));
      expect(guard.headers.get("x-middleware-next")).toBe("1");
    }
    expect(proxy(browser("accessToken=present", "GET", "/")).headers.get("location")).toBe(origin + "/home");
    expect(request).not.toHaveBeenCalled();
  });

  it("access가 없으면 보호 경로를 next에 보존하고 RSC 해시는 제외한다", () => {
    const guard = proxy(browser("accessToken=", "GET", "/home?_rsc=test"));
    expect(guard.headers.get("location")).toBe(origin + "/api/auth/refresh?next=%2Fhome");
    expect(request).not.toHaveBeenCalled();
  });

  it("갱신 경로의 access 검증이 실패하면 토큰을 교체한다", async () => {
    request.mockResolvedValueOnce({ status: 401, headers: {} }).mockResolvedValueOnce(success);
    const response = await GET(browser("accessToken=expired; refreshToken=previous"));
    expect(response.cookies.get("accessToken")?.path).toBe("/");
    expect(response.cookies.get("refreshToken")?.path).toBe("/api/auth");
  });

  it.each(["GET", "POST"])("만료된 %s 요청에만 적용되는 표시로 로그인과 랜딩의 갱신 반복을 막는다", async method => {
    request.mockResolvedValue({ status: 401, headers: {} });
    const req = browser("accessToken=expired; refreshToken=expired", method);
    const response = method === "GET" ? await GET(req) : await POST(req);
    expect(request.mock.calls.map(([config]) => config.url)).toEqual(["/users/me", "/auth/refresh"]);
    expect(response.status).toBe(method === "GET" ? 303 : 401);
    if (method === "GET") {
      expect(response.headers.get("location")).toBe(origin + "/login?next=%2Frepositories%2Fexample");
    }
    const hint = response.cookies.get("crowdiansRejected");
    expect(hint).toMatchObject({ path: "/", httpOnly: true, sameSite: "lax" });
    expect(response.cookies.getAll().map(c => c.name)).toEqual(["crowdiansRejected"]);
    for (const url of ["/login", "/signup", "/"]) {
      const guard = proxy(browser("accessToken=expired; crowdiansRejected=" + hint?.value, "GET", url));
      expect(guard.headers.has("location")).toBe(false);
    }
  });

  it("본인 확인 후에 도착한 이전 갱신 실패가 새 쿠키나 화면 이동을 바꾸지 않는다", async () => {
    const delayed = Promise.withResolvers<{ status: number; headers: object }>();
    request.mockReturnValueOnce(delayed.promise)
      .mockResolvedValueOnce(success)
      .mockResolvedValueOnce({ status: 401, headers: {} });
    const old = "accessToken=previous; refreshToken=previous";
    const pending = POST(browser(old, "POST"));
    const proof = await callApi(browser(old, "POST"), "POST", "/auth/email/reauthenticate");
    expect(proof.status).toBe(204);
    delayed.resolve({ status: 401, headers: {} });
    const failed = await pending;
    expect(failed.status).toBe(401);
    const jar = new NextRequest(origin + "/home");
    for (const response of [proof, failed]) {
      for (const { name, value } of response.cookies.getAll()) jar.cookies.set(name, value);
    }
    for (const name of ["accessToken", "refreshToken", "csrfToken"]) {
      expect(failed.cookies.has(name)).toBe(false);
      expect(jar.cookies.get(name)?.value === proof.cookies.get(name)?.value).toBe(true);
    }
    expect(proxy(jar).headers.get("x-middleware-next")).toBe("1");
  });

  it("CLI 세션의 만료 표시는 해당 브라우저 요청에만 적용한다", async () => {
    request.mockResolvedValue({ status: 401, headers: {} });
    const denied = await cliSession(browser("accessToken=old", "GET", "/api/auth/cli-session"));
    expect(denied.status).toBe(401);
    expect(denied.cookies.getAll().map(c => c.name)).toEqual(["crowdiansRejected"]);
    const hint = denied.cookies.get("crowdiansRejected")?.value;
    const next = browser("accessToken=new; crowdiansRejected=" + hint, "GET", "/login");
    expect(proxy(next).headers.get("location")).toBe(origin + "/home");
    const normal = await callApi(browser("accessToken=old", "GET", "/api/users/me"), "GET", "/users/me");
    expect(normal.headers.has("set-cookie")).toBe(false);
  });

  it("직접 로그아웃할 때는 기존 경로로 세션 쿠키를 삭제한다", async () => {
    request.mockResolvedValue({ status: 204, headers: {} });
    const response = await logout(browser("accessToken=current; refreshToken=current", "POST", "/api/auth/logout"));
    expect(response.status).toBe(204);
    for (const [name, path] of Object.entries({ accessToken: "/", refreshToken: "/api/auth", csrfToken: "/" })) {
      expect(response.cookies.get(name)).toMatchObject({ path, maxAge: 0 });
    }
  });

  it("갱신 중 통신이 끊기면 쿠키를 보존하고 같은 세션의 재시도를 허용한다", async () => {
    request.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(success);
    const retry = () => POST(browser("refreshToken=interrupted", "POST"));
    const unavailable = await retry();
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers.has("set-cookie")).toBe(false);
    const renewed = await retry();
    expect(renewed.status).toBe(204);
    expect(renewed.cookies.get("accessToken")?.maxAge).toBe(900);
    expect(renewed.cookies.get("refreshToken")?.maxAge).toBe(3600);
    expect(request.mock.calls.map(([config]) => config.url)).toEqual(["/auth/refresh", "/auth/refresh"]);
  });

  it("서로 다른 사용자의 동시 갱신과 직후 재요청에서 각자의 쿠키만 반환한다", async () => {
    request.mockImplementation(({ headers }) => {
      const owner = ["first", "second"].find(id => headers.Cookie === `refreshToken=${id}`);
      if (!owner) throw new Error("예상하지 않은 갱신 요청");
      return {
        status: 204,
        headers: { "set-cookie": [
          `accessToken=access-${owner}; Max-Age=900`,
          `refreshToken=refresh-${owner}; Max-Age=3600`,
        ] },
      };
    });

    async function renew(owner: string) {
      const response = await POST(browser(`refreshToken=${owner}`, "POST"));
      expect(response.status).toBe(204);
      expect(response.cookies.get("accessToken")?.value === `access-${owner}`).toBe(true);
      expect(response.cookies.get("refreshToken")?.value === `refresh-${owner}`).toBe(true);
    }

    await Promise.all([renew("first"), renew("second"), renew("first"), renew("second")]);
    vi.advanceTimersByTime(1000);
    await Promise.all([renew("second"), renew("first")]);
    expect(request.mock.calls.map(([config]) => config.url)).toEqual(["/auth/refresh", "/auth/refresh"]);
  });

  it.each(["accessToken", "refreshToken"])("갱신 응답에 %s만 있으면 기존 쿠키를 보존하고 재시도한다", async name => {
    request.mockResolvedValueOnce({ status: 204, headers: { "set-cookie": [`${name}=partial; Max-Age=900`] } })
      .mockResolvedValueOnce(success);
    const retry = () => POST(browser("refreshToken=incomplete", "POST"));
    const incomplete = await retry();
    expect(incomplete.status).toBe(503);
    expect(incomplete.headers.has("set-cookie")).toBe(false);

    const renewed = await retry();
    expect(renewed.status).toBe(204);
    expect(renewed.cookies.get("accessToken")?.maxAge).toBe(900);
    expect(renewed.cookies.get("refreshToken")?.maxAge).toBe(3600);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("GET·POST·게이트웨이 동시 7건을 갱신 한 번으로 처리한다", async () => {
    request.mockImplementation(({ url }) => url === "/auth/refresh" ? success : { status: 200, data: {}, headers: {} });
    const cookie = "refreshToken=shared";
    const responses = await Promise.all([
      ...Array.from({ length: 5 }, () => GET(browser(cookie))),
      POST(browser(cookie, "POST")),
      callApi(browser(cookie), "GET", "/users/me"),
    ]);
    expect(responses.map(r => r.status)).toEqual([303, 303, 303, 303, 303, 204, 200]);
    expect(request.mock.calls.filter(([config]) => config.url === "/auth/refresh")).toHaveLength(1);
  });

  it("느린 갱신 중에는 공유하고 완료 시점부터 10초만 재사용한다", async () => {
    const deferred = Promise.withResolvers<typeof success>();
    request.mockReturnValueOnce(deferred.promise).mockResolvedValue(success);
    const first = refreshSession("slow");
    vi.advanceTimersByTime(11_000);
    expect(refreshSession("slow")).toBe(first);
    deferred.resolve(success);
    await first;
    vi.advanceTimersByTime(9000);
    const reused = await refreshSession("slow");
    expect(reused.ok && reused.cookies.access.maxAge).toBe(891);
    expect(request).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(1000);
    await refreshSession("slow");
    expect(request).toHaveBeenCalledTimes(2);
  });

  it("실패 응답과 통신 오류를 캐시하지 않는다", async () => {
    request.mockResolvedValueOnce({ status: 401, headers: {} }).mockRejectedValueOnce(new Error()).mockResolvedValueOnce(success);
    expect((await refreshSession("retry")).ok).toBe(false);
    expect((await refreshSession("retry")).ok).toBe(false);
    expect((await refreshSession("retry")).ok).toBe(true);
    expect(request).toHaveBeenCalledTimes(3);
  });

  it("검증 서버 장애로 쿠키를 삭제하거나 교체하지 않는다", async () => {
    request.mockResolvedValue({ status: 503 });
    const res = await GET(browser("accessToken=current; refreshToken=unavailable"));
    expect(res.status).toBe(503);
    expect(res.headers.has("set-cookie")).toBe(false);
    expect(request).toHaveBeenCalledTimes(1);
  });
});
