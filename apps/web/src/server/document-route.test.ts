import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DELETE, GET, POST } from "@/app/api/[...path]/route";
import { upstream } from "./upstream";

vi.mock("server-only", () => ({}));
vi.mock("./upstream", () => ({ upstream: vi.fn() }));

const id = "00000000-0000-0000-0000-000000000001";
const origin = "http://localhost:3000";
afterEach(() => {
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

describe("문서 변경 BFF", () => {
  it("모두 비우기 미리보기와 ETag를 캐시하지 않고 전달한다", async () => {
    vi.stubEnv("AUTH_URL", origin);
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", origin + "/api/v1");
    vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "fixture");
    const data = { deleted_documents: 2, deleted_repositories: 0, restorable_bytes: 2000 };
    vi.mocked(upstream).mockResolvedValue({ status: 200, data, etag: '"shown"' });
    const route = "users/me/deleted-content";
    const request = new NextRequest(origin + "/api/" + route, { headers: { cookie: "accessToken=fixture" } });
    const response = await GET(request, { params: Promise.resolve({ path: route.split("/") }) });
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(response.headers.get("etag")).toBe('"shown"');
    expect(await response.json()).toEqual(data);
  });

  it.each([
    ["DELETE", `repositories/${id}`],
    ["DELETE", `documents/${id}`],
    ["DELETE", `repositories/${id}/deleted-documents/${id}`],
    ["DELETE", "users/me/deleted-content"],
    ["POST", `repositories/${id}/deleted-documents/${id}/restore`],
  ])("%s 요청의 If-Match와 빈 204 응답을 보존한다", async (method, route) => {
    vi.stubEnv("AUTH_URL", origin);
    vi.stubEnv("NEXT_PUBLIC_API_BASE_URL", origin + "/api/v1");
    vi.stubEnv("INTERNAL_AUTH_EXCHANGE_SECRET", "fixture");
    vi.mocked(upstream).mockResolvedValue({ status: 204, data: null });
    const request = new NextRequest(origin + "/api/" + route, {
      method,
      headers: { origin, cookie: "accessToken=fixture; csrfToken=fixture", "x-csrf-token": "fixture", "If-Match": '"version"' },
    });
    const handler = method === "DELETE" ? DELETE : POST;
    const response = await handler(request, { params: Promise.resolve({ path: route.split("/") }) });
    expect(vi.mocked(upstream).mock.calls[0]?.[2]?.ifMatch).toBe('"version"');
    expect(response.status).toBe(204);
    expect(response.body).toBeNull();
  });
});
