import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { createDocumentWorkspace, emptyDraft } from "../../model/document-workspace";
import { createSaveGuard } from "./NewDocument";
import NewDocumentPage from "@/app/(workspace)/repositories/[repositoryId]/documents/new/page";
import { useCreateDocument } from "../../hooks/use-documents";

vi.mock("../DocumentTabs/DocumentTabsProvider", async () => {
  const { emptyDraft } = await import("../../model/document-workspace");
  return { useDocumentTabs: () => ({ tabs: [], workspace: {} }), useLocalDraft: () => ({ draft: emptyDraft }) };
});
vi.mock("next/navigation", () => ({ useRouter: () => ({}) }));
vi.mock("@/i18n/server", () => ({ pageTitle: vi.fn() }));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ t: translator("ko") }) };
});
vi.mock("@/features/repository/hooks/use-repository", () => ({ useRepository: () => ({ data: { name: "저장소" } }) }));
vi.mock("@/features/links/hooks/use-links", () => ({ useDocumentSearch: () => ({}) }));
vi.mock("@/features/inbox/components/RegistrationToast", () => ({ useRegistrationToast: () => vi.fn() }));
vi.mock("../../hooks/use-documents", () => ({ useCreateDocument: vi.fn(() => ({})), usePrefetchDocument: () => vi.fn() }));

it("새 문서 경로에서 지정된 저장소의 빈 편집기를 바로 연다", async () => {
  const page = await NewDocumentPage({ params: Promise.resolve({ repositoryId: "repo" }) });
  const html = renderToStaticMarkup(page);
  expect(useCreateDocument).toHaveBeenCalledWith("repo");
  expect(html).toMatch(/<input [^>]*aria-label="제목"[^>]*value=""/);
  expect(html).toMatch(/<textarea [^>]*aria-label="본문"[^>]*><\/textarea>/);
  expect(html).toContain('aria-label="문서 유형"');
  expect(html).not.toContain("대상 저장소");
  expect(html).not.toContain("<h1");
  expect(html).not.toContain(">링크<");
  expect(html.match(/<dt /g)).toHaveLength(1);
});

it("편집기를 떠났다가 같은 경로로 돌아와도 이전 등록 응답으로 이동하지 않는다", async () => {
  const guard = createSaveGuard();
  const current = guard.begin();
  const redirect = vi.fn();
  const completion = Promise.resolve().then(() => { if (current()) redirect(); });
  guard.invalidate();
  const next = createSaveGuard().begin();
  await completion;
  expect(redirect).not.toHaveBeenCalled();
  expect(next()).toBe(true);
});

it("새 등록 요청이나 초안 폐기는 이전 요청을 무효화한다", () => {
  const guard = createSaveGuard();
  const first = guard.begin();
  const second = guard.begin();
  expect(first()).toBe(false);
  expect(second()).toBe(true);
  guard.invalidate();
  expect(second()).toBe(false);
});

const submitted = {
  ...emptyDraft, title: " Title ", markdown: "Body",
  links: [{ targetDocumentId: "doc", targetRevisionId: null, title: null, type: null,
    shortId: "abc", kind: "registered" as const, revisionNumber: null, repositoryName: null }],
};

it.each([
  ["unchanged", structuredClone(submitted), true],
  ["discarded", emptyDraft, false],
  ["edited", { ...submitted, markdown: "New" }, false],
  ["relinked", { ...submitted, links: [{ ...submitted.links[0]!, targetRevisionId: "v2" }] }, false],
] satisfies [string, typeof emptyDraft, boolean][])("reconciles a late creation with a %s draft", (_, draft, matches) => {
  const workspace = createDocumentWorkspace("user");
  workspace.setDraft("repo", draft);
  expect(workspace.completeCreation("repo", submitted, "created")).toBe(matches);
  expect(workspace.draft("repo")).toEqual(matches ? emptyDraft : draft);
  expect(workspace.list("repo")).toEqual([{ documentId: "created", title: "Title" }]);
  expect(workspace.arriving("repo")).toBe(matches ? "created" : null);
  workspace.settleCreation("repo");
  expect(workspace.arriving("repo")).toBeNull();
});
