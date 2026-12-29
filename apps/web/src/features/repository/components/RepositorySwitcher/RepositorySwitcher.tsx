"use client";

import { useLocale } from "@/i18n/LocaleProvider";
import Link from "next/link";
import { Skeleton } from "@/components/ui/Skeleton/Skeleton";
import { QueryError } from "@/components/ui/QueryError/QueryError";
import { Popover } from "@/components/ui/Popover/Popover";
import { RepoAvatar } from "@/components/ui/RepoAvatar/RepoAvatar";
import { useRepositories } from "@/features/repositories/hooks/use-repositories";
import { DEFAULT_SORT } from "@/features/repositories/model/sort";
import styles from "./RepositorySwitcher.module.scss";

export function RepositorySwitcher({ current, compact }: { compact?: boolean; current: { id: string; name: string } }) {
  const { t: msg } = useLocale();
  const repositories = useRepositories("", DEFAULT_SORT);
  return (
    <Popover
      menu
      label={`${current.name}, ${msg("저장소 전환")}`}
      align="left"
      triggerClassName={styles.trigger}
      trigger={<>
        {!compact && <RepoAvatar name={current.name} size={24} />}
        <span className={styles.name} title={current.name}>{current.name}</span>
        <svg width="16" height="16" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 9l6-6 6 6M6 15l6 6 6-6" />
        </svg>
      </>}
    >
      {(close) => (
        <div className={styles.menu}>
          <ul role="none" className={styles.list}>
            {repositories.isPending && <li><Skeleton rows={2} /></li>}
            {repositories.isError && <li><QueryError error={repositories.error} retry={() => repositories.refetch()} /></li>}
            {(repositories.data ?? []).map((repo) => (
              <li key={repo.id} role="none">
                <Link role="menuitem" tabIndex={-1} href={`/repositories/${repo.id}`} className={styles.item} aria-current={repo.id === current.id ? "page" : undefined} onClick={close}>
                  <RepoAvatar name={repo.name} size={24} />{repo.name}
                  {repo.id === current.id && (
                    <svg className={styles.check} width="16" height="16" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M4 12l5 5L20 6" />
                    </svg>
                  )}
                </Link>
              </li>
            ))}
          </ul>
          <div className={styles.footer}>
            <Link role="menuitem" tabIndex={-1} href="/repositories" className={styles.item} onClick={close}>
              <span className={styles.listIcon}>
                <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                  <path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01" />
                </svg>
              </span>
              {msg("전체 저장소 보기")}
            </Link>
          </div>
        </div>
      )}
    </Popover>
  );
}
