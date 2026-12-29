import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { RepositoryConnectGuide } from "./RepositoryConnectGuide";

const connections = vi.hoisted(() => vi.fn());
vi.mock("@/features/connect/hooks/use-connect", () => ({ useConnections: connections }));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ locale: "ko", t: translator("ko") }) };
});

const cli = { kind: "cli", repositoryScope: "account", expiresAt: "2099-01-01" };
it.each([
  [[], false],
  [[{ ...cli, kind: "mcp" }], false],
  [[{ ...cli, expiresAt: "2001-01-01" }], false],
  [[{ ...cli, repositoryScope: "selected", repositoryIds: ["other"] }], false],
  [[{ ...cli, repositoryScope: "selected", repositoryIds: ["repo"] }], true],
  [[cli], true],
] as const)("checks CLI access for this repository (%j)", (clients, connected) => {
  connections.mockReturnValue({ data: { clients } });
  const html = renderToStaticMarkup(createElement(RepositoryConnectGuide, { repositoryId: "repo" }));
  expect(html).toContain('href="/repositories/repo/documents/new"');
  expect(html).not.toContain("aria-haspopup");
  expect(html.includes("이 저장소에 연결하기")).toBe(true);
  const [collapsed, extra] = html.slice(html.indexOf("<details")).split("</details>");
  expect(collapsed).toContain("crowdians login");
  expect(extra).toContain("이미 진행하던 프로젝트 옮겨오기");
  expect(html.split("</details>").at(-1)!.includes("crowdians init --repo repo")).toBe(connected);
  expect(html.slice(0, html.indexOf("<details"))).not.toMatch(/npm install|crowdians (login|init)/);
});

it("keeps direct document creation available while grants are loading", () => {
  connections.mockReturnValue({ isPending: true });
  const html = renderToStaticMarkup(createElement(RepositoryConnectGuide, { repositoryId: "repo" }));
  expect(html).toContain("/repositories/repo/documents/new");
  expect(html).not.toMatch(/이 저장소에 연결하기|crowdians init/);
});
