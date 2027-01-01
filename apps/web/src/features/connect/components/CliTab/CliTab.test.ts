import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { CliTab } from "./CliTab";

vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ locale: "ko", t: translator("ko") }) };
});
const clients: { kind: string; repositoryScope: string; expiresAt: string }[] = [];
vi.mock("../../hooks/use-connect", () => ({ useConnections: () => ({ data: { clients } }) }));
vi.mock("@/features/repository/hooks/use-repository", () => ({
  useRepository: (id: string) => ({ data: { id, name: "Test project" } }),
}));
vi.mock("../ConnectedList/ConnectedList", () => ({ ConnectedList: () => "Connected CLI" }));

afterEach(() => { clients.length = 0; });

it("shows the prompt before manual setup and keeps the retrieval step", () => {
  const html = renderToStaticMarkup(createElement(CliTab, { repositoryId: "repo" }));
  const labels = ["연결하기", "AI에게 프롬프트 붙여넣기", "프롬프트 복사하기", "연결 순서", "로컬 자동 기록", "터미널에서 직접 연결하기", "npm install -g @crowdians/cli", "crowdians login", "crowdians link repo", "crowdians link --show", "이미 진행하던 프로젝트 옮겨오기", "첫 후보 만들고 제출하기", "불러오기", "에이전트에게 이렇게 물어보세요"];
  const positions = labels.map(label => html.indexOf(label));
  expect(positions.every((p, i) => p >= 0 && (i === 0 || p > positions[i - 1]!))).toBe(true);
  expect(html).not.toMatch(/Connected CLI|진행 상황/);
  expect(html).toContain("/docs/cli#drafts");
  expect(html).toContain("crowdians --version");
  expect(html).toContain("검토함에 올려줘");
  expect(html).toContain("crowdians mode off");
});

it("shows active connections above the setup instructions", () => {
  clients.push({ kind: "cli", repositoryScope: "account", expiresAt: "2099-01-01" });
  const html = renderToStaticMarkup(createElement(CliTab, { repositoryId: "repo" }));
  expect(html.indexOf("Connected CLI")).toBeGreaterThanOrEqual(0);
  expect(html.indexOf("Connected CLI")).toBeLessThan(html.indexOf("프롬프트 복사하기"));
});
