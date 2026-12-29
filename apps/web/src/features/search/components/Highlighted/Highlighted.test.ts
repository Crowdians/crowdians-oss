import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { Highlighted } from "./Highlighted";

const render = (text: string, term: string) => renderToStaticMarkup(createElement(Highlighted, { text, term }));

it("검색어의 모든 단어를 순서와 대소문자에 관계없이 강조한다", () => {
  expect(render("장바구니 API와 배송비, api", " 배송비 \t API ")).toBe("장바구니 <strong>API</strong>와 <strong>배송비</strong>, <strong>api</strong>");
});

it("겹치는 단어는 하나로 묶고 특수 문자는 그대로 찾는다", () => {
  expect(render("배송비 안내", "배송 배송비")).toBe("<strong>배송비</strong> 안내");
  expect(render("abcd", "abc bcd")).toBe("<strong>abcd</strong>");
  expect(render("C++ (초안)", "c++ (초안)")).toBe("<strong>C++</strong> <strong>(초안)</strong>");
});

it("빈 검색어와 공백, 빈 본문은 강조 없이 처리한다", () => {
  expect(render("본문", "")).toBe("본문");
  expect(render("본문", " \n ")).toBe("본문");
  expect(render("", "본문")).toBe("");
});
