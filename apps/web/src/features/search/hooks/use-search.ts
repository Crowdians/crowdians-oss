"use client";

import { useQuery } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { searchApi } from "../api";
import type { SearchFilters } from "../model/types";

// 검색어가 비어 있으면 요청하지 않는다. 키에 사용자 ID를 넣어 사용자 간 캐시를 나눈다.
export function useSearch(filters: SearchFilters) {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "search", filters], queryFn: () => searchApi.search(filters), enabled: filters.q.trim() !== "", staleTime: 15_000 });
}
