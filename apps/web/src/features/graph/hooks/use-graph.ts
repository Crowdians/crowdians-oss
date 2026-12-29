"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { graphApi } from "../api";

// 유형 필터는 화면에서 걸러 숫자(유형별 개수)를 안정적으로 보여 주므로 전체 그래프를 한 번 받는다.
export function useGraph(repositoryId: string) {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "repositories", repositoryId, "graph"], queryFn: () => graphApi.get(repositoryId), staleTime: 15_000 });
}
