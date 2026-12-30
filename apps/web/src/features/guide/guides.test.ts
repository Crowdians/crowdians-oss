import { MCP_APPS } from "../connect/model/mcp-apps";
import { describe, expect, it } from "vitest";
import { findGuide, guideHref, guides } from "./guides";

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
    const copy = desktop.blocks.flatMap(block => "text" in block ? [block.text[locale]] : []).join(" ");
    for (const command of ["@crowdians/mcp@1.0.0", "crowdians init --no-agent", "crowdians-mcp --json", "--codex", "crowdians list --unsent", "crowdians submit <ID>"])
      expect(copy).toContain(command);
    expect(copy).toContain(locale === "ko" ? "실패해도 원격으로 전송하지" : "never fall back to uploading");
  });

  it("links each remote app, local setup and first-record help from the MCP introduction", () => {
    const [start] = findGuide(["mcp"])!.sections;
    const links = start!.blocks.flatMap(block => block.kind === "step" ? block.links.map(link => link.href) : []);
    for (const id of ["pickle", "muse", "claude", "codex", "antigravity", "grok", "desktop", "quick-record", "troubleshooting"])
      expect(links).toContain("/docs/mcp#" + id);
  });

  it.each(["ko", "en"] as const)("matches the Pickle and Muse setup prompts in Connect (%s)", locale => {
    const sections = findGuide(["mcp"])!.sections;
    const url = "https://mcp.example.org/mcp";
    for (const id of ["pickle", "muse"]) {
      const section = sections.find(item => item.id === id)!;
      const prompt = section.blocks.find(block => block.kind === "code")!.text[locale];
      const app = MCP_APPS.find(item => item.id === id)!;
      expect(prompt.replaceAll("{url}", url)).toBe(app.steps(url, locale)[0]!.command);
      const steps = section.blocks.flatMap(block => block.kind === "p" ? [block.text[locale]] : []).join(" ");
      expect(steps).toMatch(locale === "ko" ? /승인하세요.*설정 → 연결.*간편 기록/ : /approve.*Settings → Connections.*Quick record/);
      expect(steps).toContain(id === "pickle"
        ? (locale === "ko" ? "승인했어" : "I approved it")
        : (locale === "ko" ? "이 사이트 항상 허용" : "Always allow this site"));
    }
    const example = sections.find(item => item.id === "quick-record")!.blocks.find(block => block.kind === "code");
    expect(example?.text[locale]).toBe(locale === "ko" ? "기록해줘" : "Record this");
  });

  it("keeps the release install instructions independent of a source checkout", () => {
    const install = findGuide(["cli"])?.sections[0]?.blocks;
    expect(install?.filter(b => b.kind === "code").map(b => b.text.ko)).toEqual(["npm install -g @crowdians/cli"]);
    expect(JSON.stringify(guides)).not.toMatch(/npm link|export CROWDIANS_|mcp\.crowdians\.com/);
  });

  it.each(["ko", "en"] as const)("limits the Codex approval check to supported CLI versions (%s)", locale => {
    const paragraphs = findGuide(["cli"])!.sections.flatMap(section =>
      section.blocks.flatMap(block => block.kind === "p" ? [block.text[locale]] : []));
    const check = paragraphs.find(text => text.includes("--check-codex"));
    expect(check).toContain(locale === "ko" ? "0.1.4 미만" : "Below CLI 0.1.4");
    expect(check).toMatch(/\/hooks.*0\.1\.4.*--check-codex.*not_loaded.*Hooks.*needs_review.*\/hooks/);
  });

  it.each(["ko", "en"] as const)("offers separate project and past chat prompts (%s)", locale => {
    const section = findGuide(["cli"])!.sections.find(s => s.id === "existing-project")!;
    const prompts = section.blocks.filter(b => b.kind === "code").map(b => b.text[locale]);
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
    const ids = findGuide()!.sections.map(s => s.id);
    expect(ids.slice(0, 2)).toEqual(["web", "first"]);
    expect(JSON.stringify(findGuide()!.sections[0])).toContain("/repositories?create=document");
  });

  it("resolves internal guide links in both locales", () => {
    for (const guide of guides) {
      for (const section of guide.sections) {
        for (const block of section.blocks) {
          const links = block.kind === "step" ? block.links : block.kind === "link" ? [block.link] : [];
          for (const {href, label} of links) {
            expect(label.en && label.ko).toBeTruthy();
            if (!/^\/docs(?:\/|#|$)/.test(href)) continue;
            const [path, hash] = href.split("#");
            const target = findGuide(path!.split("/").slice(2));
            expect(target).toBeDefined();
            if (hash) expect(target?.sections.some(s => s.id === hash)).toBe(true);
          }
        }
      }
    }
  });

  it("links the MCP guide to the Glama connector listing in both locales", () => {
    const directory = findGuide(["mcp"])!.sections.find(section => section.id === "directory")!;
    const link = directory.blocks.find(block => block.kind === "link");
    expect(link?.kind).toBe("link");
    if (link?.kind === "link") {
      expect(link.link.href).toBe("https://glama.ai/mcp/connectors/com.crowdians/mcp");
      expect(link.link.label.ko.trim()).toBeTruthy();
      expect(link.link.label.en.trim()).toBeTruthy();
    }
  });
});
