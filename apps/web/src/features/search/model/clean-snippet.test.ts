import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Highlighted } from "../components/Highlighted/Highlighted";
import { cleanSnippet } from "./clean-snippet";

it("keeps readable labels and removes Markdown from excerpts", () => {
  const snippet = "## [[결정]]\n- [x] **배송비**\n2. __가격__ *표시* _위치_\n> [문서](https://example.org/a(b)) ~~이전~~";
  expect(cleanSnippet(snippet)).toBe("결정 배송비 가격 표시 위치 문서 이전");
  expect(cleanSnippet("… ## 설정 [[일부")).toBe("… 설정 일부");
});

it("preserves code contents, identifiers and literal punctuation", () => {
  expect(cleanSnippet("```ts\nuser_id = 2 * 3\n```\n`foo__bar` `__init__` C# #tag")).toBe("user_id = 2 * 3 foo__bar __init__ C# #tag");
});

it("strips truncated Markdown link fragments at excerpt boundaries", () => {
  expect(cleanSnippet("…텍스트](https://example.org/very-long-url) 본문")).toBe("…텍스트 본문");
  expect(cleanSnippet("본문 [문서](https://example.org/cut")).toBe("본문 문서");
});

it("highlights across formatting boundaries and escapes HTML", () => {
  const text = cleanSnippet("## **Ship**ping [[Shipping]] <b>");
  const html = renderToStaticMarkup(createElement(Highlighted, { text, term: "shipping" }));
  expect(html).toBe("<strong>Shipping</strong> <strong>Shipping</strong> &lt;b&gt;");
});
