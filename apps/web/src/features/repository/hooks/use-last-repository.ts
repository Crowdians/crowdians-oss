"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import type { RepositorySummary } from "@/features/repositories/model/types";
import { useSession } from "@/features/session/SessionProvider";
import { queryKeys } from "@/lib/query/keys";
import { repositoryApi } from "../api";
import {
  readLastRepository, repositoryDestination, repositoryUnavailable,
  setLastRepository, subscribeLastRepository,
} from "../model/last-repository";

export function useLastRepository() {
  const { id: userId } = useSession();
  const router = useRouter();
  const cache = useQueryClient();
  const id = useSyncExternalStore(subscribeLastRepository, () => readLastRepository(userId), () => null);
  // 접근 확인 실패가 열려 있는 저장소 화면의 오류 상태로 전파되지 않게 분리한다.
  const last = useQuery({
    queryKey: [userId, "last-repository", id],
    queryFn: () => repositoryApi.get(id!),
    enabled: !!id,
    initialData: () => id ? cache.getQueryData<RepositorySummary>(queryKeys.repository(userId, id)) : undefined,
    staleTime: 30_000,
    retry: false,
  });

  useEffect(() => {
    if (id && repositoryUnavailable(last.error) && readLastRepository(userId) === id) {
      setLastRepository(userId, null);
      // 목록만 갱신하고, 접근할 수 없는 상세 화면은 다시 요청하지 않는다.
      void cache.invalidateQueries({
        queryKey: queryKeys.repositories(userId),
        predicate: (query) => typeof query.queryKey[2] === "object",
      });
    }
  }, [cache, id, last.error, userId]);

  async function navigate(event: { preventDefault: () => void }) {
    if (!id) return;
    event.preventDefault();
    const origin = window.location.href;
    const result = await last.refetch({ cancelRefetch: false });
    if (window.location.href !== origin) return;
    if (result.isSuccess) {
      cache.setQueryData(queryKeys.repository(userId, id), result.data);
    }
    router.push(repositoryDestination(id, result.error));
  }

  return { href: repositoryDestination(id, last.error), name: last.data?.name, navigate };
}
