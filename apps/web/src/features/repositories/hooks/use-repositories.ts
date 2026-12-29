"use client";

import { useRouter } from "next/navigation";
import { useDocumentTabs } from "@/features/documents/components/DocumentTabs/DocumentTabsProvider";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { readLastRepository, setLastRepository } from "@/features/repository/model/last-repository";
import { useSession } from "@/features/session/SessionProvider";
import { queryKeys } from "@/lib/query/keys";
import { repositoriesApi } from "../api";
import type { NewRepository } from "../model/types";
import type { Sort } from "../model/sort";

export function useRepositories(q: string, sort: Sort) {
  const user = useSession();
  return useQuery({
    queryKey: [...queryKeys.repositories(user.id), { q, sort: sort.key, order: sort.direction }],
    queryFn: () => repositoriesApi.list({ q, sort }),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
}

export function useUpdateRepository(repositoryId: string) {
  const user = useSession();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewRepository) => repositoriesApi.update(repositoryId, input),
    onSuccess: (repository) => {
      queryClient.setQueryData(queryKeys.repository(user.id, repositoryId), repository);
      return queryClient.invalidateQueries({
        predicate: q => q.queryKey[0] === user.id && ["repositories", "home", "documents", "search", "link-search", "submissions"].includes(String(q.queryKey[1])),
      });
    },
  });
}

// 온보딩(세션 컨텍스트 밖)에서도 쓰므로 사용자 ID 없이 저장소·홈 캐시를 무효화한다.
export function useCreateRepository() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: repositoriesApi.create,
    onSuccess: () => queryClient.invalidateQueries({ predicate: (q) => q.queryKey[1] === "repositories" || q.queryKey[1] === "home" }),
  });
}

export function useSetStartDocument(repositoryId: string) {
  const user = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: (documentId: string | null) => repositoriesApi.setStartDocument(repositoryId, documentId),
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.repositories(user.id) }),
  });
}

export function useDeleteRepository(repositoryId: string) {
  const user = useSession();
  const client = useQueryClient();
  const { workspace } = useDocumentTabs(repositoryId);
  const router = useRouter();
  return useMutation({
    mutationFn: () => repositoriesApi.remove(repositoryId),
    onSuccess: () => {
      const queryKey = queryKeys.repository(user.id, repositoryId);
      void client.cancelQueries({ queryKey });
      if (readLastRepository(user.id) === repositoryId) {
        setLastRepository(user.id, null);
      }
      client.removeQueries({ queryKey: [user.id, "last-repository", repositoryId] });
      workspace.closeAll(repositoryId);
      router.replace("/repositories");
      client.removeQueries({ queryKey, type: "inactive" });
      void client.invalidateQueries({ queryKey, refetchType: "none" });
      void client.invalidateQueries({
        predicate: ({ queryKey: [owner, scope, id] }) =>
          owner === user.id && (scope === "repositories"
            ? id !== repositoryId
            : ["home", "documents", "search", "link-search", "submissions", "connections"].includes(String(scope))),
      });
    },
  });
}
