import { expect, it } from "vitest";
import type { LinkGraph } from "./types";
import { visibleGraph } from "./visible-graph";

it("표시된 두 문서 사이의 링크만 세고 전체 집계를 보존한다", () => {
  const graph: LinkGraph = {
    nodes: [
      { documentId: "a", title: "A", type: "question" },
      { documentId: "b", title: "B", type: "proposal" },
      { documentId: "c", title: "C", type: "proposal" },
    ],
    edges: [{ source: "a", target: "b" }, { source: "c", target: "a" }, { source: "b", target: "c" }],
    documentCount: 3, linkCount: 3,
  };
  const visible = visibleGraph(graph, new Set(["question"]));
  expect(visible.nodes.map(n => n.documentId)).toEqual(["b", "c"]);
  expect(visible.edges).toEqual([{ source: "b", target: "c" }]);
  expect(visibleGraph(graph, new Set(["question", "proposal"]))).toEqual({ nodes: [], edges: [] });
  expect(visibleGraph(graph, new Set()).edges).toHaveLength(graph.linkCount);
  expect(graph.nodes).toHaveLength(graph.documentCount);
});
