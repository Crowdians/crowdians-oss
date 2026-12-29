"use client";

import { DocumentTabs } from "@/features/documents/components/DocumentTabs/DocumentTabs";
import { DocumentToolsSlot } from "@/features/documents/components/DocumentScreen/DocumentTools";
import { useLocale } from "@/i18n/LocaleProvider";
import Image from "next/image";
import type { RepositorySummary } from "@/features/repositories/model/types";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { sectionFor } from "../../model/crumb";
import { RepositorySwitcher } from "../RepositorySwitcher/RepositorySwitcher";
import styles from "./RepositoryHeader.module.scss";

export function RepositoryHeader({ repository, crumb, collapsed, onToggle }: { repository: RepositorySummary; crumb?: string; collapsed: boolean; onToggle: () => void }) {
  const { t: msg } = useLocale();
  const pathname = usePathname();
  const section = sectionFor(pathname);
  const base = "/repositories/" + repository.id;
  return (
    <header className={styles.bar} data-collapsed={collapsed || undefined}>
      <div className={styles.sidebarSlot}>
        <button className={styles.toggle} type="button" onClick={onToggle} aria-expanded={!collapsed} aria-label={msg(collapsed ? "패널 펼치기" : "패널 접기")}>
          <Image src="/assets/icons/panel-collapse.svg" alt="" width={16} height={16} />
        </button>
        <RepositorySwitcher current={repository} />
      </div>
      <div className={styles.mainSlot}>
        {pathname.startsWith("/documents/") || pathname === base + "/documents/new" ? <DocumentTabs repositoryId={repository.id} /> : <nav aria-label={msg("현재 위치")} className={styles.trail}>
          {collapsed && <span className={styles.separator} aria-hidden="true">/</span>}
          {crumb && section.slug !== "documents" && <>
            <Link href={`${base}/${section.slug}`}>{msg(section.label)}</Link>
            <span className={styles.separator} aria-hidden="true">/</span>
          </>}
          <span className={styles.current} aria-current="page">{crumb ?? msg(section.label)}</span>
        </nav>}
        {section.slug === "documents" ? <DocumentToolsSlot />
          : repository.visibility !== "private" && <span className={styles.visibility}>{msg("공개")}</span>}
      </div>
    </header>
  );
}
