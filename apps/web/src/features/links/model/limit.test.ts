import { describe, expect, it } from "vitest";
import type { CandidateLink } from "@/features/inbox/model/types";
import { canReference, limitedLinks } from "./limit";

function links(count: number): CandidateLink[] {
  return Array.from({ length: count }, (_, i) => ({
    targetDocumentId: String(i), targetRevisionId: "pin-" + i, kind: "registered",
    title: "문서 " + i, type: "decision", shortId: String(i), revisionNumber: 1, repositoryName: "repo",
  }));
}

describe("문서 링크 한도", () => {
  it("99개에서만 새 대상을 추가하고, 100개부터는 기존 대상만 허용한다", () => {
    expect(canReference(links(99), "new")).toBe(true);
    for (const count of [100, 123]) {
      const current = links(count);
      expect(canReference(current, "new")).toBe(false);
      expect(canReference(current, "9")).toBe(true);
    }
  });

  it("한도 이내의 링크는 순서와 핀을 그대로 둔다", () => {
    const current = links(100);
    expect(limitedLinks(current)).toBe(current);
  });

  it("초과 목록은 원본을 건드리지 않고 앞의 100개로 제한한다", () => {
    const original = links(123);
    const copy = limitedLinks(original);
    expect(copy).toEqual(original.slice(0, 100));
    expect(original).toHaveLength(123);
  });

  it("삭제된 대상보다 같은 제출의 후보와 고정한 수정본을 우선한다", () => {
    const current = links(101);
    current[0]!.kind = "missing";
    current[99]!.kind = "same_submission";
    expect(limitedLinks(current)).toEqual(current.slice(1));
    current[1]!.kind = "missing";
    expect(limitedLinks(current)).toEqual([...current.slice(2), current[0]]);
  });
});
