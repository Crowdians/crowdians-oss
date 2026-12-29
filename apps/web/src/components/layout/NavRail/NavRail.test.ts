import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { NavRail } from "./NavRail";

const route = vi.hoisted(() => ({ path: "/home", params: {}, query: "" }));
const useDocument = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  usePathname: () => route.path, useParams: () => route.params, useSearchParams: () => new URLSearchParams(route.query),
}));
vi.mock("@/features/documents/hooks/use-documents", () => ({ useDocument }));
vi.mock("@/features/repositories/components/CreateDialog/CreateProvider", () => ({ useCreateDialog: () => ({ active: false, open: vi.fn() }) }));
vi.mock("@/features/repository/hooks/use-last-repository", () => ({ useLastRepository: () => ({ href: "/repositories", navigate: vi.fn() }) }));
vi.mock("@/features/review/hooks/use-review", () => ({ useAllSubmissions: () => ({ isError: false }) }));
vi.mock("@/features/settings/components/SettingsDialog/SettingsDialog", () => ({ openSettings: vi.fn() }));
vi.mock("@/features/settings/use-sign-out", () => ({ useSignOut: () => ({}) }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

const searchLink = () => renderToStaticMarkup(createElement(NavRail, { initial: "A" })).match(/href="(\/search[^"]*)"/)?.[1];

beforeEach(() => {
  Object.assign(route, { path: "/home", params: {}, query: "" });
  useDocument.mockReset();
});

it("전역 화면은 전체, 저장소 화면은 현재 저장소에서 검색을 연다", () => {
  expect(searchLink()).toBe("/search");
  Object.assign(route, { path: "/repositories/r1/inbox", params: { repositoryId: "r1" } });
  expect(searchLink()).toBe("/search?repository_id=r1");
  expect(useDocument).not.toHaveBeenCalled();
});

it("문서 화면은 문서의 저장소에서 검색을 열고, 읽기 전에는 전체에서 연다", () => {
  Object.assign(route, { path: "/documents/d1", params: { documentId: "d1" }, query: "revision=old" });
  useDocument.mockReturnValue({ data: undefined });
  expect(searchLink()).toBe("/search");
  useDocument.mockReturnValue({ data: { repositoryId: "r2" } });
  expect(searchLink()).toBe("/search?repository_id=r2");
  expect(useDocument).toHaveBeenCalledWith("d1", "old");
});

it("모든 메뉴 아이콘에 이름을 툴팁으로 보여 준다", () => {
  const html = renderToStaticMarkup(createElement(NavRail, { initial: "A" }));
  for (const label of ["홈", "검토함", "저장소", "검색", "새로 만들기"]) {
    expect(html).toMatch(new RegExp(`<span aria-hidden="true"[^>]*>${label}</span>`));
  }
});
