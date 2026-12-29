import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "@/lib/http/app-error";
import { browserClient } from "@/lib/http/client";
import { createDocumentsApi } from "./http-api";
import { changedLinks, describeDeleteError, withDocumentLink, withWikiLink } from "./model/edit";
import type { LinkedDocument } from "./model/types";

const api = createDocumentsApi();
afterEach(() => { vi.restoreAllMocks(); });

describe("기존 문서 수정", () => {
  const edit = { title: "제목", markdown: "수정한 본문", type: "question" as const };
  const link: LinkedDocument = {
    targetDocumentId: "target", targetRevisionId: "pinned", title: "연결 문서", type: "question",
    shortId: "target", kind: "registered", revisionNumber: 2, repositoryName: "repo",
  };
  const suggestion = {
    documentId: "target", title: "연결 문서", type: "question" as const, shortId: "target",
    revisionId: "latest", revisionNumber: 3, repositoryName: "repo",
  };

  it.each([null, "pinned", "latest"])("자동완성으로 기존 링크를 다시 골라도 순서와 핀(%s)을 유지한다", async targetRevisionId => {
    const patch = vi.spyOn(browserClient, "patch").mockResolvedValue({ status: 200 });
    const base = [{ ...link, targetRevisionId }, ...Array.from({ length: 100 }, (_, i) => ({ ...link, targetDocumentId: String(i) }))];
    const selected = withWikiLink(base, suggestion);
    expect(selected).toBe(base);
    const markdown = "[[연결 문서]]";
    await api.update("doc", "head", { ...edit, markdown, links: changedLinks(selected, base) });
    expect(patch.mock.calls[0]?.[1]).toStrictEqual({ ...edit, markdown });
  });

  it("새 자동완성 대상과 직접 바꾼 핀은 저장할 링크에 반영한다", () => {
    const base = withWikiLink([], suggestion);
    expect(changedLinks(base, [])).toEqual([{ targetDocumentId: "target", targetRevisionId: "latest" }]);
    expect(withDocumentLink(base, { ...link, targetRevisionId: "latest" })).toBe(base);
    expect(changedLinks(withDocumentLink(base, link), base)).toEqual([{ targetDocumentId: "target", targetRevisionId: "pinned" }]);
  });

  it("기존 링크가 100개를 넘어도 대상과 핀이 그대로면 링크를 재전송하지 않는다", async () => {
    const patch = vi.spyOn(browserClient, "patch").mockResolvedValue({ status: 200 });
    const base = Array.from({ length: 101 }, (_, i) => ({ ...link, targetDocumentId: String(i) }));
    const links = changedLinks(base.map((item) => ({ ...item })), base);
    await api.update("doc", "head", { ...edit, links });
    expect(patch).toHaveBeenCalledWith("/documents/doc", edit, { headers: { "If-Match": '"head"' } });
    expect(patch.mock.calls[0]?.[1]).not.toHaveProperty("links");
  });

  it("핀 변경과 전체 해제는 명시적으로 전송한다", async () => {
    const patch = vi.spyOn(browserClient, "patch").mockResolvedValue({ status: 200 });
    await api.update("doc", "head", { ...edit, links: changedLinks([{ ...link, targetRevisionId: null }], [link]) });
    expect(patch.mock.calls[0]?.[1]).toStrictEqual({
      ...edit, links: [{ target_document_id: "target", target_revision_id: null }],
    });
    await api.update("doc", "head", { ...edit, links: changedLinks([], [link]) });
    expect(patch.mock.calls[1]?.[1]).toStrictEqual({ ...edit, links: [] });
  });

  it("다른 커밋을 추가해도 기존 커밋의 긴 주소를 그대로 보낸다", async () => {
    const patch = vi.spyOn(browserClient, "patch").mockResolvedValue({ status: 200 });
    const legacy = { commitId: "a".repeat(40), shortId: "aaaaaaaa", title: "기존", githubRepositoryUrl: "https://github.com/org/" + "x".repeat(200) };
    const added = { commitId: "b".repeat(40), shortId: "bbbbbbbb", title: null };
    await api.update("doc", "head", { commits: [legacy, added] });
    expect(patch.mock.calls[0]?.[1]).toStrictEqual({ commits: [
      { commit_id: legacy.commitId, title: legacy.title, github_repository_url: legacy.githubRepositoryUrl },
      { commit_id: added.commitId },
    ] });
  });
});

