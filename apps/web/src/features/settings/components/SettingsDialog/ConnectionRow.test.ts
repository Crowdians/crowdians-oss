import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import type { ConnectedApp } from "@/features/connect/model/types";
import { translator } from "@/i18n/messages";
import { ConnectionRow } from "./ConnectionRow";

vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ locale: "ko", t: translator("ko") }) }));

function render(overrides: Partial<ConnectedApp>, granted: string[] = [], quickTarget?: string) {
  const client: ConnectedApp = {
    id: "app", name: "Claude", kind: "mcp", identity: { name: "Claude", key: "claude" },
    repositoryScope: "selected", repositoryIds: [], repositoryId: null, scopes: ["documents:read"],
    createdAt: "", expiresAt: "2027-01-16T05:17:00Z", renewable: true,
    lastReadAt: null, lastRecordAt: null, readCount: 0, ...overrides,
  };
  return renderToStaticMarkup(createElement(ConnectionRow, { client, granted, quickTarget, onEdit: vi.fn(), onDisconnect: vi.fn() }));
}

it("기록 권한이 있으면 현재 기록 방식과 기본 저장소를 표시한다", () => {
  const writable = { scopes: ["candidates:submit"] } satisfies Partial<ConnectedApp>;
  expect(render(writable, ["기획"], "기획")).toMatch(/기록 방식.*간편 기록.*기획/);
  expect(render(writable, ["기획"])).toContain("기본 기록");
  expect(render({})).not.toContain("기록 방식");
});

it("해제 동작에 앱 이름을 표시하고 단일 저장소의 이름을 요약 없이 표시한다", () => {
  const html = render({ repositoryScope: "repository", repositoryId: "one" }, ["프로젝트"]);
  expect(html).toContain('aria-label="연결됨 · 연결 해제 · Claude"');
  expect(html).toContain('aria-label="허용한 저장소 · 프로젝트"');
  expect(html).toContain("문서 조회");
  expect(html).toContain("등록 확인");
  expect(html).toContain("Claude 연결 편집");
});

it("선택한 저장소가 여러 개면 첫 저장소를 제외한 개수를 표시한다", () => {
  const html = render({ repositoryIds: ["one", "two", "three"] }, ["프로젝트", "기획", "개발"]);
  expect(html).toContain('aria-label="허용한 저장소 · 프로젝트 외 2개"');
});

it("미확인 앱과 접근 불가 상태를 함께 표시한다", () => {
  const html = render({ identity: { name: "assistant.example", key: null } });
  expect(html).toContain("미확인 앱");
  expect(html).toContain("허용된 저장소 없음 · 접근 불가");
});

it("CLI는 전체 접근 범위와 갱신 및 만료 정보를 유지한다", () => {
  const html = render({ name: "Crowdians CLI", identity: undefined, kind: "cli", repositoryScope: "account" });
  expect(html).toContain("모든 저장소 · 앞으로 만들 저장소 포함");
  expect(html).toMatch(/자동 갱신.*만료/);
  expect(html).not.toContain("미확인 앱");
  expect(html).toContain("Crowdians CLI 연결 편집");
});
