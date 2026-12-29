import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { CommitDialog } from "./CommitDialog";
import { toCommit } from "./model";

const features = vi.hoisted(() => ({ GITHUB_LINK_ENABLED: true }));
vi.mock("@/constants/features", () => features);
const github = vi.hoisted(() => vi.fn());
vi.mock("@/features/connect/hooks/use-connect", () => ({ useGithubStatus: github }));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ locale: "ko", t: translator("ko") }) };
});

const commit = (index: number, title: string | null = null) => ({ ...toCommit({ commit_id: index.toString(16).padStart(40, "0") }), title });
const recent = (index: number) => ({ ...commit(index), title: `최근 작업 ${index}`, date: "2026-12-20T09:00:00Z", repositoryFullName: "team/routine", documents: [] });
const render = (commits: ReturnType<typeof commit>[], context: "candidate" | "document" | "editor" = "document") =>
  renderToStaticMarkup(createElement(CommitDialog, { repositoryId: "repo", commits, context, onSave: vi.fn(), close: vi.fn() }));
const linkedRepositories = [{ fullName: "team/routine", branch: "main", syncedAt: "2026-12-20T09:00:00Z" }];

it("연결하지 않은 최근 커밋만 세 개까지 먼저 보여 준다", () => {
  github.mockReturnValue({ data: { repositories: linkedRepositories, commits: [1, 2, 3, 4, 5].map(recent) } });
  const html = render([commit(1, "연결된 작업")]);
  expect(html).toContain("연결된 작업");
  expect(html).not.toContain("최근 작업 1");
  expect(html).toContain("최근 작업 4");
  expect(html).not.toContain("최근 작업 5");
  expect(html).toContain("더 보기");
});

it("GitHub를 연결하지 않았으면 새 탭으로 연결 화면을 안내한다", () => {
  github.mockReturnValue({ data: { repositories: [], commits: [] } });
  const html = render([]);
  expect(html).toContain("아직 연결한 커밋이 없어요.");
  expect(html).toMatch(/<a(?=[^>]*href="\/repositories\/repo\/connect\/github")(?=[^>]*target="_blank")/);
});

it("최근 커밋을 불러오지 못해도 직접 추가할 수 있다", () => {
  github.mockReturnValue({ isError: true });
  const html = render([]);
  expect(html).toContain("최근 커밋을 불러오지 못했어요.");
  expect(html).toContain("GitHub 커밋 주소나 커밋 ID 붙여넣기");
});

it("GitHub 연결을 끄면 최근 커밋과 연결 안내를 숨기고 직접 추가만 남긴다", () => {
  features.GITHUB_LINK_ENABLED = false;
  try {
    github.mockReturnValue({ isPending: true });
    const html = render([commit(1, "연결된 작업")]);
    expect(html).not.toContain("최근 커밋");
    expect(html).not.toContain("connect/github");
    expect(html).toContain("연결된 작업");
    expect(html).toContain("GitHub 커밋 주소나 커밋 ID 붙여넣기");
  } finally {
    features.GITHUB_LINK_ENABLED = true;
  }
});

it("개수는 한도에 가까울 때만 보여 주고, 한도에서는 더 연결할 수 없다", () => {
  github.mockReturnValue({ data: { repositories: linkedRepositories, commits: [recent(99)] } });
  const many = (count: number) => render(Array.from({ length: count }, (_, index) => commit(index + 1)));
  expect(many(14)).not.toContain("/ 20");
  expect(many(15)).toContain("연결한 커밋 15 / 20");
  expect(many(15)).toMatch(/<button(?![^>]*disabled)[^>]*aria-label="최근 작업 99 커밋 연결"/);
  expect(many(20)).toMatch(/<button(?=[^>]*disabled)[^>]*aria-label="최근 작업 99 커밋 연결"/);
});

it("편집 중인 문서에서는 문서와 함께 저장한다고 안내한다", () => {
  github.mockReturnValue({ isPending: true });
  expect(render([], "editor")).toMatch(/문서와 함께 저장돼요.*적용/);
  expect(render([], "document")).toMatch(/새 수정본이 만들어져요.*저장/);
});
