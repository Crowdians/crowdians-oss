"use client";

import { canAccessRepository } from "@/features/connect/model/grant";
import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { queryKeys } from "@/lib/query/keys";
import { repositoryApi } from "../api";

export function useRepository(repositoryId: string) {
  const user = useSession();
  return useQuery({ queryKey: queryKeys.repository(user.id, repositoryId), queryFn: () => repositoryApi.get(repositoryId), staleTime: 30_000, retry: false });
}

export function useOverview(repositoryId: string) {
  const user = useSession();
  return useQuery({ queryKey: [...queryKeys.repository(user.id, repositoryId), "overview"], queryFn: () => repositoryApi.getOverview(repositoryId), staleTime: 15_000 });
}

export function useTimeline(repositoryId: string, limit: number) {
  const user = useSession();
  return useQuery({ queryKey: [...queryKeys.repository(user.id, repositoryId), "timeline", { limit }], queryFn: () => repositoryApi.getTimeline(repositoryId, { limit }), staleTime: 15_000 });
}

export function usePanelDocuments(repositoryId: string, agent = "") {
  const user = useSession();
  return useQuery({ queryKey: [...queryKeys.repository(user.id, repositoryId), "documents", agent], queryFn: () => repositoryApi.listDocuments(repositoryId, agent), staleTime: 15_000 });
}

/** 이 저장소에 연결된 에이전트(grant) 목록. */
export function useConnectedClients(repositoryId: string) {
  const user = useSession();
  return useQuery({
    queryKey: queryKeys.connections(user.id),
    queryFn: repositoryApi.listConnectedClients,
    select: (clients) => clients.filter((c) => canAccessRepository(c, repositoryId)),
    staleTime: 15_000,
  });
}
