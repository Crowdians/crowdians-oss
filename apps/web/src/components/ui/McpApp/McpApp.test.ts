import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { mcpIdentity, type McpIdentity } from "@/lib/mcp-identity";
import { AgentIcon } from "../AgentIcon/AgentIcon";
import { McpIcon } from "./McpApp";

const icon = (app: McpIdentity) => renderToStaticMarkup(createElement(McpIcon, { app }));

it.each([
  ["codex", "codex-color.svg"], ["antigravity", "antigravity.svg"], ["claude", "claude.svg"],
  ["grok-bot", "cursor-dark.svg"], ["muse", "muse.svg"], ["muse-code", "muse.svg"],
])("등록 키 %s가 표시 이름보다 우선한다", (key, asset) => {
  expect(icon(mcpIdentity("Other", true, key))).toContain(asset);
});

it.each([
  ["chatgpt.com", "openai.svg"], ["claude.ai", "claude.svg"], ["cursor.com", "cursor.svg"],
  ["antigravity.google", "antigravity.svg"], ["Codex", "codex-color.svg"], ["ChatGPT", "openai.svg"], ["Claude Code", "claude-code.png"],
  ["Muse", "muse.svg"], ["피클", "pickle.png"], ["Cursor", "cursor.svg"],
])("미확인 앱 %s의 로고는 검증 상태를 바꾸지 않는다", (name, asset) => {
  const app = mcpIdentity(name, false);
  expect(icon(app)).toContain(asset);
  expect(app.key).toBeNull();
});

it("이름 일부만 일치하면 공용 아이콘을 유지한다", () => {
  expect(icon(mcpIdentity("chatgpt.com.evil.example", false))).not.toContain("<img");
  expect(icon(mcpIdentity("Codex Helper"))).not.toContain("<img");
});

it("Cursor 로고에 대체 텍스트를 제공하고 장식용일 때만 생략한다", () => {
  expect(renderToStaticMarkup(createElement(AgentIcon, { agent: "cursor" }))).toContain('alt="Cursor"');
  expect(icon(mcpIdentity("cursor.com", false))).not.toContain('alt="Cursor"');
});
