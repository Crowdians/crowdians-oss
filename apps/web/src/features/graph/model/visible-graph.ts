import type { DocumentType } from "@/features/home/model/types";
import type { LinkGraph } from "./types";

export function visibleGraph(data: LinkGraph | undefined, hidden: ReadonlySet<DocumentType>) {
  if (!data) return { nodes: [], edges: [] };
  const nodes = data.nodes.filter(node => !hidden.has(node.type));
  const ids = new Set(nodes.map(node => node.documentId));
  return { nodes, edges: data.edges.filter(edge => ids.has(edge.source) && ids.has(edge.target)) };
}
