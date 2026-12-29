"use client";

import { useMobile } from "@/lib/hooks/use-mobile";
import { useLocale } from "@/i18n/LocaleProvider";
import { usePathname, useSearchParams } from "next/navigation";
import { useSession } from "@/features/session/SessionProvider";
import { setLastRepository } from "../../model/last-repository";
import { useEffect, useState, type ReactNode } from "react";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { useToastArea } from "@/features/inbox/components/RegistrationToast";
import { useSubmission } from "@/features/inbox/hooks/use-inbox";
import { useRepository } from "../../hooks/use-repository";
import { RepositoryHeader } from "../RepositoryHeader/RepositoryHeader";
import { RepositoryPanel } from "../RepositoryPanel/RepositoryPanel";
import styles from "./RepositoryShell.module.scss";

// /repositories/{id} 아래 모든 화면의 공통 틀: 상단 바 + 왼쪽 패널 + 본문.
export function RepositoryShell({ repositoryId, crumb, children }: { repositoryId: string; /** 현재 위치 이름을 직접 지정한다(문서 제목 등). */ crumb?: string; children: ReactNode }) {
  const { t: msg } = useLocale();
  const toastArea = useToastArea();
  const repository = useRepository(repositoryId);
  const pathname = usePathname();
  const mobile = useMobile();
  const showDocuments = useSearchParams().get("panel") === "documents";
  useEffect(() => {
    if (!showDocuments || !repository.isSuccess) return;
    const drawer = document.querySelector<HTMLDialogElement>("[data-navigation-drawer]");
    if (window.matchMedia("(max-width: 767px)").matches && !drawer) return;
    if (drawer) drawer.showModal();
    else document.querySelector<HTMLElement>("[data-document-list] li a")?.focus();
    const url = new URL(location.href);
    url.searchParams.delete("panel");
    window.history.replaceState(null, "", url);
  }, [showDocuments, repository.isSuccess, mobile]);
  const { id: userId } = useSession();
  const visitedId = repository.isSuccess ? repository.data.id : null;
  useEffect(() => {
    if (visitedId) setLastRepository(userId, visitedId);
  }, [userId, visitedId, pathname]);
  const [collapsed, setCollapsed] = useState(false);
  if (showDocuments && collapsed) setCollapsed(false);
  const submissionId = pathname.split("/")[3] === "inbox" ? pathname.split("/")[4] : undefined;
  const submission = useSubmission(repositoryId, submissionId);
  if (repository.isPending) return <Skeleton label={msg("저장소를 불러오는 중")} rows={7} />;
  if (repository.isError) return <QueryError resource="repository" error={repository.error} retry={() => repository.refetch()} title={msg("저장소를 불러오지 못했어요")} />;

  return (
    <div className={styles.root}>
      <RepositoryHeader repository={repository.data} crumb={crumb ?? submission.data?.title}
        collapsed={collapsed} onToggle={() => setCollapsed(!collapsed)} />
      <div className={styles.body}>
        {!mobile && (
          <div className={styles.sidebar} inert={collapsed}>
            <RepositoryPanel repositoryId={repositoryId} />
          </div>
        )}
        <div ref={toastArea} className={styles.content}>{children}</div>
      </div>
    </div>
  );
}
