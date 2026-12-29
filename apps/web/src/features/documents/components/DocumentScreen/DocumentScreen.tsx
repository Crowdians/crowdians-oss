"use client";

import { useScreenActivity } from "@/features/analytics/screen";
import { ageBand, revisionDepth } from "@/features/analytics/activity";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./DocumentScreen.module.scss";
import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { useDocument } from "../../hooks/use-documents";
import { DocumentEditor } from "../DocumentEditor/DocumentEditor";

export function DocumentScreen({ documentId }: { documentId: string }) {
  const { t } = useLocale();
  const params = useSearchParams();
  const revision = params.get("revision");
  const doc = useDocument(documentId, revision);
  const startEditing = revision === null && params.get("edit") === "1";
  const position = doc.data?.latestRevisionNumber != null
    ? doc.data.latestRevisionNumber - doc.data.revisionNumber
    : revision ? undefined : 0;
  useScreenActivity("document_viewed", revision ? documentId + "/" + revision : documentId,
    doc.isSuccess && !startEditing, {
      document_age: ageBand(doc.data?.firstRegisteredAt),
      saved_age: ageBand(doc.data?.savedAt),
      registered_age: ageBand(doc.data?.registeredAt),
      depth: revisionDepth(position),
    });
  // 새 문서에 처음 들어갈 때만 본문을 연다. 새로고침하거나 주소를 공유하면 읽기 화면이다.
  useEffect(() => {
    if (!startEditing || !doc.isSuccess) return;
    const url = new URL(window.location.href);
    url.searchParams.delete("edit");
    window.history.replaceState(null, "", url);
  }, [startEditing, doc.isSuccess]);
  if (doc.isPending) return <div className={styles.loading}><Skeleton label={t("문서를 불러오는 중")} rows={5} /></div>;
  if (!doc.data) return null;
  return <DocumentEditor key={revision ?? documentId} current={doc.data}
    historical={revision !== null} startEditing={startEditing} />;
}
