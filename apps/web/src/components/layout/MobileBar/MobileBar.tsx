"use client";

import Link from "next/link";
import { useParams, usePathname, useSearchParams } from "next/navigation";
import { useMobile } from "@/lib/hooks/use-mobile";
import { useRef } from "react";
import { useDocument } from "@/features/documents/hooks/use-documents";
import { useCreateDialog } from "@/features/repositories/components/CreateDialog/CreateProvider";
import { RepositoryPanel } from "@/features/repository/components/RepositoryPanel/RepositoryPanel";
import { RepositorySwitcher } from "@/features/repository/components/RepositorySwitcher/RepositorySwitcher";
import { useRepository } from "@/features/repository/hooks/use-repository";
import { sectionFor } from "@/features/repository/model/crumb";
import { DocumentTabs } from "@/features/documents/components/DocumentTabs/DocumentTabs";
import { DocumentToolsSlot } from "@/features/documents/components/DocumentScreen/DocumentTools";
import { useLocale } from "@/i18n/LocaleProvider";
import { NavRail } from "../NavRail/NavRail";
import styles from "./MobileBar.module.scss";

export function WorkspaceNavigation({ initial }: { initial: string }) {
  const mobile = useMobile();
  const { repositoryId, documentId } = useParams<{ repositoryId?: string; documentId?: string }>();
  const path = usePathname();
  if (!mobile) return <NavRail initial={initial} />;
  if (documentId) return <DocumentBar key={path} initial={initial} id={documentId} />;
  if (repositoryId) return <RepositoryBar key={path} initial={initial} id={repositoryId} />;
  return <MobileBar key={path} initial={initial} />;
}

function DocumentBar({ initial, id }: { initial: string; id: string }) {
  const params = useSearchParams();
  const doc = useDocument(id, params.get("revision"));
  return <MobileBar initial={initial} documentTitle={doc.data?.title} repository={doc.data && { id: doc.data.repositoryId, name: doc.data.repositoryName }} />;
}

function RepositoryBar({ initial, id }: { initial: string; id: string }) {
  const repo = useRepository(id);
  return <MobileBar initial={initial} repository={repo.data} />;
}

const labels: Record<string, string> = {
  "/home": "홈", "/search": "검색", "/review": "검토함", "/documents": "전체 문서", "/repositories": "저장소",
};

function MobileBar({ initial, repository, documentTitle }: { initial: string; documentTitle?: string; repository?: { id: string; name: string } }) {
  const path = usePathname();
  const { t } = useLocale();
  const create = useCreateDialog();
  const drawer = useRef<HTMLDialogElement>(null);
  const close = () => drawer.current?.close();
  const section = sectionFor(path);
  const documentBar = path.startsWith("/documents/") || /^\/repositories\/[^/]+\/documents\/new$/.test(path);
  return (
    <header className={styles.bar} data-document-bar={documentBar || undefined}>
      <button type="button" aria-haspopup="dialog" aria-label={t("메뉴 열기")} onClick={() => drawer.current?.showModal()}>
        <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M3 5H21M3 12H21M3 19H21" /></svg>
      </button>
      {repository && documentBar ? (
        <DocumentTabs repositoryId={repository.id} />
      ) : repository ? (
        <nav className={styles.trail} aria-label={t("현재 위치")}>
          <RepositorySwitcher current={repository} compact />
          <span className={styles.separator} aria-hidden="true">/</span>
          {section.slug === "documents" ? (
            <span className={styles.current} aria-current="page" title={documentTitle}>{documentTitle ?? t(section.label)}</span>
          ) : (
            <Link className={styles.current} href={`/repositories/${repository.id}${section.slug ? "/" + section.slug : ""}`}>{t(section.label)}</Link>
          )}
        </nav>
      ) : t(labels[path] ?? "저장소")}
      {section.slug === "documents" ? <DocumentToolsSlot mobile /> : <button aria-label={t("새로 만들기")} aria-haspopup="dialog" type="button" onClick={() => create.open(repository ? "document" : "repository")}>+</button>}
      <dialog data-navigation-drawer className={styles.drawer} aria-label={t("주요 메뉴")} ref={drawer} onClick={(event) => {
        if (event.target === event.currentTarget || (event.target as Element).closest("a")) close();
      }}>
        <div className={styles.layout}>
          <NavRail initial={initial} onAction={close} />
          <div className={styles.panel}>
            <div className={styles.heading}>
              {repository ? <RepositorySwitcher current={repository} /> : t("주요 메뉴")}
              <button type="button" aria-label={t("닫기")} onClick={close}>×</button>
            </div>
            {repository ? <RepositoryPanel repositoryId={repository.id} onAction={close} /> :
              <nav className={styles.global}>{Object.entries(labels).map(([href, label]) =>
                <Link key={href} href={href} aria-current={href === path ? "page" : undefined}>{t(label)}</Link>)}</nav>}
          </div>
        </div>
      </dialog>
    </header>
  );
}
