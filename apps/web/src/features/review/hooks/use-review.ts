"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { inboxApi } from "@/features/inbox/api";
import { useRegistrationToast } from "@/features/inbox/components/RegistrationToast";
import { batchNotice } from "@/features/inbox/model/registration";
import type { BatchResult, InboxSubmission } from "@/features/inbox/model/types";
import { useSession } from "@/features/session/SessionProvider";

export function useAllSubmissions() {
  const user = useSession();
  return useQuery({ queryKey: [user.id, "submissions"], queryFn: () => inboxApi.listSubmissions(), staleTime: 10_000 });
}

const versionsOf = (items: InboxSubmission[]) => Object.fromEntries(items.flatMap((s) => s.candidates.map((c) => [c.candidateId, c.version] as const)));

// API는 "범위 전체"의 후보 버전을 요구한다. 전체 등록은 한 번에, 필터 결과나 카드 등록은 제출 단위로 나눠 순서대로 등록한다.
// 중간에 실패하면 거기서 멈추고(이미 등록된 것은 그대로) 오류를 돌려준다.
type Registration = { shown: InboxSubmission[]; scope: "all" | "submissions"; confirmedLinkCounts: Record<string, number> };

async function registerSubmissions({ shown, scope, confirmedLinkCounts }: Registration, completed: BatchResult[]) {
  if (scope === "all") {
    completed.push(await inboxApi.registerBatch({ confirmedLinkCounts }, versionsOf(shown)));
    return;
  }
  for (const submission of shown) {
    const { submissionId, repositoryId } = submission;
    completed.push(await inboxApi.registerBatch({ submissionId, repositoryId, confirmedLinkCounts }, versionsOf([submission])));
  }
}

// 등록하면 제출 목록·저장소 문서·홈 요약이 모두 바뀐다. 성공이든 중간 실패든 목록을 다시 받는다(기다리지 않고 void).
export function useRegisterShown() {
  const queryClient = useQueryClient();
  const notify = useRegistrationToast();
  return useMutation({
    mutationFn: async (registration: Registration) => {
      const completed: BatchResult[] = [];
      try {
        await registerSubmissions(registration, completed);
      } finally {
        notify(batchNotice(completed));
      }
    },
    onSettled: () => { void queryClient.invalidateQueries({ predicate: (q) => ["submissions", "repositories", "home", "documents", "search"].includes(String(q.queryKey[1])) }); },
  });
}
