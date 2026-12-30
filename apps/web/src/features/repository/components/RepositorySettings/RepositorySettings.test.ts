import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { AppError } from "@/lib/http/app-error";
import { RepositorySettings } from "./RepositorySettings";

const { repository, deleted, restore, purge } = vi.hoisted(() => ({
  repository: vi.fn(), deleted: vi.fn((): object => ({ data: [] })), restore: vi.fn((): object => ({})), purge: vi.fn((): object => ({})),
}));
vi.mock("../../hooks/use-repository", () => ({ useRepository: repository, usePanelDocuments: () => ({ data: [{ documentId: "doc", title: "Roadmap", type: "proposal" }] }) }));
vi.mock("@/features/documents/hooks/use-documents", () => ({ useDeletedDocuments: deleted, useRestoreDocument: restore, usePurgeDocument: purge }));
vi.mock("@/features/repositories/hooks/use-repositories", () => ({
  useUpdateRepository: () => ({}), useDeleteRepository: () => ({}), useSetStartDocument: () => ({}),
}));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

const render = () => renderToStaticMarkup(createElement(RepositorySettings, { repositoryId: "repo" }));

it("저장소를 불러오는 동안 로딩 상태를 표시한다", () => {
  repository.mockReturnValue({ isPending: true });
  expect(render()).toContain('aria-busy="true"');
});

it("저장소를 찾지 못하면 저장소 목록으로 안내한다", () => {
  repository.mockReturnValue({ isError: true, error: new AppError(404, "missing", "") });
  const html = render();
  expect(html).toContain("저장소를 찾을 수 없어요");
  expect(html).toContain('href="/repositories"');
});

it("조회 실패 시 다시 시도할 수 있다", () => {
  repository.mockReturnValue({ isError: true, error: new Error() });
  expect(render()).toContain("다시 시도");
});

it("기본 정보와 선택한 시작 문서, 복구 및 삭제 영역을 표시한다", () => {
  repository.mockReturnValue({ data: { id: "repo", name: "Team", visibility: "private", startDocumentId: "doc" } });
  const html = render();
  expect(html).toContain('role="combobox"');
  expect(html).toContain('placeholder="문서 제목으로 검색"');
  for (const label of ["기본 정보", "비공개", "시작 문서", "Roadmap", "삭제된 문서", "저장소 삭제", "이 저장소 전용 연결 권한도 해제돼요"]) {
    expect(html).toContain(label);
  }
});

it("문서를 복구하면 바로 열 수 있는 알림을 띄운다", () => {
  repository.mockReturnValue({ data: { id: "repo", name: "Team", visibility: "private", startDocumentId: null } });
  expect(render()).not.toContain("문서 보러가기");
  restore.mockReturnValue({ isSuccess: true, variables: { documentId: "restored" }, reset: vi.fn() });
  const html = render();
  expect(html).toMatch(/role="status".*문서를 복구했어요.*href="\/documents\/restored".*문서 보러가기.*알림 닫기/);
});

it("삭제된 문서마다 복구와 완전히 삭제를 구분해 보여 준다", () => {
  restore.mockReturnValue({});
  deleted.mockReturnValue({ data: [{ documentId: "doc", title: "Draft", deletedAt: "", expiresAt: "2027-01-01T00:00:00Z" }] });
  const html = render();
  expect(html).toContain(">복구</button>");
  expect(html).toContain(">완전히 삭제</button>");
  expect(html).not.toContain("role=\"alert\"");
});

it("완전히 삭제한 결과와 실패를 알린다", () => {
  purge.mockReturnValue({ isSuccess: true, variables: { documentId: "doc" }, reset: vi.fn() });
  expect(render()).toMatch(/role="status".*문서를 완전히 삭제했어요/);
  purge.mockReturnValue({ isError: true, error: new AppError(412, "stale_version", "") });
  expect(render()).toMatch(/role="alert".*이미 지워졌거나 삭제 상태가 변경됐어요/);
  purge.mockReturnValue({ isError: true, error: new AppError(0, "network", "") });
  expect(render()).toMatch(/role="alert".*문서를 완전히 삭제하지 못했어요/);
});
