import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, it, vi } from "vitest";
import { accountSetupPrompt, deviceCodePrompt, setupPrompt } from "@/features/landing/setup/prompt";
import { RepositoryConnectGuide } from "@/features/repository/components/RepositoryConnectGuide/RepositoryConnectGuide";
import { CliTab } from "../CliTab/CliTab";
import { BrowserHelp } from "./BrowserHelp";
import { CliSetupPrompt } from "./CliSetupPrompt";
import { CliSteps } from "./CliSteps";

const repositoryId = "3cd3df50-5d80-4868-b51c-fb63035ba35b";
const repositoryName = 'Project "Alpha"';
const { button, locale, clients } = vi.hoisted(() => ({
  clients: [] as { id: string; kind: string; repositoryScope: string; expiresAt: string }[],
  button: vi.fn(({ children }: { children: ReactNode; onClick: () => Promise<void> }) => children),
  locale: { current: "ko" as "ko" | "en" },
}));
vi.mock("@/components/ui/Button/Button", () => ({ Button: button }));
vi.mock("../../hooks/use-connect", () => ({ useConnections: () => ({ data: { clients } }) }));
vi.mock("@/features/repository/hooks/use-repository", () => ({
  useRepository: (id: string) => ({ data: { id, name: repositoryName } }),
}));
vi.mock("../ConnectedList/ConnectedList", () => ({ ConnectedList: () => null }));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ locale: locale.current, t: translator(locale.current) }) };
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  button.mockClear();
  clients.length = 0;
});

it.each(["ko", "en"] as const)("copies the localized public setup prompt in one click (%s)", async language => {
  const origin = "https://web.example.org";
  vi.stubEnv("SETUP_ORIGIN", origin);
  locale.current = language;
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const onStart = vi.fn();
  const html = renderToStaticMarkup(createElement(CliSetupPrompt, { onStart }));
  expect(html).toContain(language === "ko" ? "AI에게 프롬프트 붙여넣기" : "Paste a prompt into your AI agent");
  expect(html).toContain(language === "ko" ? ">프롬프트 복사하기<" : ">Copy prompt<");
  expect(html).toContain(language === "ko" ? "전체 프롬프트 보기" : "View full prompt");
  expect(html).not.toContain("#existing-project");
  expect(html).toContain('aria-live="polite"');
  expect(html).not.toContain("추천");
  expect(button.mock.calls[0]![0]).toMatchObject({
    "aria-label": language === "ko" ? "프롬프트 복사하기" : "Copy prompt",
  });
  await button.mock.calls[0]![0].onClick();
  expect(onStart).toHaveBeenCalledExactlyOnceWith("ai");
  expect(writeText).toHaveBeenCalledExactlyOnceWith(accountSetupPrompt(language, origin));
});

it("does not send an unpublished guide URL to an agent", async () => {
  vi.stubEnv("SETUP_ORIGIN", "");
  locale.current = "en";
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  renderToStaticMarkup(createElement(CliSetupPrompt));
  await button.mock.calls[0]![0].onClick();
  expect(writeText).toHaveBeenCalledWith(expect.stringContaining("crowdians init"));
  expect(writeText.mock.calls[0]![0]).not.toMatch(/setup.*md|--code=|[가-힣]/);
});

