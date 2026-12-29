import { afterEach, describe, expect, it, vi } from "vitest";
import { browserClient } from "@/lib/http/client";
import { createConnectApi } from "./http-api";

afterEach(() => vi.restoreAllMocks());

const requestId = "3cd3df50-5d80-4868-b51c-fb63035ba35b";
const target = "00000000-0000-4000-8000-000000000002";
const dto = {
  request_id: requestId, client_kind: "cli", client_name: "Crowdians CLI", repository_scope: "account", repository_id: null,
  target_repository_id: target, scopes: ["documents:read"], expires_at: "2026-12-22T13:00:00Z",
};

describe("CLI 브라우저 인증", () => {
  const api = createConnectApi();

  it("요청 번호로 조회하고 연결할 저장소를 접근 범위와 구분한다", async () => {
    const post = vi.spyOn(browserClient, "post").mockResolvedValue({ data: dto });
    const request = await api.lookupLoopback(requestId);
    expect(post).toHaveBeenCalledWith("/cli/loopback/lookup", { request_id: requestId });
    expect(request).toMatchObject({ repositoryScope: "account", repositoryId: null, targetRepositoryId: target });
  });

  it.each([{ client_kind: "mcp" }, { request_id: target }, { repository_id: target }])("요청과 맞지 않는 응답은 거부한다 (%j)", async change => {
    vi.spyOn(browserClient, "post").mockResolvedValue({ data: { ...dto, ...change } });
    await expect(api.lookupLoopback(requestId)).rejects.toThrow();
  });

  it("결정을 보낸 뒤 결정과 일치하는 로컬 콜백만 돌려준다", async () => {
    const redirect_uri = "http://127.0.0.1:51234/callback?state=fixture&code=fixture";
    const post = vi.spyOn(browserClient, "post").mockResolvedValue({ data: { redirect_uri } });
    const choice = { decision: "approve" as const, repository_scope: "selected" as const, repository_ids: [target], scopes: ["documents:read" as const] };
    await expect(api.decideLoopback(requestId, choice)).resolves.toBe(redirect_uri);
    expect(post).toHaveBeenCalledWith("/cli/loopback/decision", { request_id: requestId, ...choice });
    await expect(api.decideLoopback(requestId, { decision: "deny" })).rejects.toThrow();
  });

  it("코드 조회는 대상 저장소가 없는 이전 응답과 저장소 고정 요청도 읽는다", async () => {
    vi.spyOn(browserClient, "post").mockResolvedValue({
      data: { ...dto, repository_scope: "repository", repository_id: target, target_repository_id: undefined },
    });
    await expect(api.lookupDevice("ABCD-2345")).resolves.toMatchObject({ repositoryScope: "repository", repositoryId: target, targetRepositoryId: null });
  });
});
