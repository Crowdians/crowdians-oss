import type { DocumentType } from "@/features/home/model/types";

export type GraphNode = { documentId: string; title: string; type: DocumentType };
export type GraphEdge = { source: string; target: string };
export type LinkGraph = { nodes: GraphNode[]; edges: GraphEdge[]; documentCount: number; linkCount: number };
