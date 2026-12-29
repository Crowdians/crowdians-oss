import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/[...path]/route";
import { upstream } from "./upstream";

vi.mock("server-only", () => ({}));
vi.mock("./upstream", () => ({ upstream: vi.fn() }));

const origin = "http://localhost:3000";
const body = { request_id: "3cd3df50-5d80-4868-b51c-fb63035ba35b" };

function send(route: string, headers: Record<string, string> = {}) {
  const request = new NextRequest(origin + "/api/" + route, {
    method: "POST",
    headers: { origin, cookie: "accessToken=fixture; csrfToken=fixture", "x-csrf-token": "fixture", ...headers },
    body: JSON.stringify(body),
  });
  return POST(request, { params: Promise.resolve({ path: route.split("/") }) });
}

describe("CLI 인증 BFF", () => {
  beforeEach(() => {
    vi.stubEnv("AUTH_URL", origin);
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", origin + "/api/v1");
    vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "fixture");
    vi.stubEnv("TRUSTED_PROXY_HOPS", "1");
    vi.mocked(upstream).mockResolvedValue({ status: 200, data: { ok: true } });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.clearAllMocks();
  });

  it.each(["cli/loopback/lookup", "cli/loopback/decision", "cli/device/lookup", "cli/device/decision"])("%s 요청에 신뢰한 IP를 붙여 전달하고 캐시하지 않는다", async route => {
    const response = await send(route, { "x-forwarded-for": "203.0.113.7", "x-client-ip": "198.51.100.1" });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(upstream).toHaveBeenCalledExactlyOnceWith("POST", "/" + route,
      expect.objectContaining({ body, headers: { "X-Client-IP": "203.0.113.7" } }));
  });

  it.each(["cli/loopback/start", "cli/loopback/token", "cli/device/token", "cli/login-code"])("CLI가 직접 쓰거나 더는 쓰지 않는 %s는 열지 않는다", async route => {
    expect((await send(route)).status).toBe(404);
    expect(upstream).not.toHaveBeenCalled();
  });

  it("다른 출처에서 보낸 결정은 전달하지 않는다", async () => {
    expect((await send("cli/loopback/decision", { origin: "https://evil.example" })).status).toBe(403);
    expect((await send("cli/loopback/decision", { "x-csrf-token": "other" })).status).toBe(403);
    expect(upstream).not.toHaveBeenCalled();
  });
});
