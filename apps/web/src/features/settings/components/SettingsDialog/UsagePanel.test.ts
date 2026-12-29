import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { UsagePanel } from "./UsagePanel";

const { home, purge, preview } = vi.hoisted(() => ({ home: vi.fn(), purge: vi.fn(), preview: vi.fn() }));
vi.mock("@/features/home/hooks/use-home", () => ({ useHome: home }));
vi.mock("@/features/documents/hooks/use-documents", () => ({ usePurgeAll: purge, usePurgePreview: preview }));
vi.mock("@/i18n/LocaleProvider", () => ({ useLocale: () => ({ t: (key: string) => key, locale: "ko" }) }));

const render = (deletedDocuments: number, deletedRepositories: number, afterPurge = false) => {
  purge.mockReturnValue({ isSuccess: afterPurge, isIdle: !afterPurge });
  preview.mockReturnValue({ data: afterPurge ? { deletedDocuments, deletedRepositories, restorableBytes: 0 } : undefined });
  home.mockReturnValue({ data: {
    storage: { usedBytes: 0, limitBytes: 1, breakdown: { current: 0, history: 0, inbox: 0, restorable: 0 }, deletedDocuments, deletedRepositories },
    documents: { count: 103, limit: 100 },
    agentReads: { used: 0, limit: 20 },
  } });
  return renderToStaticMarkup(createElement(UsagePanel, { onBusyChange: vi.fn() }));
};

it("요금제 미리보기 없이 세 가지 사용량과 기록 공간 내역을 보여 준다", () => {
  const html = render(0, 0);
  expect(html).not.toContain("요금제 미리보기");
  for (const label of ["전체 문서", "기록 공간", "현재 문서", "과거 수정 이력", "검토함 후보", "복원 대기 문서", "공유 문서 조회"]) {
    expect(html).toContain(label);
  }
});

it("비울 문서나 저장소가 있을 때만 모두 비우기를 보여 준다", () => {
  expect(render(0, 0)).not.toContain("모두 비우기");
  expect(render(1, 0)).toContain("모두 비우기");
  // 빈 저장소는 용량이 없어도 비울 수 있다.
  expect(render(0, 1)).toContain("모두 비우기");
});

it("비운 결과를 알린다", () => {
  expect(render(0, 0, true)).toMatch(/role="status".*모두 비웠어요/);
});

it("비우기 도중 삭제 상태가 바뀌어 항목이 남으면 모두 비웠다고 안내하지 않는다", () => {
  for (const result of [render(1, 0, true), render(0, 1, true)]) {
    expect(result).toMatch(/role="status".*남은 항목을 확인해 주세요/);
    expect(result).not.toContain("모두 비웠어요");
  }
});
