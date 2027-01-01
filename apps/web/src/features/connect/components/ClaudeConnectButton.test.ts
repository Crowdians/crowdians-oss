import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { findGuide } from "@/features/guide/guides";
import { ClaudeConnectButton } from "./ClaudeConnectButton";

it.each(["ko", "en"] as const)("opens the official Claude directory from the localized connection guide (%s)", locale => {
  const section = findGuide(["mcp"])!.sections.find(item => item.id === "claude");
  expect(section?.blocks.some(block => block.kind === "claude-connect")).toBe(true);
  const html = renderToStaticMarkup(createElement(ClaudeConnectButton, { locale }));
  expect(html).toContain('href="https://claude.ai/directory/crowdians"');
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener noreferrer"');
  expect(html).toContain(locale === "ko" ? "Claude에 연결하기" : "Connect to Claude");
});
