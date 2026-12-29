import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { TimelineSummary } from "./TimelineSummary";

vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ t: translator("ko") }) };
});

it("링크 필터 요약에 생성·수정 통계를 0으로 표시하지 않는다", () => {
  const html = renderToStaticMarkup(createElement(TimelineSummary, {
    counts: { linked: 1 }, agents: {}, filters: { event: "linked", type: "question" },
  }));
  expect(html).toContain("최근 30일 · 필터 결과");
  expect(html).toContain("링크 추가");
  expect(html).not.toContain("문서 생성");
  expect(html).not.toContain("작성자별 생성·수정");
});
