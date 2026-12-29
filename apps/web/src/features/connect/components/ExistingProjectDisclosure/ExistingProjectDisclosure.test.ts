import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { findGuide } from "@/features/guide/guides";
import { ExistingProjectDisclosure } from "./ExistingProjectDisclosure";

const copy = vi.hoisted(() => vi.fn(({ label }: { label: string; prompt: string }) => label));
let locale: "ko" | "en";
vi.mock("../CliSetupPrompt/PromptCopyButton", () => ({ PromptCopyButton: copy }));
vi.mock("@/i18n/LocaleProvider", async () => {
  const { translator } = await import("@/i18n/messages");
  return { useLocale: () => ({ locale, t: translator(locale) }) };
});

it.each(["ko", "en"] as const)("offers both guide prompts in a closed disclosure (%s)", language => {
  locale = language;
  copy.mockClear();
  const html = renderToStaticMarkup(createElement(ExistingProjectDisclosure));
  expect(html).not.toMatch(/<details[^>]* open/);
  expect(html).toContain("<summary>" + (locale === "ko" ? "이미 진행하던 프로젝트 옮겨오기" : "Bring in an existing project"));
  expect(html).toContain(`href="/${locale}/docs/cli#existing-project"`);
  expect(html).toContain('target="_blank"');
  expect(html).toContain('rel="noopener"');
  const section = findGuide(["cli"])!.sections.find(s => s.id === "existing-project")!;
  expect(copy.mock.calls.map(([props]) => props.prompt)).toEqual(
    section.blocks.filter(block => block.kind === "code").map(block => block.text[locale]),
  );
  const labels = copy.mock.calls.map(([props]) => props.label);
  expect(labels).toHaveLength(2);
  if (locale === "ko") {
    expect(labels).toEqual(["프로젝트 결정 정리 프롬프트 복사하기", "대화 요약 프롬프트 복사하기"]);
  } else {
    expect(html).not.toMatch(/[가-힣]/);
    expect(labels.every(label => label.length > 0 && !/[가-힣]/.test(label))).toBe(true);
  }
});
