"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useQuery } from "@tanstack/react-query";
import { redirect } from "next/navigation";
import { createContext, useContext, useEffect, type ReactNode } from "react";
import { ErrorState } from "@/components/ui/ErrorState/ErrorState";
import { RetryAction } from "@/components/ui/RetryAction/RetryAction";
import { clearExpiredDocumentWorkspace } from "@/features/documents/model/document-workspace";
import { AppError } from "@/lib/http/app-error";
import { CLI_AUTHORIZE, loginPath } from "@/lib/session-path";
import { fetchCliSession, fetchSessionUser, type SessionUser } from "./api";

const SessionContext = createContext<SessionUser | null>(null);

export function useSessionQuery(cli = false) {
  return useQuery(cli ? {
    queryKey: ["session", "cli"],
    queryFn: fetchCliSession,
    retry: false,
    gcTime: 0,
  } : { queryKey: ["session"], queryFn: fetchSessionUser, staleTime: 5 * 60_000 });
}

// 로그인 사용자를 한 번 조회해 하위 화면에 제공한다. 쿼리 키는 이 사용자 ID로 범위를 나눈다.
export function SessionProvider({ children, fallback, cli = false }: { children: ReactNode; fallback: ReactNode; cli?: boolean }) {
  const { t: msg } = useLocale();
  const session = useSessionQuery(cli);
  const userId = cli ? undefined : session.data?.id;
  useEffect(() => {
    if (userId) {
      try { sessionStorage.setItem("crowdians.workspaceOwner", userId); } catch { /* Storage is blocked. */ }
    }
    const clear = () => { if (userId) clearExpiredDocumentWorkspace(userId); };
    window.addEventListener("crowdians:session-expired", clear);
    return () => window.removeEventListener("crowdians:session-expired", clear);
  }, [userId]);
  // CLI 요청은 이미 탭에 보관했다. 로그인 주소에는 복귀할 경로만 넘긴다.
  if (cli && session.error instanceof AppError && session.error.status === 401) redirect(loginPath(CLI_AUTHORIZE));
  if (session.isPending) return <>{fallback}</>;
  if (session.isError) {
    return (
      <ErrorState
        title={msg("계정 정보를 불러오지 못했어요")}
        description={msg("잠시 후 다시 시도해 주세요")}
        action={<RetryAction onClick={() => session.refetch()} busy={session.isFetching} />}
      />
    );
  }
  return <SessionContext.Provider value={session.data}>{children}</SessionContext.Provider>;
}

export function useOptionalSession() {
  return useContext(SessionContext);
}

export function useSession(): SessionUser {
  const value = useOptionalSession();
  if (!value) throw new Error("useSession must be used inside SessionProvider");
  return value;
}
