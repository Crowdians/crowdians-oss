"use client";

import { withCurrentAuthor } from "../model/submission-author";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { queryKeys } from "@/lib/query/keys";
import { useRegistrationToast } from "../components/RegistrationToast";
import { batchNotice, singleNotice } from "../model/registration";
import { inboxApi } from "../api";
import type { BatchScope, CandidateEdit, CandidateDetail, InboxSubmission } from "../model/types";

const inboxKey = (userId: string, repositoryId: string) => [...queryKeys.repository(userId, repositoryId), "inbox"] as const;

export function useSubmissions(repositoryId: string) {
  const user = useSession();
  return useQuery({ queryKey: inboxKey(user.id, repositoryId), queryFn: () => inboxApi.listSubmissions(repositoryId), staleTime: 0, refetchOnWindowFocus: true });
}

export function useSubmission(repositoryId: string, submissionId: string | undefined) {
  const user = useSession();
  return useQuery({
    queryKey: [...inboxKey(user.id, repositoryId), "submission", submissionId],
    queryFn: () => inboxApi.getSubmission(submissionId as string),
    enabled: Boolean(submissionId),
    staleTime: 5_000,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

export function useCandidate(repositoryId: string, candidateId: string | undefined, submissionId: string) {
  const user = useSession();
  return useQuery({
    queryKey: [...inboxKey(user.id, repositoryId), "candidate", candidateId],
    queryFn: () => inboxApi.getCandidate(candidateId as string),
    enabled: Boolean(candidateId),
    placeholderData: (previous, query) =>
      candidateId && previous?.submissionId === submissionId &&
      query?.queryKey[0] === user.id && query.queryKey[2] === repositoryId ? previous : undefined,
    staleTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
}

// 등록·삭제는 이 저장소의 문서 목록, 개요, 타임라인과 홈 요약까지 바꾸므로 함께 무효화한다.
// 새로고침이 끝나길 기다리지 않는다(void). 프로미스를 돌려주면 mutation이 그동안 성공을 미루고,
// 그 사이 화면이 갱신돼 컴포넌트가 다시 만들어지면 mutate()에 넘긴 onSuccess(다음 후보로 이동 등)가 버려진다.
function useInvalidateRepositoryData(completed?: "candidate" | "submission") {
  const queryClient = useQueryClient();
  return () => {
    // 등록한 후보와 처리가 끝난 제출은 이동 직후 404가 된다. 캐시만 만료하고 다시 열 때 조회한다.
    const skip = (key: readonly unknown[]) => key[3] === "inbox" && (
      key[4] === "candidate" || (completed === "submission" && key[4] === "submission")
    );
    if (completed) {
      void queryClient.invalidateQueries({ predicate: q => skip(q.queryKey), refetchType: "none" });
    }
    void queryClient.invalidateQueries({
      predicate: q => ["repositories", "home", "documents", "search", "submissions"].includes(String(q.queryKey[1]))
        && !(completed && skip(q.queryKey)),
    });
  };
}

export function useRegisterBatch() {
  const notify = useRegistrationToast();
  const invalidate = useInvalidateRepositoryData("submission");
  return useMutation({
    mutationFn: ({ scope, submissions }: { scope: BatchScope; submissions: InboxSubmission[] }) =>
      inboxApi.registerBatch(scope, Object.fromEntries(submissions.flatMap((s) => s.candidates.map((c) => [c.candidateId, c.version] as const)))),
    onSuccess: (result) => {
      notify(batchNotice([result]));
      invalidate();
    },
  });
}

// 이동이 끝나기 전에 편집기를 새 버전으로 다시 마운트하지 않는다.
export function useSaveCandidate(repositoryId: string) {
  const client = useQueryClient();
  const user = useSession();
  return useMutation({
    mutationFn: ({ candidateId, version, edit }: { candidateId: string; version: number; edit: CandidateEdit }) =>
      inboxApi.saveCandidate(candidateId, version, edit),
    onSuccess: (saved) => {
      const key = inboxKey(user.id, repositoryId);
      client.setQueryData<CandidateDetail>([...key, "candidate", saved.candidateId], saved);
      client.setQueryData<InboxSubmission>([...key, "submission", saved.submissionId], current => {
        if (!current) return current;
        return withCurrentAuthor({
          ...current,
          candidates: current.candidates.map(c => c.candidateId === saved.candidateId
            ? {
                ...c, type: saved.type, version: saved.version, title: saved.title,
                agent: saved.agent, originProvider: saved.originProvider, source: saved.source, mcpClient: saved.mcpClient,
                decisionStatus: saved.decisionStatus, probabilities: saved.probabilities, suggestion: saved.suggestion,
              }
            : c),
        });
      });
      void client.invalidateQueries({ queryKey: [user.id, "submissions"] });
      void client.invalidateQueries({
        predicate: (q) => q.queryKey.includes("inbox") || q.queryKey[1] === "home",
        refetchType: "none",
      });
    },
  });
}

/** 후보 한 건 정식 등록: 수정 사항이 있으면 먼저 저장하고(새 버전) 그 버전으로 등록한다. */
export function useRegisterCandidate(repositoryId: string, hasMoreCandidates: boolean, onSaved: (saved: CandidateDetail) => void) {
  const save = useSaveCandidate(repositoryId);
  const notify = useRegistrationToast();
  const invalidate = useInvalidateRepositoryData(hasMoreCandidates ? "candidate" : "submission");
  return useMutation({
    mutationFn: async ({ candidateId, version, edit }: { candidateId: string; version: number; edit: CandidateEdit | null }) => {
      if (!edit) return inboxApi.registerCandidate(candidateId, version);
      const saved = await save.mutateAsync({ candidateId, version, edit });
      // 등록만 실패해도 재시도는 저장이 끝난 버전에서 시작한다.
      onSaved(saved);
      return inboxApi.registerCandidate(candidateId, saved.version);
    },
    onSuccess: (result) => {
      notify(singleNotice(result.documentId));
      invalidate();
    },
  });
}

export function useDiscardCandidate() {
  const invalidate = useInvalidateRepositoryData();
  return useMutation({ mutationFn: ({ candidateId, version }: { candidateId: string; version: number }) => inboxApi.discardCandidate(candidateId, version), onSuccess: invalidate });
}

export function useSetReviewState() {
  return useMutation({ mutationFn: ({ candidateId, version, status }: { candidateId: string; version: number; status: "reviewing" | "waiting" }) => inboxApi.setReviewState(candidateId, version, status) });
}
