import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { translator } from "@/i18n/messages";
import { McpTab } from "./McpTab";

vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: translator("ko"), locale: "ko" }) }));
vi.mock("../../hooks/use-connect", () => ({ useConnections: () => ({ data: { clients: [] } }) }));
vi.mock("../ConnectedList/ConnectedList", () => ({ ConnectedList: () => null }));

it("모든 MCP 연결 탭에 로컬 로고를 표시한다", () => {
  const html = renderToStaticMarkup(createElement(McpTab, { repositoryId: "repo" }));
  const tabs = html.match(/<button[^>]*role="tab"[^>]*>.*?<\/button>/gs) ?? [];
  expect(tabs).toHaveLength(7);
  for (const tab of tabs) expect(tab).toMatch(/<img[^>]*assets/);
});
