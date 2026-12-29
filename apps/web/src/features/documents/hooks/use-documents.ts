"use client";

import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { documentLinkLimit } from "@/features/links/model/limit";
import { buildEdit } from "../model/edit";
import { documentsApi } from "../api";
import { AppError } from "@/lib/http/app-error";
import { queryKeys } from "@/lib/query/keys";
import type { DeletedDocument, DocumentEdit, DocumentPatch, DocumentFilters } from "../model/types";

export function useDocumentList(filters: DocumentFilters) {
  const user = useSession();
  const client = useQueryClient();
  const queryKey = [user.id, "documents", "list", filters];
  const query = useInfiniteQuery({
    queryKey,
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => documentsApi.list(filters, pageParam),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    retry: false,
  });

  async function loadMore() {
    const { error } = await query.fetchNextPage();
    // 다음 페이지의 기준 수정본이 교체되거나 삭제되면 첫 페이지부터 다시 읽는다.
    if (error instanceof AppError && error.status === 404) {
      await client.resetQueries({ queryKey, exact: true });
    }
  }
  return { query, loadMore };
}

function documentOptions(userId: string, documentId: string, revisionId: string | null) {
  const key = [userId, "documents", documentId];
  return { queryKey: revisionId === null ? key : [...key, "revision", revisionId], queryFn: () => documentsApi.get(documentId, revisionId), staleTime: 10_000, retry: false };
}

export function useDocument(documentId: string, revisionId: string | null = null) {
  const user = useSession();
  return useQuery(documentOptions(user.id, documentId, revisionId));
}

export function usePrefetchDocument() {
  const user = useSession();
  const client = useQueryClient();
  return (documentId: string) => client.prefetchQuery(documentOptions(user.id, documentId, null));
}

export function useBacklinks(documentId: string) {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "documents", documentId, "backlinks"], queryFn: () => documentsApi.backlinks(documentId), staleTime: 10_000 });
}

// 새 수정본이 조회된 다음 편집을 끝내야 이전 본문이 잠시 노출되지 않는다.
export function useUpdateDocument(documentId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ headRevisionId, edit }: { headRevisionId: string; edit: DocumentPatch }) => documentsApi.update(documentId, headRevisionId, edit),
    onSuccess: () => {
      return queryClient.invalidateQueries({ predicate: (q) => ["repositories", "home", "documents", "search"].includes(String(q.queryKey[1])) });
    },
  });
}

// 새 문서를 만들면 저장소 문서 목록·타임라인·홈 요약·검색이 바뀐다. 기다리지 않고(void) 무효화한다.
export function useCreateDocument(repositoryId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (edit: DocumentEdit) => documentsApi.create(repositoryId, edit),
    onSuccess: () => {
      void queryClient.invalidateQueries({ predicate: (q) => ["repositories", "home", "documents", "search"].includes(String(q.queryKey[1])) });
    },
  });
}

function useInvalidateDocumentViews(excludeDocumentId?: string) {
  const user = useSession();
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({
    predicate: (q) => q.queryKey[0] === user.id
      && !(excludeDocumentId && q.queryKey[1] === "documents" && q.queryKey[2] === excludeDocumentId)
      && ["repositories", "home", "documents", "search", "link-search", "submissions"].includes(String(q.queryKey[1])),
  });
}

export function useDeletedDocuments(repositoryId: string) {
  const user = useSession();
  return useQuery({
    queryKey: [...queryKeys.repository(user.id, repositoryId), "deleted-documents"],
    queryFn: () => documentsApi.deleted(repositoryId),
    retry: false,
  });
}

export function useRestoreDocument(repositoryId: string) {
  const invalidate = useInvalidateDocumentViews();
  return useMutation({
    mutationFn: (document: DeletedDocument) => documentsApi.restore(repositoryId, document),
    onSuccess: invalidate,
  });
}

export function usePurgeDocument(repositoryId: string) {
  const invalidate = useInvalidateDocumentViews();
  return useMutation({
    mutationFn: (document: DeletedDocument) => documentsApi.purge(repositoryId, document),
    onSuccess: invalidate,
  });
}

// 확인 화면을 열 때 한 번만 읽는다. 백그라운드 갱신으로 사용자가 본 대상이 바뀌지 않아야 한다.
export function usePurgePreview() {
  const invalidate = useInvalidateDocumentViews();
  return useMutation({
    mutationFn: (_purpose: "confirm" | "status") => documentsApi.previewPurgeAll(),
    retry: false,
    networkMode: "always",
    onSuccess: (_, purpose) => {
      // A timed-out request may have committed more repositories since the last refresh.
      if (purpose === "status") void invalidate();
    },
  });
}

// 저장소별로 나눠 지우므로 실패해도 일부는 지워졌을 수 있다. 결과와 관계없이 남은 양을 다시 읽는다.
export function usePurgeAll() {
  const invalidate = useInvalidateDocumentViews();
  return useMutation({
    mutationFn: documentsApi.purgeAll,
    retry: false,
    // Never queue a destructive request to replay when the browser reconnects.
    networkMode: "always",
    onSettled: () => { void invalidate(); },
  });
}

export function useDuplicateDocument(repositoryId: string, confirmCopy: (count: number) => boolean | Promise<boolean>) {
  const invalidate = useInvalidateDocumentViews();
  return useMutation({
    mutationFn: async ({ documentId, suffix }: { documentId: string; suffix: string }) => {
      const source = await documentsApi.get(documentId);
      const copy = buildEdit({ ...source, title: source.title + suffix });
      if (!await confirmCopy(copy.links.length)) return null;
      return documentsApi.create(repositoryId, { ...copy, links: copy.links.slice(0, documentLinkLimit) });
    },
    onSuccess: result => { if (result) return invalidate(); },
  });
}

export function useDeleteRevision() {
  return useMutation({
    mutationFn: async (id: string) => (await documentsApi.get(id)).revisionId,
  });
}

export function useDeleteDocument(documentId: string) {
  const user = useSession();
  const queryClient = useQueryClient();
  const invalidate = useInvalidateDocumentViews(documentId);
  return useMutation({
    mutationFn: (headRevisionId: string) => documentsApi.remove(documentId, headRevisionId),
    onSuccess: () => {
      const queryKey = [user.id, "documents", documentId];
      void queryClient.cancelQueries({ queryKey });
      queryClient.removeQueries({ queryKey, type: "inactive" });
      void queryClient.invalidateQueries({ queryKey, refetchType: "none" });
      void invalidate();
    },
  });
}
