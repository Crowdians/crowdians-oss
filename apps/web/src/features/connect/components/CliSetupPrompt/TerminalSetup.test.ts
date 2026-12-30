import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { CliCommands } from "../CliCommands/CliCommands";
import { CliSetupPrompt } from "./CliSetupPrompt";

const { disclosure } = vi.hoisted(() => ({
  disclosure: vi.fn((props: { title: string; onOpen?: () => void; children: ReactNode }) => props.children),
}));
vi.mock("./SetupDisclosure", () => ({ SetupDisclosure: disclosure }));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ locale: "ko", t: translator("ko") }) };
});

const repositoryId = "3cd3df50-5d80-4868-b51c-fb63035ba35b";
const commands = (html: string) => [...html.matchAll(/<pre[^>]*><span[^>]*>([^<]+)</g)].map(match => match[1]);

beforeEach(() => { disclosure.mockClear(); });

it("저장소 화면에서 직접 로그인과 초기화에 같은 대상을 사용한다", () => {
  expect(commands(renderToStaticMarkup(createElement(CliSetupPrompt, { repositoryId })))).toEqual([
    "npm install -g @crowdians/cli", `crowdians login --repo ${repositoryId}`, "crowdians init --repo " + repositoryId, "crowdians link --show",
  ]);
  expect(commands(renderToStaticMarkup(createElement(CliSetupPrompt)))).toContain("crowdians login");
});

it("직접 연결할 때 CLI 버전과 관계없이 Codex 훅을 수동 검토하도록 안내한다", () => {
  const html = renderToStaticMarkup(createElement(CliCommands, { repositoryId }));
  expect(html).toMatch(/Hooks.*\/hooks.*crowdians hook codex.*UserPromptSubmit.*Stop.*새 세션/);
  expect(html).not.toContain("--check-codex");
});

it("터미널 안내를 열면 인증 확인을 시작하고, 이미 확인했으면 다시 시작하지 않는다", () => {
  const onStart = vi.fn();
  renderToStaticMarkup(createElement(CliSetupPrompt, { repositoryId, onStart }));
  expect(onStart).not.toHaveBeenCalled();
  disclosure.mock.calls[0]![0].onOpen!();
  expect(onStart).toHaveBeenCalledWith("terminal");
  disclosure.mockClear();
  renderToStaticMarkup(createElement(CliSetupPrompt, { repositoryId, onStart, authenticated: true }));
  expect(disclosure.mock.calls[0]![0].onOpen).toBeUndefined();
});

it("offers only init and verification after approval", () => {
  const html = renderToStaticMarkup(createElement(CliCommands, { repositoryId, initOnly: true }));
  expect(commands(html)).toEqual(["crowdians init --repo " + repositoryId, "crowdians link --show"]);
});
