"use client";

import { useInfiniteQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { timelineApi } from "../api";
import type { TimelineFilters } from "../model/types";

export function useTimelinePages(repositoryId: string, filters: TimelineFilters) {
  const user = useSession();
  return useInfiniteQuery({
    queryKey: [user.id, "repositories", repositoryId, "timeline-page", filters],
    queryFn: ({ pageParam }) => timelineApi.list(repositoryId, filters, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    staleTime: 15_000,
  });
}

// 되돌리면 후보·문서·타임라인·홈 요약이 모두 바뀐다. 기다리지 않고(void) 무효화한다.
function useInvalidateDocuments() {
  const queryClient = useQueryClient();
  return () => { void queryClient.invalidateQueries({ predicate: (q) => ["repositories", "home", "documents", "search", "submissions"].includes(String(q.queryKey[1])) }); };
}

export function useUndoBatch() {
  const invalidate = useInvalidateDocuments();
  return useMutation({ mutationFn: timelineApi.undoBatch, onSuccess: invalidate });
}

/** 한 번에 등록한 묶음을 나중에 등록한 것부터 모두 되돌리고, 되돌리지 못한 묶음 수를 돌려준다. */
export function useUndoBatches() {
  const invalidate = useInvalidateDocuments();
  return useMutation({
    mutationFn: async (registrationIds: string[]) => {
      let failed = 0;
      for (const id of [...registrationIds].reverse()) {
        try {
          await timelineApi.undoBatch(id);
        } catch {
          failed += 1;
        }
      }
      return failed;
    },
    onSettled: invalidate,
  });
}
