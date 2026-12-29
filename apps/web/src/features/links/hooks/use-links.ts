"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { linksApi } from "../api";

export function useDocumentSearch(q: string, enabled = true) {
  const user = useSession();
  return useQuery({ enabled, queryKey: [user.id, "link-search", { q }], queryFn: () => linksApi.searchDocuments({ q }), staleTime: 15_000 });
}

export function useRevisionOptions(documentId: string | undefined) {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "documents", documentId, "revisions"], queryFn: () => linksApi.listRevisions(documentId as string), enabled: Boolean(documentId), staleTime: 15_000 });
}
