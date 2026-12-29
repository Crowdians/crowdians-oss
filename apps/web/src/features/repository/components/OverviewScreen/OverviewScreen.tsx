"use client";

import Link from "next/link";
import { DocTypeBadge } from "@/components/ui/DocTypeBadge/DocTypeBadge";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { useLocale } from "@/i18n/LocaleProvider";
import { RepoAvatar } from "@/components/ui/RepoAvatar/RepoAvatar";
import { messages } from "@/constants/messages";
import { useOverview, useRepository, useTimeline } from "../../hooks/use-repository";
import { PendingSubmissions, RecentDocuments } from "../OverviewLists/OverviewLists";
import { RepositoryConnectGuide } from "../RepositoryConnectGuide/RepositoryConnectGuide";
import { TimelinePreview } from "../TimelinePreview/TimelinePreview";
import styles from "./OverviewScreen.module.scss";

export function OverviewScreen({ repositoryId }: { repositoryId: string }) {
  const { t: msg } = useLocale();
  const repository = useRepository(repositoryId);
  const overview = useOverview(repositoryId);
  const timeline = useTimeline(repositoryId, 20);

  const params = useSearchParams();
  const { open } = useCreateDialog();

  // 이전 새 문서 주소는 저장소 접근이 확인된 뒤 한 번만 처리한다.
  useEffect(() => {
    if (!repository.isSuccess || params.get("create") !== "document") return;
    const url = new URL(window.location.href);
    if (url.searchParams.get("create") !== "document") return;
    url.searchParams.delete("create");
    window.history.replaceState(null, "", url);
    open("document");
  }, [repository.isSuccess, params, open]);

  if (repository.isError) return <QueryError resource="repository" error={repository.error} retry={() => repository.refetch()} />;
  if (overview.isError) {
    return (
      <QueryError title={msg(messages.repository.loadFailed)} error={overview.error} retry={() => overview.refetch()} />
    );
  }
  if (overview.isPending || !repository.data) {
    return <Skeleton label={msg("개요를 불러오는 중")} />;
  }

  const { startDocument, recentDocuments, submissions } = overview.data;
  if (!startDocument && !recentDocuments.length && !submissions.length) {
    return <RepositoryConnectGuide repositoryId={repository.data.id} repositoryName={repository.data.name} />;
  }

  const { name, description } = repository.data;
  return (
    <div className={styles.page}>
      <header className={styles.header}>
        <RepoAvatar name={name} size={32} />
        <div className={styles.headerText}>
          <h1 className={styles.name}>{name}</h1>
          {description && <p className={styles.description}>{description}</p>}
        </div>
      </header>
      <div className={styles.columns}>
        <div className={styles.main}>
          {startDocument && (
            <section>
              <h2 className={styles.name}>{msg("시작 문서")}</h2>
              <Link className={styles.start} href={`/documents/${startDocument.documentId}`}>
                <DocTypeBadge type={startDocument.type} />
                <span>{startDocument.title}</span>
              </Link>
            </section>
          )}
          <RecentDocuments documents={recentDocuments} repositoryId={repositoryId} />
          <PendingSubmissions submissions={submissions} repositoryId={repositoryId} />
        </div>
        <div className={styles.aside}>
          {timeline.isError ? <QueryError error={timeline.error} retry={() => timeline.refetch()} /> :
            timeline.isPending ? <Skeleton /> : <TimelinePreview events={timeline.data} repositoryId={repositoryId} />}
        </div>
      </div>
    </div>
  );
}
