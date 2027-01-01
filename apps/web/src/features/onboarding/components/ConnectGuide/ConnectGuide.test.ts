import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { ConnectGuide } from "./ConnectGuide";

const query = vi.hoisted(() => vi.fn());
const getConnections = vi.hoisted(() => vi.fn());
const repositoryId = "3cd3df50-5d80-4868-b51c-fb63035ba35b";
vi.mock("@/features/connect/api", () => ({ connectApi: { getConnections } }));
vi.mock("@/features/repository/hooks/use-repository", () => ({
  useRepository: (id: string) => ({ data: { id, name: "스토어 개편" } }),
}));
vi.mock("@tanstack/react-query", () => ({ useQuery: query, useMutationState: () => [] }));
vi.mock("@/features/session/SessionProvider", () => ({ useSession: () => ({ id: "user" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ replace: vi.fn() }) }));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ t: translator("ko"), locale: "ko" }) };
});

const client = { kind: "cli", repositoryScope: "account", repositoryIds: [], scopes: ["documents:read", "candidates:submit"] };

function render(connected: boolean, hasAccess = false) {
  query.mockReturnValue({ data: { client: connected ? client : null, hasAccess }, refetch: vi.fn() });
  return renderToStaticMarkup(createElement(ConnectGuide, { method: "cli", repositoryId, picker: "/onboarding/connect?repository=" + repositoryId }));
}

it("leads with one prompt and keeps terminal setup collapsed without a one-time code", () => {
  const html = render(false);
  const [primary, secondary] = html.split("<details");
  expect(primary).toContain("프롬프트 복사하기");
  expect(primary).toContain("스토어 개편");
  expect(primary).toContain("브라우저 권한 승인");
  expect(primary).not.toContain("저장소는 AI 대화에서 골라요");
  expect(secondary).toContain("crowdians login --repo " + repositoryId);
  expect(secondary).toContain("crowdians link " + repositoryId);
  expect(primary).not.toMatch(/npm install|crowdians init|authorize|자동 확인을 멈췄어요/);
  expect(secondary).not.toMatch(/^[^>]*\bopen\b/);
  for (const text of ["터미널에서 직접 연결하기", "npm install -g @crowdians/cli", "crowdians login", "crowdians link " + repositoryId]) expect(secondary).toContain(text);
  expect(html).not.toMatch(/일회용|--code=|\/cli\/authorize/);
});

it("keeps local verification available after CLI sign-in", () => {
  const html = render(true);
  for (const text of ["CLI 인증 완료", "프로젝트 연결은 아직 확인하지 않았어요.", "홈으로 이동", "프로젝트 폴더 연결 확인", "crowdians link --show"]) expect(html).toContain(text);
  expect(html).not.toMatch(/프롬프트 복사하기|crowdians login|홈으로 이동하고 있어요/);
});

it("offers Home for existing access without claiming authorization just happened", () => {
  const html = render(false, true);
  expect(html).toContain("이미 인증한 CLI");
  expect(html).toContain('href="/home"');
  expect(html).not.toContain("CLI 인증 완료");
});

it("only advances for new renewable CLI access to the created repository", async () => {
  render(false);
  const { queryFn } = query.mock.lastCall![0];
  const grant = { ...client, id: "existing", renewable: true, expiresAt: "2099-01-01", createdAt: "2001-01-01" };
  const other = { ...grant, id: "other", repositoryScope: "selected", repositoryIds: ["other"] };
  const latest = { ...other, id: "new", repositoryIds: [repositoryId] };
  getConnections.mockResolvedValueOnce({ clients: [grant] })
    .mockResolvedValueOnce({ clients: [other, { ...latest, renewable: false }] })
    .mockResolvedValueOnce({ clients: [other, latest] });
  expect(await queryFn({})).toEqual({ client: undefined, hasAccess: true });
  expect(await queryFn({})).toEqual({ client: undefined, hasAccess: false });
  expect(await queryFn({})).toEqual({ client: latest, hasAccess: true });
});

it("offers five AI apps with logos and the server address", () => {
  query.mockReturnValue({ data: { mcpServerUrl: "https://example.org/mcp" } });
  const html = renderToStaticMarkup(createElement(ConnectGuide, { method: "claude", repositoryId, picker: "/onboarding/connect" }));
  expect(html.match(/role="tab"/g)).toHaveLength(5);
  expect(html).toContain("https://example.org/mcp");
  for (const logo of ["claude.svg", "openai.svg", "antigravity.svg", "muse.svg", "pickle.png"]) expect(html).toContain(logo);
});
