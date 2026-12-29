"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSession } from "@/features/session/SessionProvider";
import { queryKeys } from "@/lib/query/keys";
import { inboxApi } from "../api";
import { DECISION_INTERVAL_MS, DECISION_WAIT_MS, mergeDecision } from "../model/decision";
import type { CandidateDetail, InboxSubmission } from "../model/types";

export function useDecisionPolling(repositoryId: string, submission?: InboxSubmission, detail?: CandidateDetail) {
  const client = useQueryClient();
  const { id } = useSession();
  const submissionId = submission?.submissionId;
  const selected = submission?.candidates.find(c => c.candidateId === detail?.candidateId);
  const pending = submission?.candidates.some(c => c.decisionStatus === "pending") || detail?.decisionStatus === "pending";
  const scope = pending ? submissionId : undefined;
  const [expired, setExpired] = useState<string>();
  const timedOut = !!scope && expired === scope;
  if (expired && expired !== scope) setExpired(undefined);

  // 목록과 상세의 최초 응답 사이에 분류가 끝날 수 있다.
  useEffect(() => {
    if (!selected || !detail || !submissionId || selected.decisionStatus === detail.decisionStatus) return;
    const key = queryKeys.inbox(id, repositoryId);
    if (selected.decisionStatus === "pending") {
      client.setQueryData<InboxSubmission>([...key, "submission", submissionId], current => current && ({
        ...current, candidates: current.candidates.map(c => mergeDecision(c, detail)),
      }));
    } else if (detail.decisionStatus === "pending") {
      client.setQueryData<CandidateDetail>([...key, "candidate", detail.candidateId], c => c && mergeDecision(c, selected));
    }
  }, [client, id, repositoryId, submissionId, selected, detail]);

  useEffect(() => {
    if (!scope || timedOut) return;
    const key = queryKeys.inbox(id, repositoryId);
    const queryKey = [id, "classification", repositoryId, scope];
    const deadline = Date.now() + DECISION_WAIT_MS;
    let stopped = false;
    let fetching = false;
    async function poll() {
      if (stopped || fetching || !scope || Date.now() >= deadline) return;
      fetching = true;
      try {
        const result = await client.fetchQuery({
          queryKey, queryFn: ({ signal }) => inboxApi.getSubmission(scope, signal),
          staleTime: 0, gcTime: 0, retry: false,
        });
        if (stopped || Date.now() >= deadline) return;
        const results = new Map(result.candidates.map(c => [c.candidateId, c]));
        client.setQueryData<InboxSubmission>([...key, "submission", scope], current => current && ({
          ...current,
          candidates: current.candidates.map(c => {
            const next = results.get(c.candidateId);
            return next ? mergeDecision(c, next) : c;
          }),
        }));
        for (const next of results.values()) {
          client.setQueryData<CandidateDetail>([...key, "candidate", next.candidateId], c => c && mergeDecision(c, next));
        }
      } catch {
        // 일시적인 오류는 다음 주기에 다시 확인하고, 기존 편집 화면은 그대로 둔다.
      } finally {
        fetching = false;
      }
    }
    const interval = window.setInterval(poll, DECISION_INTERVAL_MS);
    function stop() {
      stopped = true;
      window.clearInterval(interval);
      void client.cancelQueries({ queryKey, exact: true });
    }
    const timeout = window.setTimeout(() => {
      stop();
      setExpired(scope);
    }, DECISION_WAIT_MS);
    return () => {
      window.clearTimeout(timeout);
      stop();
    };
  }, [client, id, repositoryId, scope, timedOut]);

  return timedOut;
}
