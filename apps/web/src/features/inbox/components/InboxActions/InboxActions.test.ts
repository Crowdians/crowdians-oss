import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { translator } from "@/i18n/messages";
import { InboxEmptyState } from "./InboxActions";

const { connections, newCli, locale } = vi.hoisted(() => ({
  connections: vi.fn(), newCli: vi.fn(), locale: vi.fn(),
}));
vi.mock("@/features/connect/hooks/use-connect", () => ({ useConnections: connections }));
vi.mock("@/features/connect/hooks/use-new-cli", () => ({ useNewCli: newCli }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: locale }));
vi.mock("@/features/connect/components/CliSetupPrompt/CliSetupPrompt", () => ({
  CliSetupPrompt: ({ repositoryId }: { repositoryId?: string }) => `Prompt ${repositoryId ?? "global"}`,
}));

const cli = { kind: "cli", expiresAt: "2099-01-01", repositoryScope: "account", scopes: [] };
const mcp = { kind: "mcp", expiresAt: "2099-01-01", repositoryScope: "selected", repositoryIds: ["repo"] };
const result = (...clients: unknown[]) => ({ isSuccess: true, data: { clients } });
const render = (repositoryId?: string) => renderToStaticMarkup(createElement(InboxEmptyState, { repositoryId }));

beforeEach(() => {
  locale.mockReturnValue({ locale: "ko", t: translator("ko") });
  newCli.mockReturnValue({});
});

it.each([
  [cli, undefined], [cli, "repo"], [mcp, undefined], [mcp, "repo"],
] as const)("shows only the empty inbox when an active agent has access (%j, %s)", (agent, repositoryId) => {
  connections.mockReturnValue(result(agent));
  const html = render(repositoryId);
  expect(html).toContain("검토할 기록이 없어요");
  expect(html).toContain("에이전트가 새 기록을 보내면 여기에 모여요.");
  expect(html).not.toMatch(/연결|Prompt|CLI 시작하기/);
  expect(html).toMatch(/crowdians save.*crowdians submit/);
});

it.each([
  [result(), undefined], [result({ ...cli, expiresAt: "2020-01-01" }), "repo"], [result(mcp), "other"],
] as const)("offers setup for missing, expired or out-of-scope agents (%j, %s)", (data, repositoryId) => {
  connections.mockReturnValue(data);
  const html = render(repositoryId);
  expect(html).toContain("에이전트를 연결하고 작업 중에 결정한 내용을 기록해 보세요.");
  expect(html).toContain(`Prompt ${repositoryId ?? "global"}`);
  expect(html).toMatch(/검토할 기록이 없어요.*Prompt.*CLI 시작하기/);
  expect(html).not.toContain("에이전트가 새 기록을 보내면");
});

it("does not assume a missing connection while loading or after a failed check", () => {
  connections.mockReturnValue({ isPending: true });
  const loading = render();
  expect(loading).toContain("검토할 기록이 없어요");
  expect(loading).not.toMatch(/에이전트|Prompt/);
  connections.mockReturnValue({ isError: true });
  const failed = render();
  expect(failed).not.toContain("에이전트를 연결하고");
  expect(failed).toContain("Prompt global");
});

it("keeps newly authorized CLI progress without repeating the connection prompt", () => {
  connections.mockReturnValue(result(cli));
  newCli.mockReturnValue({ client: cli });
  const html = render("repo");
  expect(html).toMatch(/진행 상황.*프로젝트 폴더 연결 확인.*Prompt repo/);
  expect(html).not.toMatch(/에이전트를 연결하고|에이전트가 새 기록을 보내면/);
});

it("uses the same empty state rules in English", () => {
  locale.mockReturnValue({ locale: "en", t: translator("en") });
  connections.mockReturnValue(result(mcp));
  expect(render("repo")).toMatch(/Nothing to review.*New submissions from your agents will appear here/);
  expect(render("other")).toMatch(/Nothing to review.*Connect an agent to record decisions as you work/);
});
