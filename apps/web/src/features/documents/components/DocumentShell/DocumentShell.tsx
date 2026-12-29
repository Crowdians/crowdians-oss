"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import { useSearchParams } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import type { DocumentDetail } from "../../model/types";
import { useSession } from "@/features/session/SessionProvider";
import { useState, type ReactNode } from "react";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { LinkButton } from "@/components/ui/Button/LinkButton";
import { ErrorState } from "@/components/ui/ErrorState/ErrorState";
import { messages } from "@/constants/messages";
import { RepositoryShell } from "@/features/repository/components/RepositoryShell/RepositoryShell";
import { AppError } from "@/lib/http/app-error";
import { useDocument } from "../../hooks/use-documents";

// 문서가 속한 저장소를 알아낸 뒤 저장소 공통 틀(상단 바 + 문서 패널)로 감싼다. 현재 위치 이름은 문서 제목이다.
export function DocumentShell({ documentId, children }: { documentId: string; children: ReactNode }) {
  const { t: msg } = useLocale();
  const revision = useSearchParams().get("revision");
  const doc = useDocument(documentId, revision);
  const user = useSession();
  const client = useQueryClient();
  const cached = client.getQueryData<DocumentDetail>([user.id, "documents", documentId]);
  const loaded = doc.data?.repositoryId ?? cached?.repositoryId;
  const [knownRepository, setKnownRepository] = useState<string>();
  if (loaded && loaded !== knownRepository) setKnownRepository(loaded);
  const inPanel = !loaded && knownRepository && client.getQueriesData<{ documentId: string }[]>({
    queryKey: [user.id, "repositories", knownRepository, "documents"],
  }).some(([, documents]) => documents?.some(item => item.documentId === documentId));
  const repositoryId = loaded ?? (inPanel ? knownRepository : undefined);
  if (doc.isError) {
    const notFound = doc.error instanceof AppError && doc.error.status === 404;
    if (notFound && revision !== null) {
      return <ErrorState kind="missing" title={msg("수정본을 찾을 수 없어요")} action={<LinkButton href={`/documents/${documentId}`} variant="secondary" size="md">{msg("최신본 보기")}</LinkButton>} />;
    }
    return <QueryError resource="document" title={msg(messages.document.loadFailed)} error={doc.error} retry={() => doc.refetch()} />;
  }
  if (!repositoryId) return <Skeleton label={msg("문서를 불러오는 중")} rows={7} />;
  return <RepositoryShell key={repositoryId} repositoryId={repositoryId} crumb={doc.data?.title}>{children}</RepositoryShell>;
}
