import { describe, expect, it } from "vitest";
import { CLI_NEXT_STEP, findNewCli } from "./cli-onboarding";

describe("온보딩 CLI 연결 확인", () => {
  it("연결 후 홈으로 이동한다", () => {
    expect(CLI_NEXT_STEP).toBe("/home");
  });

  const createdAt = "2026-12-17T12:34:56.000Z";
  const start = Date.parse(createdAt) - 1;
  const cli = { kind: "cli", id: "grant", repositoryScope: "account" as const, renewable: true, createdAt };

  it("새 CLI만 감지하고 저장소 생성을 건너뛰어도 동작한다", () => {
    expect(findNewCli([], start)).toBeUndefined();
    expect(findNewCli([cli], start)).toBe(cli);
    expect(findNewCli([{ ...cli, repositoryScope: "selected" }], start, new Set())?.id).toBe(cli.id);
  });
  it("이전 연결과 고정형, 수동 토큰, MCP 연결은 무시한다", () => {
    expect(findNewCli([cli], start + 2)).toBeUndefined();
    expect(findNewCli([cli], start, new Set([cli.id]))).toBeUndefined();
    expect(findNewCli([{ ...cli, repositoryScope: "repository" }], start)).toBeUndefined();
    expect(findNewCli([{ ...cli, renewable: false }], start)).toBeUndefined();
    expect(findNewCli([{ ...cli, kind: "mcp" }], start)).toBeUndefined();
  });
});
