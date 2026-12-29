import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { Backlinks } from "./Backlinks";

const query = vi.hoisted(() => vi.fn());
vi.mock("../../hooks/use-documents", () => ({ useBacklinks: query }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key }) }));

it("발췌의 마크다운 기호를 걷어 내고 문서 제목을 강조한다", () => {
  query.mockReturnValue({ data: [{ documentId: "b", type: "decision", title: "Other",
    snippet: "## 배경\n- **중요** [[`api` 설계]] 참고" }] });
  const html = renderToStaticMarkup(createElement(Backlinks, { documentId: "a", documentTitle: "`api` 설계" }));
  expect(html).toMatch(/배경 중요 <mark[^>]*>api 설계<\/mark> 참고/);
  expect(html).not.toMatch(/\*\*|##|`|\[\[/);
});

it.each([
  ["1. API 설계", "[[1. API 설계]]를 따른다", "1. API 설계", "를 따른다"],
  ["1. API 설계", "- 참고: [[1. API 설계]]", "1. API 설계", ""],
  ["1. API 설계", "1. API 설계]]를 따른다", "API 설계", "를 따른다"],
  ["- 초안", "[[- 초안]] 참고", "- 초안", " 참고"],
])("목록 기호로 시작하는 제목 %s도 발췌 %s에서 강조한다", (documentTitle, snippet, marked, rest) => {
  query.mockReturnValue({ data: [{ documentId: "b", type: "decision", title: "Other", snippet }] });
  const html = renderToStaticMarkup(createElement(Backlinks, { documentId: "a", documentTitle }));
  expect(html).toMatch(new RegExp(`<mark[^>]*>${marked}</mark>${rest}</span>`));
});
