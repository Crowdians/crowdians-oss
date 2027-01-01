import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { findGuide } from "@/features/guide/guides";
import { ConnectionLinks } from "./ConnectionLinks";

it.each(["ko", "en"] as const)("offers live connection paths in %s", locale => {
  const html = renderToStaticMarkup(createElement(ConnectionLinks, { locale }));
  expect(html).toContain('href="https://claude.ai/directory/crowdians"');
  for (const id of ["muse", "pickle", "codex", "antigravity"]) {
    expect(html).toContain(`href="/${locale}/docs/mcp#${id}"`);
    const section = findGuide(["mcp"])!.sections.find(item => item.id === id);
    expect(section?.blocks.some(block => (block.kind === "code" || block.kind === "prompt") && block.text[locale].includes("{url}"))).toBe(true);
  }
  expect(html).not.toMatch(/codex:|antigravity:|crowdians-plugins/);
});