it.each([
  ["ko", "https://web.example.org", "overview"],
  ["en", "https://web.example.org", "tab"],
  ["ko", "", "tab"],
  ["en", "", "overview"],
] as const)("copies the target repository and command (%s, %s, %s)", async (language, origin, screen) => {
  vi.stubEnv("SETUP_ORIGIN", origin);
  locale.current = language;
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  renderToStaticMarkup(screen === "overview"
    ? createElement(RepositoryConnectGuide, { repositoryId, repositoryName })
    : createElement(CliTab, { repositoryId }));
  await button.mock.calls[0]![0].onClick();
  const prompt = writeText.mock.calls[0]![0];
  expect(prompt).toContain(`${JSON.stringify(repositoryName)} (${repositoryId})`);
  expect(prompt).toContain("crowdians link --show");
  expect(prompt).toContain(`crowdians login --repo ${repositoryId}`);
  expect(prompt).toContain(`crowdians init --repo ${repositoryId}`);
  expect(prompt).toContain(language === "ko" ? "대상 저장소" : "target repository");
  expect(prompt).not.toMatch(/--code=|\{\d\}/);
  expect(prompt).not.toContain(setupPrompt(language, origin));
  if (origin) expect(prompt).toContain(origin + (language === "ko" ? "/setup.ko.md" : "/setup.md"));
  else expect(prompt).not.toMatch(/setup.*md/);
  if (language === "en") expect(prompt).not.toMatch(/[가-힣]/);
});

it("keeps the repository UUID when its name is unavailable", async () => {
  vi.stubEnv("SETUP_ORIGIN", "");
  locale.current = "en";
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  renderToStaticMarkup(createElement(CliSetupPrompt, { repositoryId }));
  await button.mock.calls[0]![0].onClick();
  expect(writeText.mock.calls[0]![0]).toContain(`crowdians init --repo ${repositoryId}`);
  expect(writeText.mock.calls[0]![0]).not.toContain("undefined");
});

it.each(["ko", "en"] as const)("offers browser help only after copying and drops the waiting guide once signed in (%s)", language => {
  locale.current = language;
  const text = (props: object) => renderToStaticMarkup(createElement(CliSetupPrompt, props));
  const help = language === "ko" ? "브라우저가 열리지 않았어요" : "My browser didn’t open";
  const steps = language === "ko" ? "연결 순서" : "Connection steps";
  expect(text({ repositoryId })).toContain(steps);
  expect(text({ repositoryId })).not.toContain(help);
  expect(text({ repositoryId, authenticated: true })).not.toContain(steps);
  expect(text({ repositoryId })).not.toMatch(/<dialog|<details[^>]*\bopen\b/);
  if (language === "en") expect(text({ repositoryId })).not.toMatch(/[가-힣]/);
});

it.each([undefined, repositoryId])("points to the existing link first and copies the code prompt only on request (%s)", async target => {
  locale.current = "ko";
  const writeText = vi.fn();
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  const html = renderToStaticMarkup(createElement(BrowserHelp, { repositoryId: target }));
  expect(html).toContain("AI 대화창이나 터미널에 나온 링크를 여세요");
  expect(html.indexOf("AI 대화창이나 터미널에 나온 링크를 여세요")).toBeLessThan(html.indexOf("프롬프트 복사하기"));
  expect(html).not.toMatch(/<a |href=/);
  expect(writeText).not.toHaveBeenCalled();
  await button.mock.calls[0]![0].onClick();
  expect(writeText).toHaveBeenCalledExactlyOnceWith(deviceCodePrompt("ko", target));
});

it("never marks the project connection as finished after CLI sign-in", () => {
  locale.current = "ko";
  const client = { repositoryScope: "account", repositoryIds: [], scopes: ["documents:read", "candidates:submit"] } as never;
  const html = renderToStaticMarkup(createElement(CliSteps, { repository: true, client }));
  expect(html.match(/data-state="done"/g)).toHaveLength(2);
  expect(html).toMatch(/data-state="current".*프로젝트 폴더 연결 확인.*AI 대화에서 연결된 저장소 이름을 확인하세요\./);
  expect(html).toContain("모든 저장소 · 권한 2개");
});

it.each(["ko", "en"] as const)("shows the next terminal command after direct sign-in (%s)", language => {
  locale.current = language;
  const client = { repositoryScope: "account", repositoryIds: [], scopes: ["documents:read"] } as never;
  const html = renderToStaticMarkup(createElement(CliSteps, { repository: true, client, terminal: true }));
  expect(html).toMatch(/data-state="current".*init.*crowdians link --show/);
  expect(html).not.toContain("AI");
  if (language === "en") expect(html).not.toMatch(/[가-힣]/);
});
