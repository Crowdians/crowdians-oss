"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AppError } from "@/lib/http/app-error";
import { useSession } from "@/features/session/SessionProvider";
import { connectApi, type ClientSettings } from "../api";
import type { ConnectionsInfo } from "../model/types";

// 키의 둘째 칸이 "connections"면 Connect 메뉴의 연결 목록과 함께 무효화된다.
export function useConnections(refetchInterval?: (data?: ConnectionsInfo) => number | false) {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "connections", "info"], queryFn: ({ signal }) => connectApi.getConnections(signal), staleTime: 15_000,
    refetchInterval: refetchInterval && (query => refetchInterval(query.state.data)) });
}

function useInvalidate() {
  const queryClient = useQueryClient();
  return () => { void queryClient.invalidateQueries({ predicate: (q) => ["connections", "repositories"].includes(String(q.queryKey[1])) }); };
}

export function useUpdateClient(onBusyChange: (busy: boolean) => void) {
  const { id } = useSession();
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ grantId, settings }: { grantId: string; settings: ClientSettings }) =>
      connectApi.updateClient(grantId, settings),
    onMutate: () => onBusyChange(true),
    onSuccess: () => client.invalidateQueries({ queryKey: [id, "connections"] }),
    onError: async error => {
      if (error instanceof AppError && error.status === 404) {
        await Promise.all(["connections", "repositories"].map(key =>
          client.invalidateQueries({ queryKey: [id, key] })));
      }
    },
    onSettled: () => onBusyChange(false),
  });
}

export function useRevokeClient() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: connectApi.revokeClient, onSuccess: invalidate });
}

export function useGithubStatus(repositoryId: string, enabled: boolean) {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "connections", "github", repositoryId, "status"], queryFn: () => connectApi.getGithubStatus(repositoryId), enabled, staleTime: 15_000, retry: false });
}

// GitHub 목록은 연결 직후에만 쓰는 토큰으로 조회한다. 실패(만료 등)를 다시 시도하지 않고 화면에서 재연결을 안내한다.
export function useGithubRepositories(enabled: boolean) {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "connections", "github", "options"], queryFn: connectApi.listGithubRepositories, enabled, staleTime: 60_000, retry: false });
}

export function useLinkGithubRepository(repositoryId: string) {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (input: { fullName: string; branch: string }) => connectApi.linkGithubRepository(repositoryId, input), onSuccess: invalidate });
}

export function useUnlinkGithubRepository(repositoryId: string) {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: (fullName: string) => connectApi.unlinkGithubRepository(repositoryId, fullName), onSuccess: invalidate });
}
