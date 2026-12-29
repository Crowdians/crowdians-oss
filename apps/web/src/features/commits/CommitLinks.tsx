"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button/Button";
import { useLocale } from "@/i18n/LocaleProvider";
import { CommitDialog, type CommitContext } from "./CommitDialog";
import { commitUrl, type CommitView } from "./model";
import styles from "./CommitLinks.module.scss";

type Props = {
  /** 커밋 관리 버튼과 한 줄에 놓이는 제목. */
  heading: ReactNode;
  repositoryId: string;
  commits: CommitView[];
  context: CommitContext;
  onSave?: (items: CommitView[]) => void | Promise<void | false>;
  disabled?: boolean;
};

function CommitRow({ item }: { item: CommitView }) {
  const url = commitUrl(item);
  const title = [item.commitId, item.title].filter(Boolean).join(" · ");
  const content = <>
    <code>{item.shortId}</code>
    <span className={styles.arrow} aria-hidden="true">{url && "↗"}</span>
    {item.title && <span className={styles.title}>{item.title}</span>}
  </>;
  return url
    ? <a className={styles.row} href={url} title={title} target="_blank" rel="noopener noreferrer">{content}</a>
    : <span className={styles.row} title={title}>{content}</span>;
}

export function CommitLinks({ heading, repositoryId, commits, context, disabled, onSave }: Props) {
  const { t } = useLocale();
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.root}>
      <div className={styles.head}>
        {heading}
        {!commits.length && <span className={styles.empty}>{t("연결된 커밋이 없어요.")}</span>}
        {onSave && <Button className={styles.manage} disabled={disabled} variant="ghost" size="sm" onClick={() => setOpen(true)}>{t("커밋 관리")}</Button>}
      </div>
      {commits.length > 0 && <ul className={styles.list}>
        {commits.map((item) => <li key={item.commitId}><CommitRow item={item} /></li>)}
      </ul>}
      {open && onSave && <CommitDialog repositoryId={repositoryId} commits={commits} context={context} onSave={onSave} close={() => setOpen(false)} />}
    </div>
  );
}
