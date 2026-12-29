import { browserClient } from "@/lib/http/client";
import type { DocumentType } from "@/features/home/model/types";
import type { GraphApi } from "./api";

type Dto = {
  nodes: { document_id: string; title: string; type: DocumentType }[];
  edges: { source: string; target: string }[];
  document_count: number;
  link_count: number;
};

export function createGraphApi(): GraphApi {
  return {
    async get(repositoryId, type) {
      const { data } = await browserClient.get<Dto>(`/repositories/${repositoryId}/graph`, { params: type ? { type } : undefined });
      return {
        nodes: data.nodes.map((n) => ({ documentId: n.document_id, title: n.title, type: n.type })),
        edges: data.edges,
        documentCount: data.document_count,
        linkCount: data.link_count,
      };
    },
  };
}
