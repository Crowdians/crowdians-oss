import { MCP_APPS } from "../connect/model/mcp-apps";
import { describe, expect, it } from "vitest";
import { findGuide, guideHref, guides, type Block } from "./guides";

/** 화면에 보이는 문구를 표시 기호 없이 모은다. */
function copyOf(blocks: Block[], locale: "ko" | "en"): string {
  return blocks.flatMap(block => block.kind === "steps" ? block.items.map(item => item[locale])
    : "text" in block ? [("title" in block ? block.title[locale] + " " : "") + block.text[locale]] : []).join(" ").replace(/\*\*|`/g, "");
}

describe("public guides", () => {
  it("rejects unknown or malformed paths", () => {
    expect(findGuide(["cli","extra"])).toBeUndefined();
    expect(findGuide(["unknown"])).toBeUndefined();
    expect(findGuide()?.slug).toBe("");
    expect(findGuide(["features/repositories"])).toBeUndefined();
    expect(findGuide(["features", "ai", "extra"])).toBeUndefined();
    expect(findGuide(["features", "unknown"])).toBeUndefined();
  });

  it("lists the five localized features in order between getting started and CLI", () => {
    const names = ["repositories", "capture", "inbox", "links", "ai"];
    const features = guides.filter(guide => guide.group);
    expect(guides.slice(1, 6)).toEqual(features);
    expect(guides[6]?.slug).toBe("cli");
    expect(features.map(guideHref)).toEqual(names.map(name => "/docs/features/" + name));
    for (const guide of features) {
      expect(findGuide(guide.slug.split("/"))).toBe(guide);
      expect(guide.group).toEqual({ ko: "주요 기능", en: "Features" });
      for (const locale of ["ko", "en"] as const) {
        expect(guide.title[locale].trim()).toBeTruthy();
        expect(guide.intro[locale].trim()).toBeTruthy();
        for (const section of guide.sections) {
          expect(section.heading[locale].trim()).toBeTruthy();
          for (const block of section.blocks) {
            if ("text" in block) expect(block.text[locale].trim()).toBeTruthy();
            if (block.kind === "row") expect(block.label[locale].trim()).toBeTruthy();
          }
        }
      }
    }
  });

  it.each(["ko", "en"] as const)("explains desktop routing and manual submission (%s)", locale => {
    const desktop = findGuide(["mcp"])!.sections.find(section => section.id === "desktop")!;
    const copy = copyOf(desktop.blocks, locale);
    for (const command of ["@crowdians/mcp@1.0.0", "crowdians init --no-agent", "crowdians-mcp --json", "--codex", "crowdians list --unsent", "crowdians submit <ID>"])
      expect(copy).toContain(command);
    expect(copy).toContain(locale === "ko" ? "실패해도 원격으로 전송하지" : "never fall back to uploading");
  });

  it("gives every app tab its own section and keeps the shared anchors", () => {
    const mcp = findGuide(["mcp"])!;
    const tabs = mcp.tabs!.map(tab => tab.id);
    expect(tabs).toEqual(["pickle", "muse", "claude", "codex", "antigravity", "grok", "desktop"]);
    expect(tabs).toContain(mcp.initialTab);
    for (const id of tabs) expect(mcp.sections.find(section => section.id === id)?.view).toBe(id);
    for (const id of ["quick-record", "troubleshooting"]) expect(mcp.sections.some(section => section.id === id)).toBe(true);
  });

  it.each(["ko", "en"] as const)("matches the Pickle and Muse setup prompts in Connect (%s)", locale => {
    const sections = findGuide(["mcp"])!.sections;
    const url = "https://mcp.example.org/mcp";
    for (const id of ["pickle", "muse"]) {
      const section = sections.find(item => item.id === id)!;
      const prompt = section.blocks.find(block => block.kind === "prompt")!.text[locale];
      const app = MCP_APPS.find(item => item.id === id)!;
      expect(prompt.replaceAll("{url}", url)).toBe(app.steps(url, locale)[0]!.command);
      const steps = copyOf(section.blocks, locale);
      expect(steps).toMatch(locale === "ko" ? /승인하세요.*설정 → 연결.*간편 기록/ : /approve.*Settings → Connections.*Quick record/);
      expect(steps).toContain(id === "pickle"
        ? (locale === "ko" ? "승인했어" : "I approved it")
        : (locale === "ko" ? "이 사이트 항상 허용" : "Always allow this site"));
    }
    const example = sections.find(item => item.id === "quick-record")!.blocks.find(block => block.kind === "prompt");
    expect(example?.text[locale]).toBe(locale === "ko" ? "기록해줘" : "Record this");
  });

  it.each(["ko", "en"] as const)("explains the init choices and what happens without an agent (%s)", locale => {
    const init = copyOf(findGuide(["cli"])!.sections.find(section => section.id === "init")!.blocks, locale);
    expect(init).toMatch(/crowdians init.*Enter.*Space.*auto.*crowdians agent/);
    expect(init).toContain(locale === "ko" ? "AI를 연결해야 자동으로 기록돼요" : "Automatic recording needs an agent");
  });

  it("keeps the release install instructions independent of a source checkout", () => {
    const install = findGuide(["cli"])?.sections.find(section => section.id === "install")?.blocks;
    expect(install?.filter(b => b.kind === "code").map(b => b.text.ko)).toEqual(["npm install -g @crowdians/cli"]);
    expect(JSON.stringify(guides)).not.toMatch(/npm link|export CROWDIANS_|mcp\.crowdians\.com/);
  });

  it.each(["ko", "en"] as const)("limits the Codex approval check to supported CLI versions (%s)", locale => {
    const paragraphs = findGuide(["cli"])!.sections.flatMap(section =>
      section.blocks.flatMap(block => block.kind === "note" ? [copyOf([block], locale)] : []));
    const check = paragraphs.find(text => text.includes("--check-codex"));
    expect(check).toContain(locale === "ko" ? "0.1.4 미만" : "Below CLI 0.1.4");
    expect(check).toMatch(/\/hooks.*0\.1\.4.*--check-codex.*not_loaded.*Hooks.*needs_review.*\/hooks/);
  });

  it.each(["ko", "en"] as const)("offers separate project and past chat prompts (%s)", locale => {
    const section = findGuide(["cli"])!.sections.find(s => s.id === "existing-project")!;
    const prompts = section.blocks.filter(b => b.kind === "prompt").map(b => b.text[locale]);
    expect(prompts).toHaveLength(2);
    expect(prompts[0]).not.toMatch(/최대 6개|up to 6/);
    expect(prompts[0]).toContain("crowdians submit");
    expect(prompts[0]).toContain(locale === "ko" ? "원본 파일 경로" : "original file path");
    expect(prompts[0]).toContain(locale === "ko" ? "로컬 후보" : "local Crowdians drafts");
    expect(prompts[0]).toContain("--link");
    expect(prompts[0]).toContain(locale === "ko" ? "문제·질문·근거·제안·결정·결과" : "problems, questions, evidence, proposals, decisions and results");
    expect(prompts[1]).toContain(locale === "ko" ? "문제·질문·근거·제안·결정·결과" : "problems, questions, evidence, proposals, decisions and results");
    expect(prompts[1]).toContain(locale === "ko" ? "이유" : "reasons");
  });

  it("offers a web-only path next to the AI path", () => {
    const ids = findGuide()!.tabs!.map(tab => tab.id);
    expect(ids).toEqual(["web", "first"]);
    expect(JSON.stringify(findGuide()!.sections[0])).toContain("/repositories?create=document");
  });

  it.each(["ko", "en"] as const)("resolves internal guide links (%s)", locale => {
    const links = (blocks: Block[]): string[] => blocks.flatMap(block => {
      if (block.kind === "link") return [block.link.href];
      if (block.kind === "card") return [block.href];
      if (block.kind === "more") return links(block.blocks);
      if (block.kind === "steps") return block.items.flatMap(item => links([{ kind: "p", text: item }]));
      return "text" in block ? [...block.text[locale].matchAll(/\]\(([^)]+)\)/g)].map(match => match[1]!) : [];
    });
    const hrefs = guides.flatMap(guide => guide.sections.flatMap(section => links(section.blocks)));
    expect(hrefs).toContain("/docs/cli#submit");
    for (const href of hrefs) {
      if (!/^\/docs(?:\/|#|$)/.test(href)) continue;
      const [path, hash] = href.split("#");
      const target = findGuide(path!.split("/").slice(2));
      expect(target).toBeDefined();
      if (hash) expect(target?.sections.some(s => s.id === hash)).toBe(true);
    }
  });

  it("links the MCP guide to the Glama connector listing in both locales", () => {
    const directory = findGuide(["mcp"])!.sections.find(section => section.id === "server")!;
    const link = directory.blocks.find(block => block.kind === "link");
    expect(link?.kind).toBe("link");
    if (link?.kind === "link") {
      expect(link.link.href).toBe("https://glama.ai/mcp/connectors/com.crowdians/mcp");
      expect(link.link.label.ko.trim()).toBeTruthy();
      expect(link.link.label.en.trim()).toBeTruthy();
    }
  });
});

it.each(guides)("provides localized search copy for /docs/$slug", guide => {
  for (const locale of ["ko", "en"] as const) {
    expect(guide.seoTitle?.[locale].trim()).toBeTruthy();
    const length = guide.seoDescription?.[locale].length;
    expect(length).toBeGreaterThanOrEqual(locale === "ko" ? 70 : 120);
    expect(length).toBeLessThanOrEqual(locale === "ko" ? 95 : 155);
  }
});
