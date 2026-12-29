"use client";

import { useState } from "react";
import { CLI_POLL_MS, CLI_WAIT_MS, findNewCli } from "../model/cli-onboarding";
import { canAccessRepository } from "../model/grant";
import type { ConnectionsInfo } from "../model/types";
import { useConnections } from "./use-connect";

/** 프롬프트를 복사하거나 터미널 안내를 연 뒤 새로 인증된 CLI를 찾는다. 저장소 화면에서는 그 저장소에 접근할 수 있는 CLI만 찾는다. */
export function useNewCli(repositoryId?: string) {
  const [attempt, setAttempt] = useState<{ source: "ai" | "terminal"; startedAt: number; known?: Set<string> }>();
  const find = (data?: ConnectionsInfo) => attempt && data && findNewCli(
    data.clients.filter(client => !repositoryId || canAccessRepository(client, repositoryId)),
    attempt.startedAt, attempt.known,
  );
  const { data } = useConnections(latest =>
    attempt && !find(latest) && Date.now() - attempt.startedAt < CLI_WAIT_MS ? CLI_POLL_MS : false);
  return {
    client: find(data),
    terminal: attempt?.source === "terminal",
    start: (source: "ai" | "terminal") => setAttempt({ source, startedAt: Date.now(), known: data && new Set(data.clients.map(client => client.id)) }),
  };
}
