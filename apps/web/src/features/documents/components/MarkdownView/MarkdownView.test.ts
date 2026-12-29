import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { MarkdownView } from "./MarkdownView";

const render = (markdown: string) => renderToStaticMarkup(createElement(MarkdownView, {
  markdown, links: [{ kind: "registered", targetDocumentId: "one", title: "Note", type: null, shortId: "one",
    targetRevisionId: null, revisionNumber: null, repositoryName: null }],
}));

describe("문서 읽기", () => {
  it("빈 줄 없이 이어지는 제목과 본문, 인용, 번호 목록을 구분한다", () => {
    const html = render("# 제목\n*본문*\n\n> 인용\n\n1. 첫째");
    for (const value of ["<h2>제목</h2>", "<em>본문</em>", "<blockquote>", "<ol>"]) expect(html).toContain(value);
  });
  it("문서 링크는 일반 텍스트에서만 변환한다", () => {
    const html = render("**[[note]]** [[미확인]] `[[Note]]` [[[Note]]](https://example.com)\n\n~~~\n[[Note]]\n~~~");
    expect(html.match(/href="\/documents\/one"/g)).toHaveLength(1);
    expect(html.match(/\[\[Note\]\]/g)).toHaveLength(3);
    expect(html).toContain("<strong>미확인</strong>");
    expect(html).toContain('rel="noopener noreferrer"');
  });
  it("위키링크와 문서 경로만 아이콘이 있는 칩으로 표시하고 제목과 링크 서식을 유지한다", () => {
    const html = render('[[Note]]와 [**수정본**](/documents/two?revision=r "이전 기록") [도움말](/guide) [외부](https://example.com)');
    const [wiki, direct, guide, external] = html.match(/<a\b.*?<\/a>/g) ?? [];
    expect(wiki).toContain('href="/documents/one"');
    expect(direct).toContain('href="/documents/two?revision=r"');
    expect(direct).toContain('title="이전 기록"');
    expect(direct).toContain("<strong>수정본</strong>");
    for (const chip of [wiki, direct]) expect(chip).toMatch(/<svg [^>]*aria-hidden="true"/);
    for (const link of [guide, external]) expect(link).not.toContain("<svg");
    expect(external).toContain('target="_blank"');
  });
  it.each([
    "/documents/.", "/documents/..", "/documents/.#section", "/documents/..?x",
    "/documents/../repositories/one", "/documents/one/subpage", "/documents/?revision=r",
  ])(
    "문서 상세 경로가 아닌 %s 링크는 칩으로 표시하지 않는다", href => {
      const html = render("[이동](" + href + ")");
      expect(html).toContain('href="' + href + '">이동</a>');
      expect(html).not.toContain("<svg");
    },
  );
  it("GFM 표와 읽기 전용 체크리스트를 지원하고 HTML을 무시한다", () => {
    const html = render("| 열 |\n| --- |\n| 값 |\n\n- [x] 완료\n\n---\n\n<div>원시 HTML</div>");
    expect(html).toContain("<table>");
    expect(html).toContain("disabled");
    expect(html).toContain("<hr");
    expect(html).not.toContain("원시 HTML");
  });
});
