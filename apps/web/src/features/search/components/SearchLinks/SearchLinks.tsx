"use client";

import Link from "next/link";
import { useState } from "react";
import { useDocument } from "@/features/documents/hooks/use-documents";
import { useLocale } from "@/i18n/LocaleProvider";
import styles from "./SearchLinks.module.scss";

type Props = { documentId: string; revisionId: string; includeRevisions: boolean; linkCount: number };

export function SearchLinks({ documentId, revisionId, includeRevisions, linkCount }: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.root}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t("링크 {0}개", linkCount)} <span aria-hidden>{open ? "⌃" : "⌄"}</span>
      </button>
      {open && <Preview includeRevisions={includeRevisions} documentId={documentId} revisionId={revisionId} />}
    </div>
  );
}

export function Preview({ documentId, revisionId, includeRevisions }: Omit<Props, "linkCount">) {
  const { t } = useLocale();
  const query = useDocument(documentId, revisionId);
  if (query.isError) return <button type="button" onClick={() => query.refetch()}>{t("다시 시도")}</button>;
  if (query.isPending) return <span role="status">{t("불러오는 중")}</span>;
  const links = query.data.links.filter(link => link.kind === "registered" && link.title);
  if (!links.length) return <span>{t("연결된 문서가 없어요.")}</span>;
  return <>
    {links.slice(0, 3).map(link => (
      <Link key={link.targetDocumentId + ":" + link.targetRevisionId} prefetch={false}
        href={{ pathname: "/documents/" + link.targetDocumentId, query: link.targetRevisionId ? { revision: link.targetRevisionId } : undefined }}>
        {link.title}
      </Link>
    ))}
    {links.length > 3 && <Link href={{ pathname: "/documents/" + documentId, query: includeRevisions ? { revision: revisionId } : undefined }}>{t("문서에서 전체 보기")}</Link>}
  </>;
}
