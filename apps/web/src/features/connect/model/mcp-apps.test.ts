import { expect, it } from "vitest";
import { translator } from "@/i18n/messages";
import { MCP_APPS } from "./mcp-apps";

it.each(["muse", "pickle"])("%s offers a one-time recording setup with only submission access", id => {
  const app = MCP_APPS.find(item => item.id === id)!;
  expect(app.recordOnly).toBe(true);
  const url = "https://mcp.example.org/mcp";
  for (const locale of ["ko", "en"] as const) {
    const command = app.steps(url, locale)[0]!.command!;
    expect(command).toContain(url);
    expect(command).toContain("crowdians-" + id);
    expect(command).toContain("candidates:submit");
    expect(command).toContain("record_conversation");
    expect(command).toContain(locale === "ko" ? "기록해줘" : "Record this");
    expect(command).not.toMatch(/documents:read|repositories:create|\{0\}/);
  }
});

it("explains site-wide approval only in the Muse connection steps", () => {
  const url = "https://mcp.example.org/mcp";
  const steps = MCP_APPS.flatMap(app => app.steps(url)
    .filter(step => step.text.includes("이 사이트 항상 허용"))
    .map(step => ({ app: app.id, text: step.text })));
  expect(steps.map(step => step.app)).toEqual(["muse"]);
  const notice = steps[0]!.text;
  expect(notice).toContain("하위 도메인");
  expect(translator("en")(notice)).toMatch(/Always allow this site.*subdomains/);
});

it("uses browser authorization for Antigravity without a manual bearer key", () => {
  const url = "https://mcp.example.org/mcp";
  const steps = MCP_APPS.find(app => app.id === "antigravity")!.steps(url);
  const config = JSON.parse(steps.find(step => step.command)!.command!);
  expect(config).toEqual({ mcpServers: { crowdians: { serverUrl: url } } });
  expect(steps.some(step => step.text.includes("브라우저"))).toBe(true);
  expect(JSON.stringify(steps)).not.toMatch(/접속 키|Bearer|device-code/);
});
