import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { TypeChooser } from "./TypeChooser";

vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ t: translator("ko") }) };
});

it("유형별 가능성을 보여 주고 사용자가 선택한 유형을 유지한다", () => {
  const html = renderToStaticMarkup(createElement(TypeChooser, {
    probabilities: { proposal: 0.83, decision: 0.17 }, suggested: "proposal", value: "decision", pending: false, onChange: vi.fn(),
  }));
  expect(html).toMatch(/value="proposal"(?:(?!<\/label>).)*>83%</);
  expect(html).toMatch(/value="decision"(?:(?!<\/label>).)*>17%</);
  expect(html).toMatch(/value="proposal"(?:(?!<\/label>).)*>추천</);
  expect(html.match(/>추천</g)).toHaveLength(1);
  expect(html).toContain("숫자는 AI가 추정한 유형별 가능성이에요.");
  expect(html).toMatch(/<input(?=[^>]*checked="")(?=[^>]*value="decision")/);
});

it("가능성이 비슷하면 서버가 추천한 유형을 맨 앞에 둔다", () => {
  const html = renderToStaticMarkup(createElement(TypeChooser, {
    probabilities: { proposal: 0.442, decision: 0.438, evidence: 0.12 }, suggested: "decision", value: "decision", pending: false, onChange: vi.fn(),
  }));
  const order = [...html.matchAll(/name="document-type"[^>]* value="(\w+)"/g)].map(match => match[1]);
  expect(order).toEqual(["decision", "proposal", "evidence"]);
  expect(html).toMatch(/value="decision"(?:(?!<\/label>).)*>추천<(?:(?!<\/label>).)*>44%</);
});
