import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { readAuthor, type AuthorDto } from "@/lib/authorship";
import { Author, RecordingTool } from "./Author";

vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ t: translator("ko") }) };
});

const render = (data: AuthorDto) => renderToStaticMarkup(createElement(Author, readAuthor(data)));

it("작성자 옆에 제출 경로를 붙이지 않고 개별 수정본의 작성자를 보여 준다", () => {
  const unknown = render({ agent: "unknown", source: "cli" });
  expect(unknown).not.toContain("CLI");
  expect(unknown).toContain("알 수 없음");
  expect(unknown).not.toContain("직접 작성");
  const reviewed = render({ agent: "human", source: "cli" });
  expect(reviewed).not.toContain("CLI");
  expect(reviewed).toContain("사용자");
  expect(reviewed).not.toContain("직접 작성");
  expect(render({ agent: "human", source: null })).toContain("직접 작성");
  expect(render({ agent: "codex", source: "cli" })).toContain("Codex");
  expect(render({ agent: "unknown", source: "mcp", mcp_client_name: "Other App" })).toContain("미확인 앱");
});

it("Codex 로고와 MCP 검증 경고를 독립적으로 표시한다", () => {
  const codex = { agent: "unknown", source: "mcp", mcp_client_name: "Codex", mcp_app_key: "codex" } as const;
  for (const verified of [true, false]) {
    const html = render({ ...codex, mcp_verified: verified });
    expect(html).toContain("codex-color.svg");
    expect(html.includes("미확인 앱")).toBe(!verified);
  }
  expect(render({ agent: "codex", source: "cli" })).toContain("codex-color.svg");
});

it("shows the explicit origin and only names a different tool in details", () => {
  const dto = { agent: "codex", origin_provider: "chatgpt" } as const;
  expect(render(dto)).toContain("ChatGPT");
  expect(render(dto)).toContain("openai.svg");
  expect(render(dto)).not.toContain("Codex");
  expect(renderToStaticMarkup(createElement(RecordingTool, readAuthor(dto)))).toContain("기록 도구: Codex");
  expect(renderToStaticMarkup(createElement(RecordingTool, { agent: "codex", originProvider: "codex" }))).toBe("");
});