describe("문서 삭제와 복구", () => {
  it("삭제 확인 시점의 수정본 ID를 따옴표로 감싸 전송한다", async () => {
    const remove = vi.spyOn(browserClient, "delete").mockResolvedValue({ status: 204 });
    await api.remove("document", "confirmed-revision");
    expect(remove).toHaveBeenCalledWith("/documents/document", { headers: { "If-Match": '"confirmed-revision"' } });
  });

  it("복구는 서버가 보낸 삭제 시각의 정밀도를 유지한다", async () => {
    const deletedAt = "2026-12-19T12:00:00.123456+00:00";
    vi.spyOn(browserClient, "get").mockResolvedValue({ data: [
      { document_id: "doc", title: "A", deleted_at: deletedAt, expires_at: "2027-01-18T12:00:00Z" },
    ] });
    const restore = vi.spyOn(browserClient, "post").mockResolvedValue({ status: 204 });
    const [doc] = await api.deleted("repo");
    await api.restore("repo", doc!);
    expect(restore).toHaveBeenCalledWith("/repositories/repo/deleted-documents/doc/restore", undefined,
      { headers: { "If-Match": '"' + deletedAt + '"' } });
  });

  it("완전 삭제는 목록에서 본 삭제 시각을 함께 보낸다", async () => {
    const remove = vi.spyOn(browserClient, "delete").mockResolvedValue({ status: 204 });
    await api.purge("repo", { documentId: "doc", title: "A", deletedAt: "2026-12-19T12:00:00.123456+00:00", expiresAt: "" });
    expect(remove).toHaveBeenCalledWith("/repositories/repo/deleted-documents/doc",
      { headers: { "If-Match": '"2026-12-19T12:00:00.123456+00:00"' } });
  });

  it("모두 비우기는 미리보기의 개수와 용량을 표시하고 받은 ETag를 그대로 보낸다", async () => {
    const get = vi.spyOn(browserClient, "get").mockResolvedValue({
      data: { deleted_documents: 2, deleted_repositories: 1, restorable_bytes: 4000 },
      headers: { etag: '"snapshot"' },
    });
    const remove = vi.spyOn(browserClient, "delete").mockResolvedValue({ status: 204 });
    const preview = await api.previewPurgeAll();
    expect(get).toHaveBeenCalledWith("/users/me/deleted-content");
    expect(preview).toEqual({ deletedDocuments: 2, deletedRepositories: 1, restorableBytes: 4000, etag: '"snapshot"' });
    await api.purgeAll(preview.etag);
    expect(remove).toHaveBeenCalledWith("/users/me/deleted-content", { headers: { "If-Match": '"snapshot"' } });
  });

  it.each([undefined, "*", 'W/"old"'])("유효한 확인 버전이 없으면 비울 수 없다 (%s)", async etag => {
    vi.spyOn(browserClient, "get").mockResolvedValue({ data: {}, headers: { etag } });
    await expect(api.previewPurgeAll()).rejects.toMatchObject({ code: "missing_purge_version" });
  });

  it.each([[412, "다른 수정본"], [428, "수정본을 확인"], [404, "이미 삭제"], [403, "권한"], [0, "연결"]] as const)(
    "%i 오류를 구분하고 다음 행동을 안내한다", (status, message) => {
      expect(describeDeleteError(new AppError(status, "error", ""))).toContain(message);
    },
  );
});
