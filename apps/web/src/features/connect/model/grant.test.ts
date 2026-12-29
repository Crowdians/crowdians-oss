import { describe, expect, it } from "vitest";
import { accessSummary, canAccessRepository, cliGrantDetails, isActiveAgent } from "./grant";

const grant = {
  createdAt: "2026-12-14T12:00:00",
  lastReadAt: "2026-12-15T12:00:00",
  expiresAt: "2027-01-13T18:00:00",
  renewable: true,
};

describe("CLI connection dates", () => {
  it("shows relative usage and a date without a time for auto-renewal", () => {
    expect(cliGrantDetails(grant, "ko", Date.parse("2026-12-15T12:05:00"))).toEqual([
      "12월 14일 인증", "마지막 사용 5분 전", "자동 갱신 · 1월 13일 만료",
    ]);
  });

  it("shows unused status and local expiry time for a manual token", () => {
    const manual = { ...grant, renewable: false, lastReadAt: null };
    expect(cliGrantDetails(manual, "en")).toEqual([
      "Signed in Dec 14", "Not used yet", expect.stringMatching(/^Expires Jan 13, 6:00\sPM$/),
    ]);
    expect(cliGrantDetails(manual, "ko")[1]).toBe("아직 사용 안 함");
  });

  it("uses the latest timestamp across record submissions and document reads", () => {
    const submittedOnly = { ...grant, lastReadAt: null, lastRecordAt: "2026-12-15T12:03:00" };
    expect(cliGrantDetails(submittedOnly, "ko", Date.parse("2026-12-15T12:05:00"))[1]).toBe("마지막 사용 2분 전");
  });
});

it("summarizes the approved access in both languages", () => {
  const selected = { repositoryScope: "selected" as const, repositoryIds: ["a"], scopes: ["documents:read" as const, "candidates:submit" as const] };
  expect(accessSummary({ ...selected, repositoryScope: "account" }, "ko")).toBe("모든 저장소 · 권한 2개");
  expect(accessSummary(selected, "ko")).toBe("저장소 1개 · 권한 2개");
  expect(accessSummary(selected, "en")).toBe("1 repository · Permissions: 2");
  expect(accessSummary({ ...selected, repositoryIds: ["a", "b"] }, "en")).toBe("2 repositories · Permissions: 2");
});

it("never expands selected or legacy grants to other repositories", () => {
  const selected = { repositoryScope: "selected" as const, repositoryIds: ["a"], repositoryId: null };
  expect(canAccessRepository(selected, "a")).toBe(true);
  expect(canAccessRepository(selected, "b")).toBe(false);
  expect(canAccessRepository({ ...selected, repositoryIds: [] }, "a")).toBe(false);
  expect(canAccessRepository({ ...selected, repositoryScope: "account" }, "b")).toBe(true);
  expect(canAccessRepository({ ...selected, repositoryScope: "repository", repositoryId: "b" }, "a")).toBe(false);
});

it("counts only unexpired agents within the requested scope", () => {
  const client = { ...grant, kind: "mcp", repositoryScope: "selected" as const, repositoryIds: ["a"],
    id: "app", name: "App", scopes: [], repositoryId: null, lastRecordAt: null, readCount: 0 };
  const expiry = Date.parse(client.expiresAt);
  expect(isActiveAgent(client, undefined, expiry - 1)).toBe(true);
  expect(isActiveAgent(client, "a", expiry - 1)).toBe(true);
  expect(isActiveAgent(client, "b", expiry - 1)).toBe(false);
  expect(isActiveAgent(client, "a", expiry)).toBe(false);
  expect(isActiveAgent({ ...client, kind: "github" }, undefined, expiry - 1)).toBe(false);
});
