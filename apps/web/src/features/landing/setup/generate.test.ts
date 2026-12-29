import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { generateSetup } from "./generate";

const urls = {
  NODE_ENV: "production" as const, AUTH_URL: "https://web.example.org",
  NEXT_PUBLIC_API_BASE_URL: "https://api.example.org/api/v1", MCP_SERVER_URL: "https://mcp.example.org/mcp",
};
const dir = mkdtempSync(path.join(tmpdir(), "setup-test-"));
const web = path.join(dir, "web");
const manifest = path.join(dir, "cli/package.json");
const files = ["setup.md", "setup.ko.md"].map(file => path.join(web, "public", file));
mkdirSync(path.dirname(manifest));
mkdirSync(path.join(web, "public"), { recursive: true });
cpSync("src/features/landing/setup", path.join(web, "src/features/landing/setup"), { recursive: true });

describe("setup publishing", () => {
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  it("renders both guides and removes stale guides when the release gate closes", () => {
    writeFileSync(manifest, '{"private":false}');
    expect(generateSetup(web, urls)).toBe(urls.AUTH_URL);
    for (const file of files) {
      const guide = readFileSync(file, "utf8");
      expect(guide).not.toContain("{{");
      expect(guide).not.toContain("crowdians hooks");
      expect(guide).not.toContain("--code=");
      expect(guide).toContain("crowdians doctor --check-write --json");
      const korean = file.endsWith(".ko.md");
      const lines = guide.split("\n");
      const legacy = lines.find(line => line.includes(korean ? "0.1.4 미만" : "below 0.1.4"));
      expect(legacy).toContain(korean ? "자동 검사를 건너뛰고" : "skip the automatic check");
      expect(legacy).toContain(korean ? "수동 확인" : "manual check");
      expect(legacy).toContain(korean ? "선택 사항" : "optional update");
      const checks = lines.filter(line => line.includes("--check-codex"));
      expect(checks).toHaveLength(1);
      expect(checks[0]).toContain(korean ? "CLI 0.1.4 이상에서만" : "Only on CLI 0.1.4 or later");
      expect(checks[0]).toContain("crowdians doctor --check-codex --json");
      expect(checks[0]).toContain(korean ? "실패하면 0절에 따라 중단" : "fails, stop as directed in section 0");
      expect(checks[0]).toContain("codexHookTrust");
      expect(guide).toMatch(/not_loaded.*Hooks.*(신뢰|project trust)/);
      expect(guide).toMatch(/needs_review.*(검토|review).*(승인|approve)/);
      expect(guide).toMatch(/\/hooks.*crowdians hook codex.*UserPromptSubmit.*Stop/);
      expect(guide).toMatch(/(새 세션|new session).*(재검사|recheck).*\/hooks/);
      expect(guide).toContain(korean ? "모든 Claude Code 프로젝트" : "all Claude Code projects");
      expect(guide).toContain(korean ? "0.1.3 이상에서 삭제했다면 다시 설치하지 않는다" : "unless the user removed it with CLI 0.1.3 or later");
      const migration = guide.split("\n").find(line => line.includes("crowdians quiet remove"));
      expect(migration).toContain("0.1.2");
      expect(migration).toContain(korean ? "훅을 켜기 전에 CLI 0.1.3 이상" : "CLI 0.1.3 or later before enabling Claude Code hooks");
      expect(migration).toContain(korean ? "대신해 삭제하지 않는다" : "Do not remove it on their behalf");
      expect(guide).toContain("crowdians quiet install");
      expect(guide).toContain(korean ? "프로젝트 설정을 계속한다" : "continue project setup");
      expect(guide).toContain(korean ? "3절을 건너뛰고" : "skip section 3");
      expect(guide).toContain(korean ? "저장소가 0개" : "zero repositories");
      expect(guide).toContain(korean ? "지속 허용" : "persistent approval");
      expect(guide).toContain(korean ? "별도로 AI를 호출하거나 자동 제출하지 않는다" : "never starts a separate model call or submits automatically");
      expect(guide).toContain(korean ? "로컬 저장 전 미리보기를 띄우지 않는다" : "Save CLI drafts locally without a preview");
      const automatic = guide.split("\n").find(line => line.includes("crowdians save --quiet"));
      expect(automatic).toContain(korean ? "사전 검색 없이" : "skip pre-search");
      expect(automatic).toContain("reason=candidates");
      expect(automatic).toContain(korean ? "`next`를 참고해 한 번" : "`next` for at most one");
      expect(automatic).toContain("--expected-head");
      expect(automatic).toContain("--distinct-from");
      expect(automatic).not.toContain("crowdians find");
      const lookups = guide.split("\n").filter(line => line.includes("crowdians find --for-update"));
      expect(lookups).toHaveLength(1);
      expect(lookups[0]).toContain(korean ? "직접 저장을 요청하면" : "explicit save requests");
      expect(guide).toContain(korean ? "재확인 없이 검토함에 바로 제출" : "submit directly to the inbox without reconfirming");
      expect(guide).toContain("crowdians login --repo <UUID>");
      expect(guide).toContain("crowdians login --device-code");
      expect(guide).toContain("--reauthorize");
      expect(guide).toContain(korean ? "기존 권한" : "existing access");
      expect(guide).toContain("crowdians init --agent claude,codex");
      expect(guide).toContain("crowdians init --repo <UUID>");
      for (const text of [urls.AUTH_URL, urls.MCP_SERVER_URL, urls.NEXT_PUBLIC_API_BASE_URL,
        "crowdians init", "crowdians link --show", "crowdians link --list --json", "create_repository", "list_repositories",
        "--link", "submit --all", "--yes", "submit <id> <id>"]) expect(guide).toContain(text);
    }
    for (const origin of ["", "https://127.0.0.1", "http://web.example.org", "https://web.example.org/?a=x", "https://user@web.example.org"]) {
      expect(generateSetup(web, { ...urls, AUTH_URL: origin })).toBe("");
      expect(files.some(file => existsSync(file))).toBe(false);
    }
    expect(generateSetup(web, { ...urls, MCP_SERVER_URL: "" })).toBe("");
    expect(generateSetup(web, { ...urls, NEXT_PUBLIC_API_BASE_URL: "" })).toBe("");
    writeFileSync(manifest, '{"private":true}');
    expect(generateSetup(web, urls)).toBe("");
    expect(files.some(file => existsSync(file))).toBe(false);
  });

  it("renders local guides in dev mode and cleans them up on production builds", () => {
    const devDir = mkdtempSync(path.join(tmpdir(), "setup-dev-test-"));
    try {
      const devWeb = path.join(devDir, "web");
      const devManifest = path.join(devDir, "cli/package.json");
      const devFiles = ["setup.md", "setup.ko.md"].map(file => path.join(devWeb, "public", file));
      mkdirSync(path.dirname(devManifest));
      mkdirSync(path.join(devWeb, "public"), { recursive: true });
      cpSync("src/features/landing/setup", path.join(devWeb, "src/features/landing/setup"), { recursive: true });
      writeFileSync(devManifest, '{"private":true}');

      expect(generateSetup(devWeb, { NODE_ENV: "development" }, { allowLocal: true })).toBe("http://localhost:3000");
      for (const file of devFiles) {
        const guide = readFileSync(file, "utf8");
        expect(guide).not.toContain("{{");
        expect(guide).toContain("http://localhost:3000");
        expect(guide).toContain("http://127.0.0.1:8000/api/v1");
        expect(guide).toContain("http://127.0.0.1:3100/mcp");
      }

      // Production build must never accept loopback URLs and must remove stale dev guides.
      expect(generateSetup(devWeb, {
        NODE_ENV: "production",
        AUTH_URL: "http://localhost:3000",
        NEXT_PUBLIC_API_BASE_URL: "http://127.0.0.1:8000/api/v1",
        MCP_SERVER_URL: "http://127.0.0.1:3100/mcp",
      }, { allowLocal: false })).toBe("");
      expect(devFiles.some(file => existsSync(file))).toBe(false);
    } finally {
      rmSync(devDir, { recursive: true, force: true });
    }
  });
});
