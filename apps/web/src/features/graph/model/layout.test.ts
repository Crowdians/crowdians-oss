import { describe, expect, it } from "vitest";
import { interpolatePositions, layoutGraph } from "./layout";

describe("링크 그래프의 필터 전환", () => {
  const before = { a: { x: 10, y: 40 }, b: { x: 30, y: 80 } };
  const after = { a: { x: 50, y: 20 }, c: { x: 70, y: 50 } };

  it("남은 문서만 이동하고 숨긴 문서와 새로 표시한 문서는 바로 반영한다", () => {
    expect(interpolatePositions(before, after, 0.5)).toEqual({
      a: { x: 30, y: 30 }, c: after.c,
    });
    expect(interpolatePositions(before, after, 1)).toEqual(after);
  });

  it("이동 중 필터를 다시 바꾸면 화면에 보이는 좌표에서 출발한다", () => {
    const frame = interpolatePositions(before, after, 0.25);
    expect(interpolatePositions(frame, before, 0)).toEqual({
      a: { x: 20, y: 35 }, b: before.b,
    });
    expect(interpolatePositions(frame, before, 0.5).a).toEqual({ x: 15, y: 37.5 });
  });
});

it("separates isolated nodes from one another and from the linked cluster", () => {
  const nodes = Array.from({ length: 100 }, (_, i) => ({ documentId: String(i), title: String(i), type: "decision" as const }));
  const positions = layoutGraph(nodes, [{ source: "0", target: "1" }]);
  for (const { documentId } of nodes.slice(2)) {
    const point = positions[documentId]!;
    for (const [id, other] of Object.entries(positions)) {
      if (id !== documentId) expect(Math.hypot(point.x - other.x, point.y - other.y)).toBeGreaterThan(46);
    }
  }
});
